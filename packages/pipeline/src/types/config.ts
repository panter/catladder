import type { BuildConfig } from "../build/types";
import type { DeployConfig, Gcloudregion } from "../deploy/types";

import type { CatladderJobSpec } from "./jobs";
import type { ComponentContext, PackageManagerType } from "./context";
import type { PartialDeep } from "./utils";
import type { PipelineType, WorkspaceBuildConfig } from "..";
import type { AgentConfig } from "./agent";
import type { Hooks } from "./hooks";
import type { ReleaseConfig } from "./release";
import type { CatladderStore } from "../store";
import type { AgentSkillsConfig } from "../agentSkills/types";
import type { ProjectImageConfig } from "../customImages/projectImages";
import type { VerifyConfig } from "../verify/types";
import type {
  ReviewAppsDeployMode,
  ReviewAppsDraftsMode,
} from "../reviewAppsPolicy";

export const ALL_PIPELINE_TRIGGERS = [
  "mainBranch",
  "mr",
  "taggedRelease",
] as const;
export type PipelineTrigger = (typeof ALL_PIPELINE_TRIGGERS)[number];

/**
 * a pipeline that runs on pushes to one specific branch (in addition to
 * the built-in triggers). Declared by an env via its `on` config.
 */
export type BranchPipelineTrigger = { branch: string };

/**
 * everything a pipeline (and therefore an env's jobs) can run on
 */
export type EnvPipelineTrigger = PipelineTrigger | BranchPipelineTrigger;

/**
 * the `on` config of an env: a trigger, or `false` for an env that is
 * not part of any pipeline (like `local`)
 */
export type EnvOnConfig = EnvPipelineTrigger | false;

export const isBranchTrigger = (
  trigger: EnvPipelineTrigger,
): trigger is BranchPipelineTrigger =>
  typeof trigger === "object" && trigger !== null && "branch" in trigger;

export const envTriggerEquals = (
  a: EnvOnConfig | undefined,
  b: EnvPipelineTrigger,
): boolean => {
  if (a === undefined || a === false) return false;
  if (isBranchTrigger(b)) return isBranchTrigger(a) && a.branch === b.branch;
  return a === b;
};

/**
 * all env types with their trigger.
 * Each env type has a default env with the same name which is always included
 */
export const ENV_TYPES = {
  dev: {
    triggers: ["mainBranch"],
  },
  review: {
    triggers: ["mr"],
  },
  stage: {
    triggers: ["taggedRelease"],
  },
  prod: {
    triggers: ["taggedRelease"],
  },
  local: {
    triggers: [],
  },
} as const;

export const DEFAULT_ENVS = Object.keys(ENV_TYPES);
export const DEFAULT_ENV_TYPES = DEFAULT_ENVS as EnvType[];
export type EnvType = keyof typeof ENV_TYPES;

export const isKnowEnvType = (env: string): env is EnvType => {
  return env in ENV_TYPES;
};

export type EnvVars = {
  /**
   * public env vars (means: they are checked in the repo).
   *
   * You can reuse env vars in other vars using ${OTHER_VAR}.
   * You an reuse other public env vars, or secret env vars
   *
   * EXAMPLE: A_VAR: "the other var is ${OTHER_VAR}"
   *
   * You can reuse vars from other components in the same project using ${componentName:variableName}
   * EXAMPLE: A_VAR: "the other var is ${api:OTHER_VAR}"
   */

  public?: Record<string, any>;
  /**
   * env vars whose values live in the vault (managed with catladder/cli).
   *
   * Preferred form is a record with the kind per key:
   * - "secret": sensitive — masked where the platform supports it
   * - "variable": vault-stored but not sensitive (ids, host suffixes) —
   *   never masked, so log links stay clickable and environment urls work
   * - an object for additional per-key config
   *
   * EXAMPLE: secret: { API_KEY: "secret", PROJECT_ID: "variable" }
   *
   * The plain string[] form (all keys secret) is deprecated.
   */
  secret?: string[] | Record<string, SecretVarKind | SecretVarConfig>;
};

export type SecretVarKind = "secret" | "variable";

