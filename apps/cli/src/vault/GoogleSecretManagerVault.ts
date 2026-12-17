import type { Config, Gcloudregion } from "@catladder/pipeline";
import {
  getAllEnvsInAllComponents,
  getEnvConfig,
  getSecretVarName,
  isOfDeployType,
} from "@catladder/pipeline";
import type { IO } from "../core/types";
import {
  GcloudError,
  GcloudPermissionError,
  runGcloud,
  runGcloudJson,
} from "./gcloud";
import type {
  ReadSecretsOptions,
  SecretsVault,
  WriteSecretsOptions,
} from "./types";

const DEFAULT_PREFIX = "catladder";
/** Secret Manager's limit for one secret version payload */
const MAX_PAYLOAD_BYTES = 64 * 1024;
const SECRET_ID_RE = /^[A-Za-z0-9_-]{1,255}$/;

export type GsmVaultConfig = {
  type: "google-secret-manager";
  project?: string;
  prefix?: string;
  regions?: Gcloudregion[];
};

/** the google-cloudrun deploys of all components and envs */
const getCloudRunDeploys = (config: Config) => {
  const deploys = [];
  for (const componentName of Object.keys(config.components)) {
    for (const env of getAllEnvsInAllComponents(config)) {
      let deploy;
      try {
        deploy = getEnvConfig(config, componentName, env).deploy;
      } catch {
        continue;
      }
      if (isOfDeployType(deploy, "google-cloudrun")) deploys.push(deploy);
    }
  }
  return deploys;
};

/**
 * the GCP project of the vault: the explicit `project`, otherwise the
 * single projectId shared by all google-cloudrun deploys
 */
export const resolveGsmProject = (
  config: Config,
  vaultConfig: { project?: string },
): string => {
  if (vaultConfig.project) return vaultConfig.project;

  const projectIds = new Set(
    getCloudRunDeploys(config)
      .map((deploy) => deploy.projectId)
      .filter(Boolean),
  );
  if (projectIds.size === 1) return [...projectIds][0];
  throw new Error(
    projectIds.size === 0
      ? "google-secret-manager vault: no google-cloudrun deploy to derive the GCP project from — set secrets.vault.project"
      : `google-secret-manager vault: the google-cloudrun deploys use several GCP projects (${[...projectIds].join(", ")}) — set secrets.vault.project`,
  );
};

/**
 * the regions new secrets are stored in: the explicit `regions`,
 * otherwise the regions of the google-cloudrun deploys (secrets live
 * where the app runs). `undefined` means automatic (global) replication,
 * when there is no cloudrun deploy to derive them from.
 */
export const resolveGsmRegions = (
  config: Config,
  vaultConfig: { regions?: string[] },
): string[] | undefined => {
  if (vaultConfig.regions !== undefined) {
    const { regions } = vaultConfig;
    if (
      !Array.isArray(regions) ||
      regions.length === 0 ||
      regions.some((r) => typeof r !== "string" || !/^[a-z0-9-]+$/.test(r))
    ) {
      throw new Error(
        `google-secret-manager vault: \`regions\` must be a non-empty list of GCP regions, e.g. ["europe-west6"]`,
      );
    }
    return [...new Set(regions)];
  }
  const deployRegions = [
    ...new Set(
      getCloudRunDeploys(config)
        .map((deploy) => deploy.region)
        .filter(Boolean),
    ),
  ].sort();
  return deployRegions.length > 0 ? deployRegions : undefined;
};

/** GCP label rules: lowercase, [a-z0-9_-], at most 63 chars */
const toLabel = (value: string) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, "_")
    .slice(0, 63);

type GsmSecret = { name: string; labels?: Record<string, string> };

export class GoogleSecretManagerVault implements SecretsVault {
  readonly id: string;

  private readonly project: string;
  private readonly prefix: string;
  /** regions of new secrets; undefined = automatic replication */
  readonly regions?: string[];

  constructor(
    private readonly config: Config,
    vaultConfig: Omit<GsmVaultConfig, "type"> = {},
  ) {
    this.project = resolveGsmProject(config, vaultConfig);
    this.prefix = vaultConfig.prefix ?? DEFAULT_PREFIX;
    this.regions = resolveGsmRegions(config, vaultConfig);
    // regions only affect where new secrets are created, not where they
    // are read from, so they are not part of the cache identity
    this.id = `gsm:${this.project}:${this.prefix}`;
  }

  private get idPrefix() {
    return `${this.prefix}-${this.config.customerName}-${this.config.appName}-`;
  }

  private secretId(env: string, componentName: string, key: string) {
    const id = `${this.idPrefix}${env}-${componentName}-${key}`;
    if (!SECRET_ID_RE.test(id)) {
      throw new Error(
        `secret id '${id}' is not a valid Secret Manager id ([A-Za-z0-9_-], 1-255 chars) — rename the secret, env or component`,
      );
    }
    return id;
  }

