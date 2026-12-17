import type { Config } from "@catladder/pipeline";
import {
  getEnvironment,
  getLocalAccessGcpSecretName,
  getSecretVarName,
  getVaultConfig,
} from "@catladder/pipeline";
import type { IO } from "../core/types";
import { getDeclaredLocalAccessEnvs } from "../localAccess/declared";
import { BitwardenVault } from "./BitwardenVault";
import type { CachedSecrets } from "./cache";
import {
  readSecretsCache,
  updateSecretsCache,
  writeSecretsCache,
} from "./cache";
import { GitlabVault } from "./GitlabVault";
import { GoogleSecretManagerVault } from "./GoogleSecretManagerVault";
import type { SecretsMode, SecretsVault, WriteSecretsOptions } from "./types";

/**
 * only secrets of this env are cached locally — the other envs'
 * secrets have no business sitting on developer machines
 */
const CACHED_ENV = "local";

export type VaultManagerOptions = {
  mode?: SecretsMode;
  /**
   * default IO for vault interactions (logging, unlock prompts).
   * Method-level io takes precedence.
   */
  io?: IO | null;
};

/**
 * owns the configured vault, the secrets mode and the local cache.
 * The vault is the readable source of truth for secrets; CI backends
 * only receive mirrored copies.
 */
export class VaultManager {
  readonly mode: SecretsMode;

  readonly vault: SecretsVault;

  private readonly io: IO | null;

  /** refresh mode bypasses the cache only once per manager */
  private refreshed = false;

  constructor(
    private readonly config: Config,
    options: VaultManagerOptions = {},
  ) {
    this.mode = options.mode ?? "auto";
    this.io = options.io ?? null;
    this.vault = this.createVault();
  }

  private createVault(): SecretsVault {
    const vaultConfig = getVaultConfig(this.config);
    switch (vaultConfig.type) {
      case "gitlab":
        return new GitlabVault();
      case "bitwarden":
        return new BitwardenVault(
          this.config,
          vaultConfig,
          // unlock prompts need a mode that allows them AND an IO that
          // can actually prompt (catenv under direnv/turbo/CI cannot)
          (this.mode === "auto" || this.mode === "refresh") &&
            (this.io?.interactive ?? true),
        );
      case "google-secret-manager":
        return new GoogleSecretManagerVault(this.config, vaultConfig);
    }
  }

  /**
   * the vault secrets, served from the local cache when it contains
   * all required names; otherwise (depending on the mode) refreshed
   * from the vault. Only the "local" env is (re-)cached.
   *
   * `fresh` always reads the vault (unless the mode is offline): for
   * callers that show the values for editing, where a stale cached
   * value written back would overwrite a newer one in the vault.
   */
  async readSecrets(
    requiredNames: string[],
    io: IO | null = this.io,
    { fresh = false }: { fresh?: boolean } = {},
  ): Promise<Record<string, string>> {
    const bypassCache =
      (fresh && this.mode !== "offline") ||
      (this.mode === "refresh" && !this.refreshed);
    const cache = bypassCache ? null : await readSecretsCache();
    // known entries include recorded misses (null values), so declared
    // but intentionally unset secrets don't force a vault refresh
    const known =
      cache?.vaultId === this.vault.id
        ? flattenSecrets(cache.secrets)
        : undefined;

    const missing = requiredNames.filter((name) => !(name in (known ?? {})));
    // nothing missing (or nothing required at all): don't touch the vault
    if (missing.length === 0 && (known || requiredNames.length === 0)) {
      return withoutMisses(known ?? {});
    }

    if (this.mode === "offline") {
      if (missing.length > 0) {
        io?.log(
          `⚠️ vault is offline (--vault-mode offline) and ${missing.length} secrets are not in the local cache: ${missing.join(", ")}`,
        );
      }
      return withoutMisses(known ?? {});
    }

    const cacheable = await this.cacheableKeys();
    // only what is required plus what gets cached: a vault that reads
    // secret by secret then never touches other envs' secrets (which
    // a developer's account may not be allowed to read)
    const secrets = await this.vault.readAllSecrets(io, {
      names: [
        ...new Set([
          ...requiredNames,
          ...Object.entries(cacheable).flatMap(([componentName, keys]) =>
            keys.map((key) => getSecretVarName(CACHED_ENV, componentName, key)),
          ),
        ]),
      ],
    });
    this.refreshed = true;
    await writeSecretsCache(
      this.vault.id,
      this.cacheableSubset(cacheable, secrets),
    );
    return secrets;
  }

