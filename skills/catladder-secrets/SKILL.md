---
name: catladder-secrets
description: Managing environment variables and secrets in a catladder project. Use when adding or changing env vars in catladder.ts (vars.public / vars.secret), when a secret value must be set, rotated or checked, when secrets need syncing to GitHub, or when local .env / direnv environment questions come up. Triggers on "env var", "secret", "vars", "catenv", ".env", "config-secrets", "secrets-set", "secrets-list", "rotate a secret", "set a secret".
---

# Env vars and secrets with catladder

Environment variables are declared per component in `catladder.ts`;
secret _values_ are never checked into the repo.

## Declaring variables

```ts
components: {
  app: {
    vars: {
      // names of secret vars — values are stored in the secrets vault, not in git
      secret: ["API_KEY"],
      public: {
        MY_VAR: "some value",
        // reference other vars, including from other components:
        GRAPHQL_ENDPOINT: "${api:ROOT_URL}/graphql",
      },
    },
  },
}
```

Predefined per component/env: `ROOT_URL`, `HOSTNAME`, `PORT` (plus
deploy-type specific ones — e.g. `google-cloudrun` injects
`GOOGLE_CLOUD_PROJECT` into every env, including `local`). A
`vars.public` entry with the same name overrides any predefined var.
All vars are available at build time and at
runtime. After changing declarations, regenerate with `yarn catenv` and
commit.

## Setting secret values

Secret values are managed through the catladder CLI — never by editing
files in the repo. All secrets commands accept a **scope**:
`dev:web` (one env of one component), `dev:` (one env, all
components), `:web` (all envs of one component), or nothing (everything).

An env that shares another env's secrets (top-level
`environments.<name>.inherit`, e.g. a `next` branch env inheriting from
dev) has **no secret store of its own** — its jobs reference the source
env's variables directly, so it never appears in secrets scopes: manage
(and rotate) the values via the source env, which affects both.

Check what is declared and what is still unset (never prints values
unless `--reveal` is passed):

```sh
yarn catladder project secrets-list
yarn catladder project secrets-list --check   # non-zero exit when something is unset
```

Set a single secret (the usual case — also for rotating one value
across all envs via the `:component` scope):

```sh
echo -n "the-value" | yarn catladder project secrets-set dev:web API_KEY
yarn catladder project secrets-set :web API_KEY --value-file /path/to/value
```

Prefer stdin or `--value-file` over `--value` so values stay out of
shell history. **Never pass a real secret value you found in the
conversation without the user having provided it for this purpose.**

Bulk-edit several secrets as a YAML document
(`component → env → key: value`):

```sh
yarn catladder project secrets-pull dev: --out /tmp/secrets.yml   # unset ones appear as "🚨 FILL ME"
# edit the file, then:
yarn catladder project secrets-push dev: --file /tmp/secrets.yml  # partial docs are fine
```

`secrets-push` skips placeholder/empty values, rejects undeclared
keys, and may be partial — only the provided keys are written. Both
support `--key KEY1,KEY2` to narrow further. Delete the temp file
afterwards; never commit it.

Humans may instead use the interactive editor flow
(`project config-secrets`, opens `$EDITOR`); as an agent, use the
commands above. `config-secrets` always loads the current values from
the vault (bypassing the local cache) and writes back only the values
that were changed in the editor.

All of these write to the secrets vault (the source of truth) and
automatically mirror to the enabled CI backends — which vault is
configured makes no difference to the commands.

Vault types (`secrets.vault`): `"gitlab"` (default), `{ type: "bitwarden",
collection }`, `{ type: "google-secret-manager", project?, prefix?, regions? }`.
The latter keeps one Secret Manager secret per value
(`<prefix>-<customer>-<app>-<env>-<component>-<KEY>`, labeled
`catladder-env/component/app`) and shells out to `gcloud` (run
`gcloud auth login`). `project` defaults to the single Cloud Run
`projectId`, otherwise it is required. `regions` (e.g.
`["europe-west6"]`, same `Gcloudregion` values as the Cloud Run deploy
`region`) stores new secrets only in those regions (user-managed
replication). It defaults to the regions of the Cloud Run deploys; with
none, secrets use automatic (global) replication, which an org policy on
`constraints/gcp.resourceLocations` refuses (FAILED_PRECONDITION). It
only applies to newly created secrets. Reading needs
`roles/secretmanager.secretAccessor`, writing `roles/secretmanager.admin`;
scope IAM conditions by secret name prefix, not labels. Every write adds a
version; old versions are kept and never destroyed (`backup: false`
changes nothing). `project setup` enables the API, `project doctor`
checks it; `localAccess` is refused with this vault.

## Runtime-only secrets (`scopes`)

A secret declared in the object form of `vars.secret` can name where it is
consumed with `scopes` (`runtime`, `build`, `deploy`, `jobs`, `local`).
Unset means all scopes, i.e. today's behaviour.

```ts
vars: {
  secret: {
    API_KEY: { kind: "secret" }, // all scopes: mirrored to CI as usual
    SESSION_SECRET: { kind: "secret", scopes: ["runtime", "local"] },
  },
},
```

A secret needs a CI copy when its scopes contain `build`, `deploy` or
`jobs` (or are unset). A secret whose scopes are only `runtime` and/or
`local` is _runtime-only_: it is still written to the vault, but
`secrets-set`/`secrets-push`/`config-secrets` do not mirror it to the CI
backends, and `secrets-sync-github` neither reads nor pushes it. The CLI
logs the skipped names (never values), e.g.
`skipping 1 runtime-only secrets for CI (kept in the vault): ...`.

Caveats:

- **Inert for now.** The deploy job builds the runtime env from CI
  variables, so skipping would deploy an empty value. The skip only applies
  when the component's deploy type delivers runtime secrets outside CI; no
  deploy type does yet (planned with Cloud Run `--set-secrets`, cat-92k.7).
  Until then a runtime-only secret is still mirrored and the CLI logs a
  note saying so.
- With `secrets.vault: gitlab` the gitlab project variables _are_ the
  vault, so runtime-only scoping is not enforced there: the variables stay
  exposed to all jobs.

## Provisioned secrets

A few secrets are not typed in by a human but created by
`yarn catladder project setup`: the gcloud deploy service account key
(`GCLOUD_DEPLOY_credentialsKey`) and the kubernetes deploy credentials
(`KUBE_TOKEN`, `KUBE_CA_PEM`, `KUBE_URL`). They travel the same route as
every other secret — vault first, then the enabled CI backends — but
they are _hidden_: they never show up in `secrets-list`, in the editor
or in a pulled document, and they must never be set by hand.

Re-running `project setup` **rotates** them (a fresh credential is
created and the old one revoked). That is also the answer whenever they
are missing somewhere — after switching `secrets.vault`, for instance:
a `secrets-pull`/`secrets-push` round trip does not carry hidden keys
over, so re-run `project setup` to provision them into the new vault.

## GitHub pipelines

GitHub Actions cannot read the vault at runtime; secrets are mirrored
into GitHub _environment_ secrets (one GitHub environment per catladder
env). Sync them with:

```sh
yarn catladder project secrets-sync-github
```

When a GitHub pipeline is enabled, `secrets-set`, `secrets-push` and
`config-secrets` mirror to GitHub automatically. A separate
`secrets-sync-github` is not needed after these commands.

Run the full sync only in these cases:

- Initial full sync when a GitHub pipeline is first enabled (see
  `catladder-migrate-ci-backend` step 4).
- After a write command warned that the github cli (gh) is not
  authenticated or no github repository was found. Authenticate `gh`
  or fix the repository remote first, then run the sync.
- A deliberate full resync, for example after switching `secrets.vault`.

## Local development

`catenv` generates the local env (`.env` files / exported vars via
direnv) for the `local` environment. If a var is missing locally,
check its declaration in `catladder.ts` and re-run `yarn catenv` before
suspecting anything else.

### Read-only cloud access for local use

For google cloud run components, `localAccess` in `catladder.ts`
(project default at the top level, per env in `environments.<env>`,
`false` to disable) declares read-only access for local use, e.g.
`localAccess: { gcp: { presets: ["logs"] } }`. `catladder project setup`
creates a service account per component/env with exactly those roles and
stores its key in the secret store under the `local` env (never mirrored
to CI); `catladder project doctor` reports drift. `catenv` writes the key
to `.catladder/local-access/gcp-<env>-<component>.json` (0600, gitignored)
and exports its path as `CATLADDER_LOCAL_ACCESS_GCP_<ENV>_KEY_FILE` — not
as `GOOGLE_APPLICATION_CREDENTIALS`, use it with an isolated
`CLOUDSDK_CONFIG`, never `gcloud auth` on the personal config. The
`logs` preset is `roles/logging.viewer` only (project-wide); extra `roles`
must be `roles/{logging,monitoring,errorreporting}.viewer` (never `roles/viewer`/`roles/run.viewer`:
cloud run revisions carry secrets as plain env vars), unless
`allowAnyRole: true` (also needed for custom roles); write/admin roles are always rejected. Needs a
non-CI vault (e.g. bitwarden) — `project setup` refuses with the gitlab
and the google-secret-manager vault. After a key rotation on another machine, run
`catenv --vault-mode refresh`.

To read Cloud Run logs with that key use
`catladder logs <env>:<component> [--job <name>] [--execution <id>] [--since 1h] [--severity ERROR] [--limit 200] [--review-slug pr112] [--json]`
(e.g. the cause of a failed job execution: `catladder logs dev:web --job migrate --execution r8hjv`).
It runs `gcloud logging read` as the local access service account with a
throwaway `CLOUDSDK_CONFIG`; `~/.config/gcloud` and ADC are never read or
written. Entries are oldest first, with a default window of `--since 1h`.
Log output goes to stdout; `--json` prints only a JSON array. It
fails with a pointer to `project setup` / `catenv` when the declaration
or the key file is missing. Review envs need `--review-slug`.

Read-only IAM does not guarantee secret-free output. Application logs may
contain secrets. Whether Cloud Run Admin Activity audit logs expose plain env
values, and whether `monitoring.viewer` masks notification-channel secrets, is
not verified. Do not describe the `logs` preset as verified secret-free access.

The `vertex` preset grants `roles/aiplatform.user` (to call Vertex AI
models, e.g. local evals). It is **not** read-only: it can use and bill
every Vertex AI API of the project and create/change/delete Vertex AI
resources; it is only accepted as a preset, never in `roles`. Add
`credentialsEnvVar: "GOOGLE_APPLICATION_CREDENTIALS"` (in one env only)
to have catenv export the key path under that name as well, so google
client libraries use it without `gcloud auth application-default login`.
The variable lands in the component's `.env` (e.g. `apps/web/.env`), not
in a root `.env`: scripts run from the repo root must load that file
(`node --env-file-if-exists=apps/web/.env …`).

## Related skills

- `catladder-config` — general catladder.ts structure and regeneration
- `catladder-builds` — build-time vars (`jobVars`) and build config
- `catladder-deploys` — runtime deploy config
- `catladder-pipelines` — how the generated pipelines work
- `catladder-github-runners` — third-party GitHub runners see every
  secret of the jobs they run; keep sensitive envs on trusted runners
- `catladder-cli` — non-interactive CLI usage and command reference
- `catladder-migrate-ci-backend` — moving between CI backends (the vault
  is what blocks decommissioning the old one)