export type SecretVarConfig = {
  kind?: SecretVarKind;
  /** hidden env vars are not shown in config-secrets */
  hidden?: boolean;
};

export type DefaultEnvConfig = {
  /**
   * how the app is deployed
   */
  deploy: DeployConfig | false;
  /**
   * how the app is built and its runtime
   */
  build: BuildConfig | false;
  /**
   * environment variables
   */
  vars?: EnvVars;

  /**
   * post-deploy verification: runs a job in the `verify` stage after the deploy,
   * e.g. an e2e test suite against the freshly deployed environment.
   *
   * Runs in all deployed envs by default, disable per env with `verify: false`
   */
  verify?: VerifyConfig | false;
};

export type DevLocalEnvConfig = {
  vars?: EnvVars;
  /**
   * port that is used. If not set, 3000 is used.
   * set false to not set a port at all
   */
  port?: number | false;
};
type AddOverrideFunction<T> = {
  [K in keyof T]:
    | T[K] // either accept the value
    | ((defaultValue: T[K]) => T[K]) // or function that returns the value
    | (T[K] extends Record<string, unknown> | undefined // unknown is important, see https://stackoverflow.com/questions/71422178/typescript-record-accepts-array-why
        ? AddOverrideFunction<T[K]>
        : never); // or a nested object
};

type EnvConfigWithOverride<E extends EnvType = EnvType> = AddOverrideFunction<
  EnvConfig<E>
>;
export type EnvConfig<E extends EnvType = EnvType> = {
  /**
   * type of the env (stage, prod, review, dev)
   */
  type?: E;
  /**
   * host that is used. If not set, a "canonical" url is created
   */
  host?: string;
  /**
   * per-component override of the environment's autoStop (see
   * {@link EnvironmentConfig.autoStop} — each component has its own
   * gitlab environment, so the duration may differ per component)
   */
  autoStop?: string | false;
} & PartialDeep<DefaultEnvConfig>;

/**
 * project-wide declaration and tuning of an environment (the top-level
 * `environments` config). Environments are a project-wide concept —
 * every component deploys to a declared env unless it opts out with
 * `env.<name>: false`. Anything that must be consistent across
 * components (which envs exist, when they deploy) lives here; the
 * per-component `env.<name>` entries only override component-local
 * things (vars, deploy settings, host, autoStop).
 */
export type EnvironmentConfig = {
  /**
   * the type of env this behaves like (dev, review, stage, prod) —
   * think of it as a preset: it supplies all defaults (when the env
   * deploys, autoStop, deploy policy like rollback history and manual
   * prod deploys) and the env's identity for tooling (the `ENV_TYPE`
   * env var / `env-type` label). Everything it implies can be
   * overridden explicitly. Required for envs whose name is not itself
   * an env type.
   */
  type?: EnvType;

  /**
   * when this env deploys. Defaults from the env type:
   * - dev: "mainBranch" (pushes to the default branch)
   * - review: "mr" (merge requests / pull requests; the env is created
   *   per MR and torn down when it closes)
   * - stage / prod: "taggedRelease" (release tags)
   * - local: false (not part of any pipeline)
   *
   * `{ branch: "next" }` deploys the env on pushes to that branch —
   * one stable environment tracking a long-lived branch.
   *
   * `false` keeps the env but never deploys it from a pipeline (like
   * `local`): it still exists for `catladder project setup`, secrets and
   * catenv. To remove an env from the project entirely, disable it
   * instead: `environments: { stage: false }`.
   */
  on?: EnvOnConfig;

  /**
   * how long the environment stays up after its last deployment before
   * gitlab stops it automatically (gitlab `auto_stop_in`, e.g. "3 days").
   * `false` disables auto-stopping. Defaults from the env type, tunable
   * project-wide via the top-level `autoStop` durations: review
   * "1 week", dev "4 weeks", everything else never.
   *
   * Only applies to stoppable deployments, and only on gitlab (github
   * review apps stop when their pull request closes). Components can
   * override it per env (`env.<name>.autoStop`).
   *
   * NOTE: an explicit value here is a literal — setting it on a review
   * env opts that env out of the pin-label mechanism (the top-level
   * `autoStop.pinLabel`), which only steers the default review lifetime.
   */
  autoStop?: string | false;

  /**
   * inherit from another environment (see {@link EnvironmentInheritConfig}):
   *
   * `inherit: "dev"` makes this env use dev's per-component config
   * overrides AND dev's secret values. The object form controls the two
   * axes separately.
   */
  inherit?: EnvironmentInheritConfig;

  /**
   * read-only access to this env's cloud resources for LOCAL use
   * (agents, scripts), see {@link LocalAccessConfig}. Overrides the
   * project default (top-level `localAccess`) entirely; `false`
   * switches it off for this env.
   */
  localAccess?: LocalAccessConfig;
};

