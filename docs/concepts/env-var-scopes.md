# Concept: scoping env vars and secrets to where they are needed

Status: **draft for review** (bead `cat-vju`). No code changes in this PR yet.
If the concept is approved, the implementation follows in this same PR/branch
(`feat/env-var-scopes`).

Related: `cat-92k.3` (which GCP viewer roles can read deployed secrets, and
moving Cloud Run secrets to Secret Manager). That spike is about _how a secret
is stored once it reaches the runtime_. This concept is about _whether it
should reach the runtime (or the build, or the deploy job) at all_. The two
compose: a smaller runtime set means fewer secrets to move.

## 1. Problem

Vars and secrets declared in `vars` of a component feed one shared map:
the deployed application, application build, deploy, custom and verify jobs,
generated `.env` files and local `catenv` resolution consume it. Lint/test and
stop/rollback have narrower named-variable sets, but backend credentials can
still reach them, as section 2 distinguishes. That was a
deliberate simplification ("all variables are available on build-time and
run-time", `apps/docs/docs/2_environment_variables.md`). It widens the blast
radius of every secret:

- A deploy-only credential ends up in the running service.
- A runtime-only DB password reaches the application build and the `.env`
  written during that build; raw CI credentials can reach test jobs too.
- Build-only tokens (e.g. a private registry token) are pushed to production.
- Anything that can read a Cloud Run revision / Kubernetes secret / CI job
  environment can read all of it.

`build.jobVars` and `deploy.jobVars` were added as a workaround, but they only
_narrow_ the named alias to one job class and cannot express
"everywhere except runtime". The rest of the model stays unscoped.

## 2. Current state

### 2.1 Where vars and secrets are defined

Code paths below are relative to `packages/pipeline/src/` unless they start
with `apps/`, `skills/` or `runner-images/` (repo-relative). Verified against
`origin/main` at `48ac0709` for this refresh.

| #   | Source                                                                                                                                                | Where in code                                                                                                                                                                                                                   | Notes                                                                                                                                                                       |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1  | `vars.public` of component / `env.<name>.vars`                                                                                                        | `types/config.ts` (`EnvVars`), merged in `context/getEnvironmentVariables.ts`                                                                                                                                                   | checked in; `${VAR}` and `${component:VAR}` references; values stringified                                                                                                  |
| D2  | `vars.secret` (record with `kind` / `hidden`, or deprecated `string[]`)                                                                               | `types/config.ts` (`SecretVarKind`, `SecretVarConfig`), `context/utils/envVars.ts` (`normalizeSecretVarsConfig`)                                                                                                                | value lives in the vault; job sees `$CL_<secretsEnv>_<component>_<KEY>`                                                                                                     |
| D3  | `env.<name>.vars` overrides (arrays are replaced, functions merge)                                                                                    | `AddOverrideFunction` in `types/config.ts`; example `override-secrets.ts`                                                                                                                                                       | per-env override of D1/D2                                                                                                                                                   |
| D4  | env `inherit` (`config` and `secrets` axes)                                                                                                           | `EnvironmentInheritConfig`; `secretsEnv` in the environment context                                                                                                                                                             | `secrets: "dev"` makes the env read `CL_DEV_*`; all or nothing                                                                                                              |
| D5  | `build.jobVars`                                                                                                                                       | `build/types.ts` (`BuildConfigBase.jobVars`), `context/transformJobOnlyVars.ts`                                                                                                                                                 | build-time jobs only; no cross-component references                                                                                                                         |
| D6  | `deploy.jobVars`                                                                                                                                      | `deploy/types/base.ts`, same transform                                                                                                                                                                                          | deploy/stop/rollback jobs only; no cross-component references                                                                                                               |
| D7  | predefined vars: `ENV_SHORT`, `ENV_TYPE`, `APP_DIR`, `BUILD_INFO_*`, `HOSTNAME`, `ROOT_URL`, `HOSTNAME_INTERNAL`, `ROOT_URL_INTERNAL`, `PORT` (local) | `getBasePredefinedVariables`                                                                                                                                                                                                    | not declared by users                                                                                                                                                       |
| D8  | deploy-type derived vars (`DB_*`, `DATABASE_URL`, `DATABASE_JDBC_URL`, `KUBE_*`, ...)                                                                 | `DEPLOY_TYPES[type].getAdditionalEnvVars` (`deploy/index.ts`, `deploy/cloudRun/index.ts`, `deploy/kubernetes/index.ts`)                                                                                                         | merged into the same flat map as D1/D2                                                                                                                                      |
| D9  | deploy-type derived secret keys                                                                                                                       | `DEPLOY_TYPES[type].additionalSecretKeys`: cloud run `GCLOUD_DEPLOY_credentialsKey` (hidden) and `DB_PASSWORD`; kubernetes `MONGODB_ROOT_PASSWORD`, `MONGODB_REPLICASET_KEY`, `POSTGRESQL_PASSWORD`, `cloudsqlProxyCredentials` | secret keys the user never declares, also merged into the flat map                                                                                                          |
| D10 | runner variables (`runnerVariables`)                                                                                                                  | `build/types.ts`, `deploy/types/base.ts`                                                                                                                                                                                        | CI runner tuning, not app env; out of scope                                                                                                                                 |
| D11 | CI-provided credentials and variables (`KUBE_*` tokens, registry credentials, `CI_*`)                                                                 | `bash/ciVariables.ts`, `deploy/kubernetes/deployJob.ts`, backend code                                                                                                                                                           | distinct from the component map; GitLab project variables are implicitly available to jobs                                                                                  |
| D12 | `npmPackage` derived `NPM_TOKEN`                                                                                                                      | `deploy/npmPackage/index.ts` (`NPM_TOKEN_SECRET_KEY`)                                                                                                                                                                           | declared only outside `local`; enters the shared component map despite being a publish credential                                                                           |
| D13 | Cloud Run runtime identity and per-service/job/worker-pool overrides                                                                                  | `deploy/cloudRun/runtimeServiceAccount.ts`, `createJobs/common.ts` (`getCommonDeployArgs`)                                                                                                                                      | service-account email passed as a deploy argument, not a new app secret or JSON key                                                                                         |
| D14 | `localAccess` keys and path vars                                                                                                                      | `localAccess/index.ts`, `apps/cli/src/localAccess/keyFiles.ts`                                                                                                                                                                  | keys stored under `local`, not mirrored to CI; catenv writes private key files and exports `CATLADDER_LOCAL_ACCESS_GCP_<ENV>_KEY_FILE` plus an optional `credentialsEnvVar` |
| D15 | project `images.*.buildArgs`, runner images and registry authentication                                                                               | `customImages/jobImagesPlan.ts`, `runner-images/`                                                                                                                                                                               | separate image-setup jobs, not component vars; declared Docker build arguments can be persisted in images and must not be treated as a secret channel                       |

The merge result is one flat map per component and env
(`getEnvironmentVariables.ts`): `{...predefined, ...secrets, ...public}`, then
references resolved across the merged map. Only `jobOnlyVars` (D5, D6) are kept
separate.

### 2.2 Where they are consumed

| Consumer                                             | Gets                                                                                                                                                                                                               | Code                                                                                                                                                             |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cloud Run service / job / worker-pool runtime        | all `envVars` except `GCLOUD_DEPLOY_credentialsKey` (hardcoded `omit`), through one shared env-vars YAML file                                                                                                      | `deploy/cloudRun/createJobs/getCloudRunDeployScripts.ts`                                                                                                         |
| Kubernetes runtime                                   | all `envVars`; values containing `$CL_` go to a k8s Secret, the rest to a ConfigMap-style public set                                                                                                               | `deploy/kubernetes/kubeEnv.ts`                                                                                                                                   |
| Standalone application build (`🔨 build`)            | all `envVars` + `jobOnlyVars.build`                                                                                                                                                                                | `build/base/createAppBuildJob.ts`                                                                                                                                |
| Docker / Rails buildpack job                         | Docker vars + explicit definition vars; Rails CNB adds `jobOnlyVars.build`, with `cnbBuilder.buildVars` forwarded to pack; Cloud Run registry auth reads the raw deploy key                                        | `build/docker.ts`, `build/rails/build.ts`                                                                                                                        |
| Workspace application build                          | no component vars spread into the job; writes each participating component's `.env`, whose raw secret references the backend must supply                                                                           | `build/base/createAppBuildJob.ts`                                                                                                                                |
| `.env` written inside the build job                  | all `envVars` except `BUILD_INFO_*`, unless `dotEnv: "local"`/`false`                                                                                                                                              | `build/base/writeDotEnv.ts`; excluded from artifacts by `createBuildJobArtifact.ts`                                                                              |
| lint / test / audit jobs                             | **only** `jobOnlyVars.build` (+ `APP_PATH`)                                                                                                                                                                        | `build/node/testJob.ts`, `build/custom/testJob.ts`, `build/rails/testJob.ts`                                                                                     |
| post-build test jobs                                 | `jobOnlyVars.build` (+ `test.vars`)                                                                                                                                                                                | `postBuildTest/createPostBuildTestJobs.ts`                                                                                                                       |
| deploy / stop / rollback jobs                        | deploy: all `envVars` + docker vars + `jobOnlyVars.deploy`; stop/rollback base: `jobOnlyVars.deploy` + explicit definition vars                                                                                    | `deploy/base/deploy.ts`, `stop.ts`, `rollback.ts`                                                                                                                |
| verify jobs                                          | all `envVars`                                                                                                                                                                                                      | `verify/createVerifyJobs.ts`                                                                                                                                     |
| custom jobs                                          | all `envVars` + job variables                                                                                                                                                                                      | `pipeline/createJobsForComponent.ts` (`injectDefaultVarsInCustomJobs`)                                                                                           |
| agent jobs                                           | their own variables                                                                                                                                                                                                | `pipeline/agent/shared.ts`                                                                                                                                       |
| `catenv` / local `.env` / `env.d.ts`                 | `envVars` of the `local` env, secrets resolved from the vault; hidden keys filtered; `jobOnlyVars` available to `getJobOnlyEnvVarsResolved`                                                                        | `apps/cli/src/config/getProjectConfig.ts`, `apps/cli/src/apps/catenv/*`                                                                                          |
| GitHub backend                                       | every component job gets raw `CL_*` entries for the union of component secrets and both job-only key sets (`getSecretsEnv`); script scanning adds referenced keys, including cross-component keys                  | `backends/github/createGithubJobs.ts` (`collectSecretKinds`, `getSecretsEnv`, `getReferencedSecretsEnv`, `makeGithubJob`)                                        |
| Secrets CLI / GitHub sync                            | union of component and both job-only secret key sets; GitHub sync targets the environments referenced by generated workflows, preserving `kind` as masked secrets or plain variables                               | `apps/cli/src/vault/VaultManager.ts`, `apps/cli/src/secrets/writeSecrets.ts`, `apps/cli/src/secrets/github.ts`, `apps/cli/src/commands/project/secrets/scope.ts` |
| review apps                                          | same as their env type (`review`); `inherit` can reuse another env's secret values                                                                                                                                 | `context/getEnvInherit.ts` (`getSecretsEnv`)                                                                                                                     |
| `npmPackage`, `pages`, `dockerTag`, `custom` deploys | generic deploy map + `jobOnlyVars.deploy`; npm publishes artifacts, Pages publishes static output, dockerTag promotes images, custom scripts decide what to deliver; none has a built-in app runtime-env injection | `deploy/{npmPackage,pages,dockerTag,custom}/`, `deploy/base/deploy.ts`                                                                                           |
| Image setup / runner hosting                         | image setup has no component env map; registry credentials and explicit image `buildArgs` are separate. Runners executing component jobs can read those jobs' actual environments                                  | `customImages/jobImagesPlan.ts`, `backends/github/ensureImageJobs.ts`, `backends/github/runners.ts`                                                              |

### 2.3 Matrix: who can see a var today

This matrix describes **named application variables injected by catladder**,
not all credentials a process can read. `●` = injected, `○` = not injected,
`◐` = available through `getJobOnlyEnvVarsResolved`. Runtime means the Cloud
Run/Kubernetes env export; local means that env's own declarations and values,
not a copy of production. The build column means a standalone app build.

| Var kind                                                  |   runtime   | build job |     .env in build      | lint/test | deploy | stop/rollback | verify | custom jobs |              local              |
| --------------------------------------------------------- | :---------: | :-------: | :--------------------: | :-------: | :----: | :-----------: | :----: | :---------: | :-----------------------------: |
| `vars.public`                                             |      ●      |     ●     |           ●            |     ○     |   ●    |       ○       |   ●    |      ●      |                ●                |
| `vars.secret`                                             |      ●      |     ●     |           ●            |     ○     |   ●    |       ○       |   ●    |      ●      |                ●                |
| `build.jobVars`                                           |      ○      |     ●     |           ○            |     ●     |   ○    |       ○       |   ○    |      ○      | ◐ (`getJobOnlyEnvVarsResolved`) |
| `deploy.jobVars`                                          |      ○      |     ○     |           ○            |     ○     |   ●    |       ●       |   ○    |      ○      |                ◐                |
| predefined (D7)                                           |      ●      |     ●     | ● (not `BUILD_INFO_*`) |     ○     |   ●    |       ○       |   ●    |      ●      |           ● (partly)            |
| `GCLOUD_DEPLOY_credentialsKey`                            | ○ (omitted) |     ●     |           ●            |     ○     |   ●    |       ○       |   ●    |      ●      |                ○                |
| `DB_PASSWORD` (cloud sql)                                 |      ●      |     ●     |           ●            |     ○     |   ●    |       ○       |   ●    |      ●      |                ●                |
| `MONGODB_ROOT_PASSWORD`, `cloudsqlProxyCredentials` (k8s) |      ●      |     ●     |           ●            |     ○     |   ●    |       ○       |   ●    |      ●      |                ●                |
| `NPM_TOKEN` (npmPackage)                                  |     n/a     |     ●     |           ●            |     ○     |   ●    |       ○       |   ●    |      ●      |     ○ (not derived locally)     |
| `localAccess` key-file paths                              |      ○      |     ○     |           ○            |     ○     |   ○    |       ○       |   ○    |      ○      |                ●                |

Important qualifications:

- GitLab project variables remain readable as raw `CL_*` names even where the
  named variable column is `○`. GitHub currently also injects **all three
  secret-key sets into every component job**, so a build-only or deploy-only
  secret can be read under its raw name in the other jobs. Script scanning
  additionally supplies cross-component and workspace references.
- Cloud Run stop and Docker registry-login scripts explicitly read the raw
  deploy credential; IAM-protected verify jobs need it too. A `○` for the
  named alias in stop/rollback does not mean that credential is absent.
- Cloud Run local envs derive `GOOGLE_CLOUD_PROJECT` through `getLocalEnvVars`,
  but do not derive the deployed DB connection strings; `DB_PASSWORD` can
  still be declared from `additionalSecretKeys`. Local DB URLs need local
  configuration. `writeEnvDTs.ts` excludes hidden keys from the generated types.
- Runtime service-account configuration chooses an identity for the deployed
  process. It does not add its key to this matrix. IAM access remains a
  separate permission boundary.

Observations:

1. The default is "everywhere", with test/lint as an accidental exception
   (they never received component `envVars`).
2. The base stop/rollback classes only add `jobOnlyVars.deploy` and explicit
   definition vars. A script cannot assume it has the normal component alias;
   raw credentials and type-specific additions are separate.
3. Deploy-time credentials leak into the runtime on Kubernetes and into the
   build job (and `.env`) on both Cloud Run and Kubernetes.

### 2.4 Existing workarounds and inconsistencies

- `omit(envVars, GCLOUD_DEPLOY_CREDENTIALS_KEY)` in
  `getCloudRunDeployScripts.ts`: a hardcoded one-off scope exclusion, there is
  no equivalent for Kubernetes secrets such as `cloudsqlProxyCredentials`.
- `hidden: true` in `SecretVarConfig` / `GCLOUD_DEPLOY_credentialsKey`: hides
  the key from `config-secrets` and from local resolution. It is a UI flag, it
  does not change who receives the value.
- `build.jobVars` / `deploy.jobVars` (examples `native-app.ts`,
  `custom-deploy.ts`): job-only vars, but (a) they have no cross-component
  references (`transformJobOnlyVars.ts` "currently does not resolve
  references"), (b) they cannot hold derived vars, (c) a name collision with a
  component var is resolved by spread order, silently, (d) they exist twice
  with duplicated docs, (e) lint/test jobs get build `jobVars` but not normal
  vars, which is surprising.
- `dotEnv: true | "local" | false` is a coarse local/build scope switch for the
  `.env` file only.
- `_ALL_ENV_VAR_KEYS` (`getEnvironmentVariables.ts`, `addIndexVar`) lists every
  key, including ones a consumer should not see.
- `env.d.ts` generation (`apps/cli/src/apps/catenv/writeEnvDTs.ts`) types
  the local env's non-hidden vars; it has no scope-specific application types.
- `kubeEnv.ts` decides secret vs. public purely by `value.includes("$CL_")`,
  a heuristic instead of using the declared kind.
- `kind: "variable"` (non-sensitive vault value) and `kind: "secret"` already
  exist: the data model has a precedent for per-var attributes that change how
  a value is handled. Scopes can follow the same shape.
- GitLab exposes project variables implicitly (D11); GitHub explicitly injects
  the full component secret union today. Narrowing named app vars alone would
  therefore leave raw credentials accessible on both backends (section 6).

## 3. Goals and non-goals

Goals

- A var or secret can declare where it is needed; everything else does not get
  it.
- Today's behavior stays the default. Explicit scopes change visibility
  deliberately, with narrowing and any added consumers documented.
- One model replaces `jobVars` (which becomes sugar and is deprecated).
- Derived/built-in vars and deploy-type secrets declare their scopes too.
- References stay usable and remain safe: a var can never be exposed to a
  scope its dependency does not live in without the user knowing.

Non-goals

- Moving secrets to Secret Manager (the related spike linked above).
- Changing the vault layout (`CL_<env>_<component>_<KEY>` stays).
- Per-job allowlists in this iteration (see open question Q4).

## 4. Proposed target model

### 4.1 Scopes

A **scope** is a consumer class. Initial set:

| Scope     | Consumers                                                                                                    |
| --------- | ------------------------------------------------------------------------------------------------------------ |
| `runtime` | the deployed service / job / worker pool (Cloud Run env, Kubernetes env)                                     |
| `build`   | build job, `.env` written during the build, lint/test/audit, post-build tests                                |
| `deploy`  | deploy, stop, rollback jobs (and deploy-type helper jobs such as migrations that run in the deploy stage)    |
| `jobs`    | component verify jobs and custom jobs (`customJobs`); project agent jobs keep their own explicit credentials |
| `local`   | `catenv`, local `.env`, `env.d.ts`                                                                           |

`jobs:<name>` (individual job names) is deliberately left for later (Q4);
`jobs` as a group covers the common case.

Convenience aliases for common cases: `"all"` (default) and `"ci"` (=
`build`, `deploy`, `jobs`).

### 4.2 Declaring scopes

A var or secret gets an optional `scopes` array. Default `"all"`, which equals
today's behavior.

Public vars: a value is either a literal (all scopes) or `{ value, scopes }`.
Secrets: the existing object form (`SecretVarConfig`) gains `scopes`.

```ts
vars: {
  public: {
    LOG_LEVEL: "info",                                    // all scopes
    NEXT_PUBLIC_API: { value: "${api:ROOT_URL}", scopes: ["build", "runtime"] },
  },
  secret: {
    SESSION_SECRET: { kind: "secret", scopes: ["runtime", "local"] },
    NPM_TOKEN:      { kind: "secret", scopes: ["build"] },
    SENTRY_AUTH_TOKEN: { kind: "secret", scopes: ["build", "deploy"] },
    PROJECT_ID:     "variable",                           // string shorthand: all scopes
  },
}
```

Rules:

1. Omitted `scopes` on a new user declaration = `"all"`. An override of an
   existing declaration keeps its scope set (section 4.3), including a
   derived declaration. Legacy mode preserves existing consumer behavior.
2. The first iteration recommends one effective value and scope set per key
   in each component/env. A JavaScript record cannot express duplicate keys
   reliably. Env overrides replace attributes of that declaration; they are
   not a second scope-specific value. Use distinct keys for different values.
3. The vault stays keyed by env/component/key, not scope. No new names or
   duplicate-declaration syntax are introduced. Multiple values for one name
   remain an alternative for maw to consider (Q3).
4. The deprecated `string[]` form stays `all`.

### 4.3 Composition with env overrides and `inherit`

- `env.<name>.vars` overrides merge per key, including the `scopes` attribute.
  Overriding the value of a var keeps its scopes unless the override sets them.
  This also fixes the existing sharp edge where arrays replace entirely: the
  record form merges by key, as it does today.
- `inherit.config` carries scopes along with the vars (they are part of the
  per-component override).
- `inherit.secrets` is orthogonal: it chooses _which env's values_ are used;
  scopes decide _where_ they go.
- `local` is a scope, not an env. The `local` env still defines which values
  `catenv` resolves; a var without the `local` scope is not resolved for it.
  This removes the vault round-trip for secrets that local development never
  needs (they will not show up in `catenv` or require a developer to hold them).

When changing between literal and object forms in an override, normalize the
base and override first so inherited `value`/`scopes` attributes are retained
deliberately. A scope array replaces the previous array, rather than unioning
it; widening must be explicit. This is proposed scope composition, not an
assertion that the current generic config merge already handles the new forms.

### 4.4 References

A reference `${X}` or `${component:X}` is resolved _per scope_. The set of vars
visible in scope S is `visible(S)`. When resolving a var `V` for scope S, every
reference in `V` must be in `visible(S)`.

Generation-time validation, in this order:

1. Compute `scopes(V)` for each var.
2. For each reference `V -> X`, require `scopes(V) ⊆ scopes(X)`; otherwise the
   error names both vars and the offending scope, e.g.
   `API_URL (runtime) references NPM_TOKEN which is only available in build`.
3. Cross-component references follow the same rule, using the target
   component's declared scopes. This is a gain over `jobVars`, which cannot
   reference other components at all.

Rule 2 is intentionally strict. The alternative (resolving to empty) would
hide misconfiguration; the strict form turns "silently empty in prod" into a
build failure.

### 4.5 Predefined and derived vars

Every non-user var gets a default scope set, declared next to its definition
instead of being implicit:

| Var                                                                              | Default scopes                                                    | Why                                                                                                                                                                             |
| -------------------------------------------------------------------------------- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ENV_SHORT`, `ENV_TYPE`, `APP_DIR`                                               | all                                                               | harmless identifiers                                                                                                                                                            |
| `HOSTNAME`, `ROOT_URL`, `*_INTERNAL`, `PORT`                                     | all                                                               | needed at runtime and for build-time inlining                                                                                                                                   |
| `BUILD_INFO_*`                                                                   | build, deploy, jobs, runtime                                      | not written into `.env` today either                                                                                                                                            |
| `DB_NAME`, `DB_USER`, `DB_HOST`, `DATABASE_URL`, `DATABASE_JDBC_URL` (cloud run) | runtime, deploy, local                                            | build/test do not need a database; deploy creates the DB                                                                                                                        |
| `DB_PASSWORD`                                                                    | runtime, deploy, local                                            | same                                                                                                                                                                            |
| `GCLOUD_DEPLOY_credentialsKey`                                                   | build (registry auth), deploy (including stop), jobs (IAM verify) | absent from app runtime/local; required by existing infrastructure scripts                                                                                                      |
| `NPM_TOKEN` (npmPackage)                                                         | deploy                                                            | publish credential; no application runtime                                                                                                                                      |
| `GOOGLE_CLOUD_PROJECT`                                                           | all                                                               | includes local through `getLocalEnvVars`; not a credential                                                                                                                      |
| `DEPLOY_CLOUD_RUN_*`, `CLOUD_RUN_JOB_TRIGGER_URL_*`                              | deploy, runtime, jobs, local where defined                        | proposed metadata defaults; do not invent currently absent local values                                                                                                         |
| `MONGODB_ROOT_PASSWORD`, `MONGODB_REPLICASET_KEY`                                | deploy, runtime                                                   | helm install/upgrade and the app connection                                                                                                                                     |
| `POSTGRESQL_PASSWORD`                                                            | deploy, runtime                                                   | same                                                                                                                                                                            |
| `cloudsqlProxyCredentials`                                                       | deploy plus proxy runtime delivery                                | Helm receives the key through `createKubernetesCloudsqlBaseValues`; the proxy needs it after deploy; exclude it from the app container env, not from the proxy's mounted secret |
| `KUBE_NAMESPACE`, `KUBE_APP_NAME`, ...                                           | deploy, runtime                                                   | as today, scoped explicitly                                                                                                                                                     |
| `_ALL_ENV_VAR_KEYS`                                                              | computed per scope                                                | lists only keys visible in that scope                                                                                                                                           |

`additionalSecretKeys` returns `{ key, hidden?, scopes? }`, and
`getAdditionalEnvVars` returns a record whose entries can carry scopes the
same way (a small helper `scoped(value, scopes)`). Also account for
`getLocalEnvVars`, local-access key-file paths and infrastructure script
dependencies. The listed defaults are a **strict-mode proposal**, not a change
to untouched configurations. Keep legacy derived visibility in the first
release (section 7). Before narrowing, verify each deploy script and mounted
secret separately; the coarse `runtime` scope alone cannot distinguish an app
container from its proxy sidecar. Buildpacks or migrations that need DB access
must explicitly opt into the corresponding scopes.

### 4.6 What the pipeline does with scopes

One function replaces the scattered `...context.environment.envVars` /
`jobOnlyVars.*` spreads:

```ts
varsFor(context, "build"); // => UnspecifiedEnvVars (strict-mode example)
varsFor(context, "runtime");
varsFor(context, "deploy");
varsFor(context, "jobs");
varsFor(context, "local");
```

`getEnvironmentVariables` returns the full map plus per-var scopes;
`varsFor` filters using both scopes and a consumer identity so the legacy
consumer sets can be preserved. All consumers in section 2.2 switch to it:
`createAppBuildJob`, the test jobs, `deploy.ts` / `stop.ts` / `rollback.ts`,
`getCloudRunDeployScripts` (replaces `omit`), `createKubeEnv`,
`createVerifyJobs`, `injectDefaultVarsInCustomJobs`, `writeDotEnv`, the CLI.
Backends (`createGithubJobs`) must replace the broad `getSecretsEnv` union
with per-job dependencies, including raw script references and infrastructure
authentication, rather than filtering only named aliases. Validate raw `CL_*`
references too: a manual reference must not silently bypass a declared scope.
Workspace jobs take the union needed by participating components' build `.env`
files, without spilling one component's vars into another's file. Image setup
jobs stay separate; scopes cannot scrub secrets explicitly placed in Docker
build arguments or published artifacts.

### 4.7 The CLI

- `config-secrets`, `secrets-list` etc. show the scopes next to each key.
- `secrets-push` rejects keys that are not declared (unchanged); scopes do not
  affect what can be pushed.
- `catenv` resolves only `local`-scoped vars; `catladder` warns when a key it
  was asked for is out of scope.
- `env.d.ts` types per scope (a var out of scope for `local` is not typed).

## 5. Before/after examples

### 5.1 `cloud-run-with-sql-reuse-db.ts` (derived DB vars)

Before: `api` and `worker` both run on Cloud Run with `cloudSql`. The derived
`DB_PASSWORD`, `DATABASE_URL`, `DATABASE_JDBC_URL` are in the application build,
verify, custom jobs and build `.env` of both components. Lint has no named DB
aliases, but raw backend credentials can still be visible (section 2.3).

Before (excerpt from `worker.vars` in the current example):

```ts
vars: {
  public: {
    DB_PASSWORD: "${api:DB_PASSWORD}",
  },
}
```

After opting into strict derived defaults (section 7), the DB vars use the
runtime/deploy/local proposal where the env defines them. The worker override
keeps that inherited scope set; it can spell it out as:

```ts
vars: {
  public: {
    DB_PASSWORD: { value: "${api:DB_PASSWORD}", scopes: ["runtime", "deploy", "local"] },
  },
}
```

The reference check passes in deployed envs because `api:DB_PASSWORD` is
visible in all of the worker's scopes. A build-only override would fail in
strict mode. Local envs still need their own connection configuration; scopes
do not create local derived URLs. Legacy mode preserves today's DB visibility.

### 5.2 `native-app.ts` (jobVars)

Before:

```ts
vars: {
  public: { GRAPHQL_URL: "${api:ROOT_URL}/graphql" },
  secret: ["APP_STORE_CONNECT_API_KEY_CONTENT", "APP_STORE_CONNECT_ISSUER_ID", "APP_STORE_CONNECT_API_KEY_ID"],
},
build:  { jobVars: { public: { LC_A: "L=en_US.UTF-8", LANG: "en_US.UTF-8" } }, ... },
deploy: { type: "custom", requiresDocker: false, jobVars: { public: { LC_A: "L=en_US.UTF-8", LANG: "en_US.UTF-8" } }, ... },
```

After:

```ts
vars: {
  public: {
    GRAPHQL_URL: "${api:ROOT_URL}/graphql",
    LC_A: { value: "L=en_US.UTF-8", scopes: ["build", "deploy"] },
    LANG: { value: "en_US.UTF-8", scopes: ["build", "deploy"] },
  },
  secret: {
    // the app store keys are only needed by the fastlane deploy job; this app
    // is a native client with no runtime
    APP_STORE_CONNECT_API_KEY_CONTENT: { scopes: ["deploy", "local"] },
    APP_STORE_CONNECT_ISSUER_ID:       { scopes: ["deploy", "local"] },
    APP_STORE_CONNECT_API_KEY_ID:      { scopes: ["deploy", "local"] },
  },
},
build: { /* no jobVars */ },
deploy: { type: "custom", /* no jobVars */ },
```

Gain: the App Store Connect keys are no longer in the `bundle exec fastlane
build` job nor in the `.env` of the iOS build, and the duplicated `LC_A` /
`LANG` are one declaration.

### 5.3 `custom-deploy.ts` (deploy-only secret)

Before:

```ts
deploy: { type: "custom", requiresDocker: true, jobVars: { secret: ["DEPLOY_API_KEY"] }, ... }
```

After:

```ts
vars: {
  secret: { DEPLOY_API_KEY: { scopes: ["deploy"] } },
},
deploy: { type: "custom", requiresDocker: true, ... }
```

The same deploy script can read the named token, and the declaration now works
the same as every other var: it can be
overridden per env (`env.review.vars`), can be referenced from other deploy-
scoped vars. It already appears in the secrets CLI today; the new listing adds
scope information. Strict backend filtering additionally removes its raw name
from unrelated component jobs.

### 5.4 A web app with a build-time token and a runtime secret (new)

```ts
vars: {
  public: { NEXT_PUBLIC_API_URL: { value: "${api:ROOT_URL}", scopes: ["build", "runtime"] } },
  secret: {
    NPM_TOKEN:      { scopes: ["build"] },                  // private registry
    SESSION_SECRET: { scopes: ["runtime", "local"] },
    SENTRY_AUTH_TOKEN: { scopes: ["build", "deploy"] },     // upload source maps
  },
},
```

The running service no longer holds `NPM_TOKEN` or `SENTRY_AUTH_TOKEN`; the
build and test jobs no longer hold `SESSION_SECRET`.

## 6. Enforcement boundaries

Scopes are a catladder-level guarantee. They govern what catladder injects.
They cannot reduce what the CI platform itself exposes. These are proposed
guarantees after the backend changes, not claims about current isolation:

- gitlab: project variables are implicitly available in every job. A
  `CL_..._NPM_TOKEN` stored as a gitlab variable is visible to the deploy job
  environment even if catladder does not reference it. Scoping on gitlab is
  therefore "what is written into scripts, `.env`, the service and the
  generated job `variables:`" until the vault is decoupled from gitlab
  variables (`secrets.vault: bitwarden` already allows that; CI then receives
  mirrored copies, see `SecretsVaultConfig`). Open question Q5: do we use
  gitlab's `environment_scope` / protected variables later?
- GitHub: the platform supports explicit per-job secret references, but
  catladder currently injects the full component union. The implementation must
  remove that union in strict mode and derive each job's references from its
  filtered dependencies, then sync those generated targets. Environment secrets
  (including inherited `secretsEnv` names), `kind: "variable"` values and
  cross-component references must follow the same rules. Legacy mode keeps
  current injection until the project opts in.
- Cloud Run / Kubernetes: scoping what is pushed to the service is exact.

Cloud Run runtime IAM and local-access IAM remain separate from var scoping:
a runtime service account can still fetch a secret it has permission to read,
and a local-access key can read data its role permits. Scope filtering neither
revokes those roles nor makes logs secret-free. Runner providers can inspect
all secrets available in jobs they execute. Generated images, static bundles,
caches and artifacts may retain values deliberately embedded by build scripts;
scopes do not remove those copies.

The docs must say this plainly, otherwise "scoped" reads as stronger than it is
on gitlab.

## 7. Backwards compatibility and migration

- **Legacy is the default in a minor release.** Unannotated configs retain
  today's consumer sets, derived values, collisions and backend injection;
  existing example snapshots stay unchanged. `all` preserves the legacy set
  for that declaration, including the current lint/test and stop/rollback
  exclusions, until strict mode is selected. It must not mean adding every
  existing var to every job immediately.
- **Explicit scopes are an opt-in change.** A scoped declaration uses its
  declared consumer set, including lint/test under `build` and stop/rollback
  under `deploy`. Raw backend injection must honor that choice too. Preserve
  legacy sets for unannotated keys, and validate references against the actual
  consumer sets so an annotated key cannot acquire an unscoped dependency that
  is unavailable in that consumer.
- **Proposed project switch: `scopes: { mode: "legacy" | "strict" }`.** This
  is illustrative syntax pending concept approval. Strict mode makes `all`
  include all five consumer classes, enables the derived defaults in 4.5,
  and replaces broad GitHub injection with per-job dependencies. It therefore
  both narrows and widens visibility: list those changes before opt-in. Do not
  narrow Cloud Run credentials to deploy-only: Docker registry login, stop and
  IAM-protected verify already depend on them. Keep all infrastructure
  dependencies until tested replacements exist.
- `build.jobVars` / `deploy.jobVars`: kept, marked `@deprecated`, lowered to
  the same internal form (`scopes: ["build"]` / `["deploy"]`) so there is one
  code path. A `catladder project doctor` check suggests the rewrite.
  Keep each legacy entry's consumer set and unresolved-reference semantics
  until migrated explicitly. Scoped vars can resolve cross-component
  references; merely lowering deprecated entries must not start expanding
  strings that were literal before. A collision with a component key stays
  "jobVars wins" in its legacy consumers. A rewrite to one new declaration
  requires the user to choose that value/scope set explicitly.
- `string[]` secrets stay valid (`all`).
- **Major version?** Not required for the opt-in model with legacy defaults.
  Changing the default to strict and removing `jobVars` are
  major-version changes. The `skills/` (`catladder-config`, `catladder-secrets`,
  `catladder-deploys`) and `apps/docs/docs/2_environment_variables.md` must be
  updated in the implementation change (project rule), including
  "Where to use env-vars", which currently states everything is available
  everywhere.
- A project-wide default scope set is not proposed in the first iteration; see
  Q2.

## 8. Alternatives considered

### A. Per-var `scopes` attribute (recommended)

As described in section 4.

- (+) Composes with env overrides, `inherit`, references, `kind` / `hidden`.
- (+) One declaration site per var; scope visible right where the secret is
  declared.
- (+) Backwards compatible by default; small API addition.
- (+) Replaces `jobVars` and `omit` hacks with the same mechanism.
- (-) Public vars gain an object form (`{ value, scopes }`) alongside literals.
- (-) The same key in two scopes with different values needs a rule (Q3).

### B. Scope-first buckets (generalize `jobVars`)

```ts
vars: {
  runtime: { public: {...}, secret: {...} },
  build:   { public: {...}, secret: {...} },
  deploy:  { ... },
  local:   { ... },
  shared:  { ... },   // today's `public`/`secret`
}
```

- (+) Very readable grouping; closest to what `jobVars` already is.
- (+) Same key with a different value per scope is natural.
- (-) A var needed in two scopes is declared twice, or lives in a `shared`
  bucket plus exceptions. Easy to drift apart.
- (-) Env overrides and `inherit` need merge rules per bucket; the number of
  overrides multiplies.
- (-) Cross-bucket references become the main complexity (section 4.4 applies
  anyway).
- (-) Does not map onto derived vars without inventing buckets for them.

B is worthwhile as sugar later (it lowers to A), but a worse primary
representation.

### C. Allow/deny filters at the consumer

Each consumer states which keys it wants: `deploy: { exposeVars: [...] }`,
`build: { excludeVars: [...] }`.

- (+) Quick to add one consumer at a time.
- (-) The knowledge lives away from the secret. Forgetting a new var means it
  leaks by default (deny lists) or breaks silently (allow lists).
- (-) A per-consumer config on every build and deploy type multiplies
  surface.
- (-) Derived vars still need defaults, which is a model we would reinvent.

### D. Naming convention / prefixes (`BUILD_`, `RUNTIME_`)

- (+) Zero config surface.
- (-) Changes var names the app sees; breaks existing apps and frameworks
  that already expect specific names (`NEXT_PUBLIC_*`, `DATABASE_URL`).
- (-) Not expressive enough (`build` and `deploy` together, `local`).
- Rejected.

### Recommendation

Go with **A** (per-var `scopes`), implemented through a single
`varsFor(context, scope)` seam, with **B** left open as sugar and **C**
rejected. A is the only option that is backwards compatible by default and
makes references, env overrides and derived vars work with one mechanism.

## 9. Open questions for maw

- **Q1.** Derived-var defaults (4.5): approve the strict-mode table as the
  follow-up direction? Recommend keeping legacy behavior by default, including
  deploy credentials, with strict mode only after registry auth, IAM verify,
  stop and proxy-runtime dependencies are covered. No deploy-only credential
  shortcut is safe for the current scripts.
- **Q2.** A project- or component-level default (`defaultScopes`) so a project
  can opt into "secrets are `runtime` only unless stated"? Safer by default,
  but a second source of truth. I would leave it out of the first iteration.
- **Q3.** Same key, different value per scope (`DATABASE_URL` for build vs
  runtime): allow it (needs a vault naming rule such as
  `CL_<env>_<comp>_<KEY>` for the first declaration and a suffixed name for
  others) or keep it as one value per key and require two key names? I lean
  towards one value per key in the first iteration.
- **Q4.** `jobs` as a group, or also `jobs:<job-name>` targets (e.g. only the
  `playwright` post-build test)? Group first, names later?
- **Q5.** gitlab: is it in scope to also tighten gitlab-level exposure
  (`environment_scope`, protected variables, vault decoupling) or do we only
  document that scoping is "what catladder injects" (section 6)?
- **Q6.** Should lint/test jobs get `build`-scoped component vars (today they
  do not receive normal `vars` at all, only `build.jobVars`)? Moving them under
  `build` is the consistent choice but widens what test jobs see compared to
  today for untouched configs. Alternative: a separate `test` scope.
- **Q7.** Stop/rollback jobs today see only `deploy.jobVars`; under the
  model they would see all `deploy`-scoped vars. Is the wider set acceptable
  (it is what the deploy job sees), or do those jobs deserve their own scope?
- **Q8.** The `local` scope: should it also gate what the secrets CLI allows to
  `pull` to a developer machine (a way to keep production-only secrets away
  from laptops), or stay a pure resolution filter?

## 10. Implementation plan (slices, follow-up in this PR)

1. **Model + seam (no behavior change).** Add `scopes` to `SecretVarConfig`,
   the public var object form, and the per-var scope data in
   `getEnvironmentVariables`. Introduce `varsFor(context, scope)` returning
   today's sets for the default `all`. Snapshot tests unchanged.
2. **Switch consumers to `varsFor`.** Application/workspace/Docker builds,
   test, deploy/stop/rollback, verify, custom jobs, `writeDotEnv`, Cloud Run env
   file, `createKubeEnv`. Preserve legacy sets and runtime exclusion of the
   Cloud Run deploy key. Test explicit scopes separately, including
   registry-login, IAM verify and proxy-secret delivery dependencies.
3. **Validation.** Reference scope check (4.4), declaration/collision checks,
   clear error messages, tests for each failure.
4. **Backends and CLI.** Replace GitHub's broad component union with per-job
   dependencies for scoped keys/strict mode, retain legacy behavior otherwise;
   sync generated targets with inherited/cross-component references and kinds.
   `catenv` / `.env` / `env.d.ts` honor `local`, secrets CLI prints scopes,
   `_ALL_ENV_VAR_KEYS` per scope. Include `getLocalEnvVars` and keep local-access
   key material local-only. Image setup and runtime identities stay distinct.
5. **`jobVars` lowering and deprecation.** Same internal path, doctor hint,
   `@deprecated` docs, migrate `native-app.ts` and `custom-deploy.ts` to the
   new form (with test snapshots showing the narrowing).
6. **Strict-mode defaults and migration.** Narrow per Q1 behind opt-in, one PR
   section per deploy type, including npmPackage and Pages. Review snapshot
   diffs for narrowed and widened access; test credentials needed by Docker,
   stop, IAM verify and sidecars. A later major can change defaults.
7. **Docs and skills.** `apps/docs/docs/2_environment_variables.md`,
   `skills/catladder-config`, `catladder-secrets`, `catladder-deploys`
   (project rule: user-facing behavior and skills change in the same
   change), regenerate `skills/catladder-cli/references/commands.md`, and run
   `pnpm build && pnpm catenv` so the committed `.catladder-generated`
   bundle matches.

Rough size: slices 1-3 are the core and mostly mechanical (the consumers are
all in section 2.2); 4 and 6 carry the review risk; 7 is required for merge.