  /**
   * env/component/key out of a secret id. env and component come from
   * the labels (they may contain '-'), the KEY is always taken from
   * the id.
   */
  private parseSecretId(secret: GsmSecret) {
    const id = secret.name.split("/").pop() ?? "";
    if (!id.startsWith(this.idPrefix)) return null;
    const labels = secret.labels ?? {};
    const labelEnv = labels["catladder-env"];
    const labelComponent = labels["catladder-component"];
    if (labelEnv === undefined || labelComponent === undefined) return null;
    const rest = id.slice(this.idPrefix.length);
    const env = rest.slice(0, labelEnv.length);
    if (toLabel(env) !== labelEnv || rest[env.length] !== "-") return null;
    const afterEnv = rest.slice(env.length + 1);
    const componentName = afterEnv.slice(0, labelComponent.length);
    if (
      toLabel(componentName) !== labelComponent ||
      afterEnv[componentName.length] !== "-"
    ) {
      return null;
    }
    const key = afterEnv.slice(componentName.length + 1);
    return key ? { env, componentName, key } : null;
  }

  /**
   * lists the app's secrets (metadata only), then accesses the values
   * one by one — with `names`, only those.
   *
   * A secret the account may not access (PERMISSION_DENIED, e.g.
   * developers allowed to read only the local env's secrets) is
   * skipped with one summarising warning. It still fails when the
   * listing is denied or when nothing at all is readable, so a
   * missing role or a wrong account does not pass silently.
   */
  async readAllSecrets(
    io: IO | null,
    { names }: ReadSecretsOptions = {},
  ): Promise<Record<string, string>> {
    const secrets = await runGcloudJson<GsmSecret[]>([
      "secrets",
      "list",
      `--project=${this.project}`,
      `--filter=labels.catladder-app=${toLabel(this.config.appName)}`,
    ]);
    const wanted = names ? new Set(names) : undefined;

    const result: Record<string, string> = {};
    const denied: { env: string; error: GcloudPermissionError }[] = [];
    for (const secret of secrets) {
      const parsed = this.parseSecretId(secret);
      if (!parsed) continue;
      const name = getSecretVarName(
        parsed.env,
        parsed.componentName,
        parsed.key,
      );
      if (wanted && !wanted.has(name)) continue;
      const id = secret.name.split("/").pop() as string;
      try {
        result[name] = await runGcloud([
          "secrets",
          "versions",
          "access",
          "latest",
          `--secret=${id}`,
          `--project=${this.project}`,
        ]);
      } catch (e) {
        if (e instanceof GcloudPermissionError) {
          denied.push({ env: parsed.env, error: e });
          continue;
        }
        // disabled/destroyed latest version (FAILED_PRECONDITION) or a
        // secret deleted between list and access (NOT_FOUND)
        if (
          e instanceof GcloudError &&
          (e.code === "FAILED_PRECONDITION" || e.code === "NOT_FOUND")
        ) {
          io?.log(`⚠️ secret ${id} has no enabled version, skipping`);
          continue;
        }
        throw e;
      }
    }

    if (denied.length > 0) {
      // nothing readable at all: a missing role or the wrong account
      if (Object.keys(result).length === 0) throw denied[0].error;
      const envs = [...new Set(denied.map(({ env }) => env))].sort();
      io?.log(
        `⚠️ ${denied.length} secret${denied.length === 1 ? "" : "s"} not readable with your gcloud account (${envs.join(", ")}) — skipped`,
      );
    }
    return result;
  }

  /**
   * upserts per key (describe → create → add version). `options.backup`
   * is a no-op: Secret Manager retains previous versions, and we never
   * destroy or disable them — not even for `backup: false`.
   */
  async writeSecrets(
    io: IO,
    env: string,
    componentName: string,
    secrets: Record<string, unknown>,
    _options?: WriteSecretsOptions,
  ): Promise<void> {
    const entries = Object.entries(secrets).map(([key, value]) => ({
      id: this.secretId(env, componentName, key),
      key,
      payload: typeof value === "string" ? value : JSON.stringify(value),
    }));
    // validate everything before touching anything
    for (const { key, payload } of entries) {
      if (Buffer.byteLength(payload, "utf-8") > MAX_PAYLOAD_BYTES) {
        throw new Error(
          `secret '${key}' exceeds the Secret Manager limit of 64 KiB`,
        );
      }
    }

    for (const { id, payload } of entries) {
      if (!(await this.exists(id))) {
        await runGcloud([
          "secrets",
          "create",
          id,
          `--project=${this.project}`,
          ...this.replicationArgs(),
          `--labels=${[
            ["catladder-env", env],
            ["catladder-component", componentName],
            ["catladder-app", this.config.appName],
          ]
            .map(([k, v]) => `${k}=${toLabel(v)}`)
            .join(",")}`,
        ]);
      }
      await runGcloud(
        [
          "secrets",
          "versions",
          "add",
          id,
          `--project=${this.project}`,
          "--data-file=-",
        ],
        payload,
      );
    }
  }

  /**
   * replication of newly created secrets: user-managed in the vault's
   * regions, otherwise automatic (global)
   */
  private replicationArgs(): string[] {
    return this.regions
      ? [
          "--replication-policy=user-managed",
          `--locations=${this.regions.join(",")}`,
        ]
      : ["--replication-policy=automatic"];
  }

  private async exists(id: string): Promise<boolean> {
    try {
      await runGcloud(["secrets", "describe", id, `--project=${this.project}`]);
      return true;
    } catch (e) {
      if (e instanceof GcloudError && e.code === "NOT_FOUND") {
        return false;
      }
      throw e;
    }
  }
}