/**
 * what an environment inherits from another environment.
 *
 * The string shorthand `inherit: "dev"` means
 * `{ config: "dev", secrets: "dev" }`.
 *
 * - `config`: the named env's per-component overrides (`env.<name>` in
 *   each component — vars, deploy/build settings, autoStop) are merged
 *   in below this env's own overrides: component base → inherited env's
 *   overrides → own overrides. `host` and `type` are never inherited
 *   (a host must stay unique per env). The env's `type` defaults to the
 *   inherited env's type.
 * - `secrets`: this env uses the named env's secret VALUES — all or
 *   nothing: its jobs reference the other env's secret variables
 *   (`CL_<OTHERENV>_...`) and it has no secret store of its own, so the
 *   secrets CLI manages them via the other env and rotating them
 *   affects both envs. Set to `false` (or omit in the object form) for
 *   own secrets.
 *
 * Inheriting from `local` is not possible, chains are followed, cycles
 * are an error.
 */
/**
 * the top-level `environments` config: per env either its project-wide
 * declaration/tuning, or `false` to disable the env for the whole
 * project (all components, setup, secrets, pipelines, catenv).
 */
export type EnvironmentsConfig = Record<string, EnvironmentConfig | false>;

/**
 * the project-wide config of `env` (undefined when not declared or
 * disabled)
 */
export const getEnvironmentConfig = (
  environments: EnvironmentsConfig | undefined,
  env: string,
): EnvironmentConfig | undefined => environments?.[env] || undefined;

export const isEnvironmentDisabled = (
  environments: EnvironmentsConfig | undefined,
  env: string,
): boolean => environments?.[env] === false;

/**
 * named bundles of gcp roles for {@link LocalAccessGcpConfig}
 *
 * - `logs`: `roles/logging.viewer` only. Deliberately NOT
 *   `roles/run.viewer`: cloud run services/jobs are deployed with
 *   their secrets as plain env vars, so anything with `run.*.get`
 *   can read every deployed secret.
 * - `vertex`: `roles/aiplatform.user`, to call Vertex AI models (e.g.
 *   for local evals). NOT read-only: it may use (and bill) every Vertex
 *   AI API of the project and create, change and delete Vertex AI
 *   resources (datasets, endpoints, models, jobs). It reads no other
 *   service's data. Only available as a preset, `roles` rejects it.
 */
export type LocalAccessGcpPreset = "logs" | "vertex";

export type LocalAccessGcpConfig = {
  /** preset role bundles, see {@link LocalAccessGcpPreset} */
  presets?: LocalAccessGcpPreset[];
  /**
   * additional explicit roles (e.g. `roles/monitoring.viewer`).
   * Write/admin roles are rejected; everything else you grant here is
   * your responsibility — the key file lives on developer machines.
   */
  roles?: string[];
  /**
   * lifts the default allow-list (only a few known-safe roles:
   * logging/monitoring/errorreporting viewers; custom roles need this).
   * Write/admin/impersonation roles and roles exposing secrets
   * (`roles/viewer`, `roles/run.viewer`, secret accessors) stay denied.
   * What you grant beyond the allow-list is your responsibility.
   */
  allowAnyRole?: boolean;
  /**
   * also export the key file path under this env var name in the
   * `local` env of the component (in addition to
   * `CATLADDER_LOCAL_ACCESS_GCP_<ENV>_KEY_FILE`), e.g.
   * `GOOGLE_APPLICATION_CREDENTIALS` so google client libraries use the
   * key instead of a personal ADC login. Every process that loads the
   * component's env then acts as the service account, so declare it in
   * one env only (two envs exporting the same name are rejected).
   * Overrides a var of the same name declared in `vars` while the key
   * file exists.
   */
  credentialsEnvVar?: string;
};