  /**
   * writes secrets of one env/component to the vault and updates the
   * local cache (write-through, "local" env only)
   */
  async writeSecrets(
    env: string,
    componentName: string,
    secrets: Record<string, unknown>,
    io: IO | null = this.io,
    options: WriteSecretsOptions = {},
  ): Promise<void> {
    if (!io) {
      throw new Error("writing to the vault requires an interactive context");
    }
    await this.vault.writeSecrets(io, env, componentName, secrets, options);
    if (env === CACHED_ENV) {
      await updateSecretsCache(
        this.vault.id,
        env,
        componentName,
        Object.fromEntries(
          Object.entries(secrets).map(([key, value]) => [
            key,
            typeof value === "string" ? value : JSON.stringify(value),
          ]),
        ),
      );
    }
  }

  /**
   * updates the local cache only (the vault already holds the values),
   * "local" env only
   */
  async cacheSecrets(
    env: string,
    componentName: string,
    secrets: Record<string, string>,
  ): Promise<void> {
    if (env !== CACHED_ENV) return;
    await updateSecretsCache(this.vault.id, env, componentName, secrets);
  }

  /** the declared secret keys of the "local" env, per component */
  private async cacheableKeys(): Promise<Record<string, string[]>> {
    const keys: Record<string, string[]> = {};
    for (const componentName of Object.keys(this.config.components)) {
      keys[componentName] = await this.declaredSecretKeys(componentName);
    }
    return keys;
  }

  /**
   * the subset of the vault secrets that may be cached: the declared
   * secrets of the "local" env, per component, as a hierarchy
   */
  private cacheableSubset(
    cacheable: Record<string, string[]>,
    flatSecrets: Record<string, string>,
  ): CachedSecrets {
    const local: CachedSecrets[string] = {};
    for (const [componentName, keys] of Object.entries(cacheable)) {
      const values = Object.fromEntries(
        keys.map((key): [string, string | null] => [
          key,
          // null records "absent in the vault" (a known miss)
          flatSecrets[getSecretVarName(CACHED_ENV, componentName, key)] ?? null,
        ]),
      );
      if (Object.keys(values).length > 0) {
        local[componentName] = values;
      }
    }
    return Object.keys(local).length > 0 ? { [CACHED_ENV]: local } : {};
  }

  private async declaredSecretKeys(componentName: string): Promise<string[]> {
    return [
      ...(await this.declaredEnvSecretKeys(componentName)),
      // the local access keys `project setup` provisions are not part
      // of any env's vars, but belong to the cached local secrets
      ...getDeclaredLocalAccessEnvs(this.config, componentName).map(
        getLocalAccessGcpSecretName,
      ),
    ];
  }

  private async declaredEnvSecretKeys(
    componentName: string,
  ): Promise<string[]> {
    try {
      const { secretEnvVarKeys, jobOnlyVars } = await getEnvironment({
        config: this.config,
        componentName,
        env: CACHED_ENV,
      });
      return [
        ...secretEnvVarKeys,
        ...jobOnlyVars.build.secretEnvVarKeys,
        ...jobOnlyVars.deploy.secretEnvVarKeys,
      ].map(({ key }) => key);
    } catch {
      // components without a local env simply have nothing to cache
      return [];
    }
  }
}

/**
 * the cache hierarchy as a flat map of raw secret variable names
 * (null values = recorded misses)
 */
const flattenSecrets = (
  secrets: CachedSecrets,
): Record<string, string | null> =>
  Object.fromEntries(
    Object.entries(secrets).flatMap(([env, components]) =>
      Object.entries(components).flatMap(([componentName, values]) =>
        Object.entries(values).map(([key, value]) => [
          getSecretVarName(env, componentName, key),
          value,
        ]),
      ),
    ),
  );

/**
 * only actual values — recorded misses stay unresolved, like any other
 * unset variable
 */
const withoutMisses = (
  known: Record<string, string | null>,
): Record<string, string> =>
  Object.fromEntries(
    Object.entries(known).filter(
      (entry): entry is [string, string] => entry[1] !== null,
    ),
  );