/**
 * which access LOCAL use gets for an env (read-only, unless a preset
 * like `vertex` says otherwise). `project setup`
 * creates a dedicated service account per component/env, grants exactly
 * these bindings (and removes bindings no longer declared) and stores
 * its key in the secret store under the `local` env — never in CI
 * variables. catenv writes the key to a gitignored file.
 *
 * `false` disables it. Without a declaration nothing is created: the
 * env stays reachable with the personal gcloud login only.
 */
export type LocalAccessConfig =
  | {
      /** google cloud (only for components deploying to google cloud run) */
      gcp?: LocalAccessGcpConfig;
      /**
       * read-only access to the env's cloud sql database (only for
       * google cloud run components with `cloudSql`)
       */
      db?: LocalAccessDbConfig;
    }
  | false;

/**
 * `"readonly"`: `project setup` creates a postgres role that may only
 * SELECT (on the `public` schema, including tables created later) and
 * stores its credentials in the local secret store. It also grants the
 * local access service account `roles/cloudsql.client`, which is needed
 * to reach the instance through the cloud sql proxy — note that this
 * role is project-wide and lets the key connect to every cloud sql
 * instance of the project (a login is still required).
 *
 * Not allowed for `prod` envs unless declared explicitly with
 * `{ mode: "readonly", allowProd: true }`.
 */
export type LocalAccessDbConfig =
  | "readonly"
  | {
      mode: "readonly";
      /** allow the declaration on envs of type `prod` */
      allowProd?: boolean;
    };

export type EnvironmentInheritConfig =
  | string
  | {
      /** env whose per-component config overrides are inherited */
      config?: string;
      /** env whose secret values are used (all-or-nothing); false = own secrets */
      secrets?: string | false;
    };

export type EnvConfigWithComponent = EnvConfig<EnvType> & ComponentConfig;

export type CustomEnv = EnvConfigWithOverride & {
  type: EnvType;
};
export type Env<C extends ConfigProps = never> = {
  /**
   * local is a special env that is only used in local development
   */
  local?: AddOverrideFunction<DevLocalEnvConfig>;

  dev?: EnvConfigWithOverride<"dev"> | false;
  stage?: EnvConfigWithOverride<"stage"> | false;
  review?: EnvConfigWithOverride<"review"> | false;
  prod?: EnvConfigWithOverride<"prod"> | false;
  // unfortunatly, typescript does not properly support objects with a mix of known and unknown properties.
  // for backwards compatiblity we allow unknown props, but we cannot type it (typescript problem)
  // however, we now support providing custom envs through a generic parameter of `Config`
} & Partial<Record<C["CustomEnvs"], EnvConfigWithOverride | false>> &
  Record<string, any>;
export type ComponentConfig<C extends ConfigProps = never> = {
  /**
   * specify environment configurations
   */
  env?: Env<C>;
  /**
   * the directory of the component (e.g. where the package.json or similar is located). You can set "." if you only have one app.
   */
  dir: string;

  /**
   * add custom jobs. Can be an array or a function that receives the context and returns an array of jobs.
   * For convenience, all env vars are injectd as variables
   *
   * customJobs are a last-resort escape hatch. Prefer a first-class
   * config option whenever one exists.
   *
   * Please raise an issue on
   * https://github.com/panter/catladder/issues
   * to let us know about why you need to use custom jobs.
   * This feedback will help us to generalize use cases
   */
  customJobs?:
    | CatladderJobSpec[]
    | ((context: Omit<ComponentContext, "customJobs">) => CatladderJobSpec[]);

  /**
   * whether to create a .env
   *
   * Be careful, this will overwrite any existing .env file!
   *
   * if set to true it will create .env locally and during build.
   * Be careful: the .env file usually ends up in the build artifacts.
   * Use this for apps and clients where env does not contain any secrets
   *
   *
   * if set to "local" it will only create .env file locally.
   * Use this in combination with @dotenvx/dotenvx or node 20 to start apps locally with .env files
   * During build and runtime, it relies on the env vars set in the environment
   *
   * @defaultValue true
   *
   */
  dotEnv?: boolean | "local";
  /**
   * whether to create a env.d.ts localy and during build jobs
   *
   * @defaultValue true
   */
  envDTs?: boolean;
} & DefaultEnvConfig;

export type ConfigProps = {
  CustomEnvs: string;
};

/** Options for concurrency in a generated GitHub workflow. */
export type GithubConcurrencyOptions = {
  /** Concurrency group; defaults to "catladder-main". */
  group?: string;
  /** Cancel a running workflow when superseded; defaults to false. */
  cancelInProgress?: boolean;
};

/** vCPU sizes of blacksmith's x64 ubuntu runners */
export type BlacksmithRunnerVcpu = 2 | 4 | 8 | 16 | 32;

/**
 * celesto runner sizes: micro (1 vCPU / 2 GB), small (1 / 4), standard
 * (2 / 4), memory (2 / 8), large (4 / 16), xl (8 / 32)
 */
export type CelestoRunnerSize =
  | "micro"
  | "small"
  | "standard"
  | "memory"
  | "large"
  | "xl";

/**
 * a github runner: a literal `runs-on` label (e.g. "ubuntu-latest", a
 * larger github runner or a self-hosted label), or a third-party runner
 * provider whose label catladder derives.
 *
 * Third-party runners need the provider's GitHub App installed on the
 * repository — see the catladder-pipelines skill.
 */
export type GithubRunner =
  | string
  | {
      /** blacksmith.sh (x64 ubuntu 24.04) */
      provider: "blacksmith";
      /** @default 2 */
      vcpu?: BlacksmithRunnerVcpu;
    }
  | {
      /** celesto.ai/ci (x64 ubuntu 24.04) */
      provider: "celesto";
      /** @default "memory" (2 vCPU / 8 GB, like github's ubuntu-latest) */
      size?: CelestoRunnerSize;
    };

export type GithubRunnerOptions = {
  /**
   * runner of all component and workspace jobs (build, test, lint,
   * docker, deploy, …)
   *
   * @default "ubuntu-latest"
   */
  default?: GithubRunner;
  /**
   * runner of catladder's housekeeping jobs (image check, ✅ aggregate
   * checks, review deploy triggers and guards, the changeset check).
   * They run for seconds, so a provider's smallest size usually fits;
   * the release jobs have their own option, `release`.
   *
   * @default the provider's small size (blacksmith 2 vCPU, celesto
   * "standard"), or `default` when that is a literal label
   */
  light?: GithubRunner;
  /**
   * runner of the release jobs: the `create-release` job (of the main
   * workflow with `releases.when: "auto"`, of the 🚀 create release
   * workflow otherwise) and the release-on-green workflow. They push
   * with the release deploy key and publish, so this is where to keep
   * github's `ubuntu-latest` when `light` moves to a third-party
   * provider.
   *
   * @default `light`
   * @example "ubuntu-latest"
   */
  release?: GithubRunner;
  /**
   * per-job runners, keyed by the job name without emoji (`test`,
   * `lint`, `app`, `docker`, `deploy`, `verify`, `audit`, `stop`, …),
   * optionally scoped to a component or workspace: `"api/test"`.
   * The scoped key wins over the plain one.
   *
   * @example { test: { provider: "blacksmith", vcpu: 4 } }
   */
  jobs?: Record<string, GithubRunner>;
  /**
   * per-environment runners for all jobs of that environment, keyed by
   * env name. Wins over `jobs` and `default`: it exists to keep the
   * jobs that see an environment's secrets (typically `prod`) on
   * runners you trust, e.g. github's own `ubuntu-latest`.
   *
   * @example { prod: "ubuntu-latest" }
   */
  environments?: Record<string, GithubRunner>;
};

/**
 * `pipelines.github.runner`: one runner for every job, or default /
 * light / per-job runners
 */
export type GithubRunnerConfig = GithubRunner | GithubRunnerOptions;

/**
 * per-pipeline-type options
 */
export type PipelineOutputOptions = {
  /**
   * the git remote that points to this CI system's repository.
   * Relevant during migrations, where e.g. gitlab is `origin` and
   * github is a second remote.
   *
   * defaults to "origin"
   */
  gitRemote?: string;

  /**
   * github only: the `owner/name` of the github repository.
   *
   * Only needed when catladder cannot resolve it from the git remote at
   * generation time (a checkout without the remote, a tarball, …) and
   * the name contains an uppercase character: ghcr image paths must be
   * lowercase, so a mixed-case repository can't use github's
   * `${{ github.repository }}` context and needs a literal instead.
   *
   * @example "AcmeCorp/nautilus"
   */
  repository?: string;

  /**
   * variables applied to every job of THIS pipeline type only —
   * lowered to gitlab's pipeline-level `variables:` / github's
   * workflow-level `env:`, so job-level `runnerVariables` take
   * precedence.
   *
   * Useful when the CI systems need different values, e.g. a lower
   * `TURBO_CONCURRENCY` for github's small hosted runners.
   */
  runnerVariables?: Record<string, string>;

  /**
   * github only: how many days uploaded workflow artifacts are kept
   * (1-90, whole days).
   *
   * Without it, build artifacts that are only handed over between jobs
   * (those with an `expire_in`) are kept for 3 days, everything else
   * (reports, project artifacts) uses the repository's default
   * retention. When set, it applies to all artifacts uploaded by
   * catladder.
   *
   * Only affects newly uploaded artifacts; existing ones keep their
   * expiry.
   *
   * @example 7
   */
  artifactRetentionDays?: number;

  /**
   * github only: opt-in concurrency for the main workflow only.
   * When main is set, group defaults to "catladder-main" and
   * cancelInProgress defaults to false. Without it, output is unchanged.
   * Cancelling the main workflow also cancels any running auto release job;
   * prefer cancelInProgress: false for projects with automatic releases.
   */
  concurrency?: { main?: GithubConcurrencyOptions };

  /**
   * github only: the runners the generated jobs run on (`runs-on`).
   * Without it every job runs on github's hosted `ubuntu-latest`.
   *
   * Third-party runners (blacksmith, celesto) are much cheaper per
   * minute, but CI jobs see secrets and source code: choosing one is a
   * data-protection decision (provider, region, subprocessors) — see the
   * catladder-pipelines skill.
   *
   * @example { provider: "blacksmith" }
   * @example { default: { provider: "celesto", size: "memory" }, jobs: { test: { provider: "celesto", size: "large" } } }
   */
  runner?: GithubRunnerConfig;
};

/**
 * where secret values are stored and edited (the readable source of
 * truth). CI backends only receive mirrored copies.
 *
 * - "gitlab" (default): the gitlab project variables double as the
 *   secret store (legacy behavior; requires a gitlab project)
 * - bitwarden: secrets live in bitwarden as one yaml note per
 *   env/component (`<customer>/<app>/<env>/<component>/secrets.yml`)
 * - google-secret-manager: one Google Secret Manager secret per value
 *   (`<prefix>-<customer>-<app>-<env>-<component>-<KEY>`), accessed via
 *   the `gcloud` CLI. Previous versions are retained by Secret Manager.
 */
export type SecretsVaultConfig =
  | "gitlab"
  | { type: "gitlab" }
  | {
      type: "bitwarden";
      /**
       * the bitwarden collection holding the secret notes
       * @default "catladder"
       */
      collection?: string;
    }
  | {
      type: "google-secret-manager";
      /**
       * the GCP project holding the secrets. Defaults to the single
       * `projectId` shared by all google-cloudrun deploys; required if
       * there is none or several.
       */
      project?: string;
      /**
       * prefix of all secret ids
       * @default "catladder"
       */
      prefix?: string;
      /**
       * GCP regions new secrets are stored in (user-managed replication),
       * e.g. `["europe-west6"]`; several regions keep a copy in each.
       * Defaults to the regions of the google-cloudrun deploys, so
       * secrets live where the app runs; without any, new secrets use
       * automatic (global) replication. Needed when an organization
       * policy restricts resource locations
       * (`constraints/gcp.resourceLocations`). Only applies when a secret
       * is created; existing secrets keep their replication.
       */
      regions?: Gcloudregion[];
    };

export type SecretsConfig = {
  vault?: SecretsVaultConfig;
};

export type Config<C extends ConfigProps = never> = {
  /**
   * the pipeline type to generate, defaults to gitlab
   *
   * @deprecated use `pipelines` instead
   */
  pipelineType?: PipelineType;

  /**
   * which pipelines to generate. Multiple pipeline types can be enabled
   * at the same time (e.g. during a step-by-step migration from one CI
   * system to another); each generates its own set of files.
   *
   * Defaults to `{ gitlab: true }` (or the deprecated `pipelineType`).
   *
   * @example
   * pipelines: {
   *   gitlab: true,
   * }
   */
  pipelines?: {
    [T in PipelineType]?: boolean | PipelineOutputOptions;
  };

  /**
   * how secrets are stored and shared (see {@link SecretsConfig})
   */
  secrets?: SecretsConfig;

  /**
   * which package manager the project uses. Usually not needed:
   * catladder autodetects it from the `packageManager` field in
   * package.json or the lockfile present (pnpm-lock.yaml / yarn.lock),
   * falling back to yarn. Set it to override the detection.
   */
  packageManager?: PackageManagerType;

  /**
   * materialize the agent skills shipped with catladder (usage guides
   * for AI coding agents like Claude Code) into the repository, so
   * agents working in the project use knowledge matching the installed
   * catladder version. The skills are written on every generation into
   * `catladder-*` directories under the agent skill folders (e.g.
   * `.claude/skills/`) — that namespace is owned by catladder and must
   * not be edited manually.
   *
   * - `true` / omitted (default): write to `.claude/skills/` only
   *   (Claude Code is the only agent that consumes these today)
   * - `false`: opt out (previously generated skills are removed)
   * - `{ targets: [...] }`: write to the given targets, e.g.
   *   `["claude-code", "agents"]` to also populate the cross-agent
   *   `.agents/skills/` directory
   */
  agentSkills?: AgentSkillsConfig;

  /**
   * name of the customer or group
   */
  customerName: string;
  /**
   * name of the app / project
   */
  appName: string;
  /**
   * if a env does not define a host, it will generate a canonical one (e.g. for review, dev and stage).
   * This prop specifies the domain that is used for these urls.
   *
   */
  domainCanonical?: string;

  agents?: Record<string, AgentConfig>;

  /**
   * docker images declared by the project, built automatically in the
   * pipeline: content-hashed into the project's own registry and only
   * rebuilt when their inputs change. Reference them in any `jobImage`
   * field via `{ image: "<key>" }`.
   */
  images?: Record<string, ProjectImageConfig>;

  // shared workspace Builds
  builds?: Record<string, WorkspaceBuildConfig>;

  /**
   * project-wide environment declarations and tuning. Environments are
   * shared across all components, so everything that must be consistent
   * between them (which envs exist, their type, when they deploy) is
   * declared here — components only carry per-component overrides.
   *
   * - tune a default env: `environments: { review: { autoStop: "3 days" } }`
   * - declare an extra env (every component deploys to it unless it
   *   opts out with `env.<name>: false`):
   *   `environments: { next: { type: "dev", on: { branch: "next" } } }`
   * - disable an env for the whole project (no setup, secrets, jobs or
   *   catenv for any component): `environments: { stage: false }`.
   *   A single component opts out with `env.<name>: false` instead.
   */
  environments?: EnvironmentsConfig;

  /**
   * project default for the read-only access LOCAL use gets per env
   * (see {@link LocalAccessConfig}), overridable per env in
   * `environments.<env>.localAccess`. Never applies to the `local` env.
   *
   * @example
   * localAccess: { gcp: { presets: ["logs"] } }
   */
  localAccess?: LocalAccessConfig;

  /**
   * components (sub apps)
   */
  components: Record<string, ComponentConfig<C>>;

  /**
   * additional meta data (only for organisational purposes)
   */
  meta?: {
    labels?: Record<string, string>;
  };

  /**
   * auto-stop of non-production environments (gitlab only): review
   * environments stop automatically after `review` (default "1 week"),
   * dev environments after `dev` (default "4 weeks"). Merging or
   * closing the MR always stops its review environments, independent of
   * these timers.
   *
   * `pinLabel` names the merge-request label that pins an MR's review
   * apps: while the label is set, review deploys use
   * `auto_stop_in: never`, so the apps outlive the timer until the MR
   * is merged or closed. Apply it with `catladder mr pin` (or add the
   * label manually) — it takes effect from the next pipeline of the MR.
   */
  autoStop?: {
    /**
     * lifetime of review environments, in gitlab natural language
     * (e.g. "3 days") or "never"
     * @defaultValue "1 week"
     */
    review?: string;
    /**
     * lifetime of dev environments
     * @defaultValue "4 weeks"
     */
    dev?: string;
    /**
     * the merge-request label that pins review apps, or `false` to
     * disable the pin mechanism
     * @defaultValue "catladder::pin-review"
     */
    pinLabel?: string | false;
  };

  /**
   * when merge requests / pull requests deploy their review apps —
   * useful when many MRs/PRs are opened (e.g. by agents) and most of
   * them don't need a running instance.
   *
   * With anything but the defaults, the delivery chain of every
   * component's review app (docker image → deploy → verify) waits for
   * ONE switch per MR/PR instead of running in every pipeline; tests,
   * lint and audit always run:
   * - gitlab: a `🚀 deploy review` job (manual, or automatic when the
   *   label policy says so). Label changes only apply to the next
   *   pipeline — `catladder mr review-app-on/off` sets the label and
   *   triggers one.
   * - github: the review workflow decides at its start (labels, draft)
   *   and deploys in the same run when the policy says so. Later
   *   changes go through a `▶️ catladder deploy review` workflow,
   *   dispatched by the review workflow once green (when the policy now
   *   says deploy), by adding/removing the label, or by hand with the
   *   PR number. Switching the label off stops the review apps.
   *
   * Per-component `deploy.when` of the review env is ignored then — the
   * switch covers all components.
   */
  reviewApps?: {
    /**
     * - auto: every MR/PR deploys (default)
     * - manual: only on request (play the gate job / dispatch the
     *   workflow)
     * - optIn: only while the MR/PR carries `label`
     * - optOut: unless the MR/PR carries `skipLabel`
     * @defaultValue "auto"
     */
    deploy?: ReviewAppsDeployMode;
    /**
     * the opt-in label
     * @defaultValue "catladder:review-app"
     */
    label?: string;
    /**
     * the opt-out label
     * @defaultValue "catladder:no-review-app"
     */
    skipLabel?: string;
    /**
     * what draft MRs/PRs run:
     * - likeReady: the same as ready ones (default)
     * - checksOnly: tests, lint and audit — the review apps deploy once the
     *   MR/PR is marked ready
     * - skip: nothing (gitlab: marking an MR ready doesn't start a
     *   pipeline, the next push does)
     * @defaultValue "likeReady"
     */
    drafts?: ReviewAppsDraftsMode;
  };

  /**
   * additional vars only for the runner in all jobs.
   */
  runnerVariables?: Record<string, string>;

  /**
   * hook into catladder generation
   */
  hooks?: Hooks;

  /**
   * configure tagged releases
   */
  releases?: ReleaseConfig;

  /**
   * contents of `.catladder-store/store.yml` — non-secret, machine-fetched
   * values written by `catladder project setup` (e.g. gcloud project
   * numbers).
   *
   * Attached automatically when the config is read from disk; do not set
   * this manually in catladder.ts.
   */
  store?: CatladderStore;
};
