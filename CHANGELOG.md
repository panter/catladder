# Changelog

## 5.24.2 (2026-12-18)

### Patch Changes

- Removed the `catladder project worktime` and `catladder fun starwars` joke commands. `worktime` piped a remote script from a URL shortener into `bash` (`curl … | bash`) and `starwars` opened a raw telnet connection, both of which supply-chain scanners rightly flag in a published package.

## 5.24.1 (2026-12-17)

### Patch Changes

- google-secret-manager vault: new secrets are stored in the regions of your Cloud Run deploys (user-managed replication) instead of globally, or in the regions set with the new optional `secrets.vault.regions` (e.g. `["europe-west6"]`). The vault now works in GCP organizations that restrict resource locations; writes previously failed with `constraints/gcp.resourceLocations violated … in [global]`. Without any Cloud Run deploy, secrets keep automatic (global) replication. gcloud errors now keep gcloud's own message and name the actual cause (expired login, missing permission, disabled Secret Manager API, location policy, gcloud not installed) instead of always suggesting `gcloud auth login`.

## 5.24.0 (2026-12-17)

### Minor Changes

- New `google-secret-manager` secrets vault (`secrets.vault: { type: "google-secret-manager", project }`): secrets are stored in Google Cloud Secret Manager and read/written with each developer's own gcloud login, so projects without GitLab or Bitwarden can manage their secrets themselves. `project setup` enables the Secret Manager API and `project doctor` checks access.

### Patch Changes

- `project config-secrets` and `project secrets-pull` now always load the current values from the vault instead of the local cache, and `config-secrets` writes back only the values you changed. Saving no longer overwrites a value someone else changed meanwhile with a stale one, and untouched secrets are not rewritten (and not re-mirrored to CI).

## 5.23.0 (2026-12-14)

### Minor Changes

- Builds accept a named `tests` map: each entry becomes its own job `🧪 <name>` in the test stage, in parallel to lint/test/audit, with the install, node cache and job image of the built-in test job — on workspace and component builds. Restrict an entry with `environments` and, new, `optInLabel` (in merge/pull requests only run when the MR/PR carries the label; gitlab and github), e.g. for a non-gating coverage report next to the gating test. `optInLabel` also works for `postBuildTests`. Named tests (`tests` and `postBuildTests`) with `allowFailure: true` or `optInLabel` are no longer quality gates: deploys don't wait for them.

## 5.22.0 (2026-12-07)

### Minor Changes

- GitHub Actions: for projects with gated review deploys (opt-in, opt-out, manual or draft policies), closing a pull request that never attempted a review deploy no longer runs the review-stop jobs and the image jobs that only serve them. A guard job in `review-stop.yml` decides from the `catladder:review-deployed` marker label, which the review deploy sets before it creates any resource. It fails open when undeterminable, and pull requests deployed before this change (no marker) are still stopped. Manual `workflow_dispatch` stops are unaffected.
  
  Ungated projects keep their existing stop behavior and receive no marker or guard jobs.

## 5.21.0 (2026-12-07)

### Minor Changes

- Cloud Run: new `deploy.runtimeServiceAccount` sets the identity services, jobs and worker pools run as (`--service-account`) instead of the default compute account. Pass an existing account's email, or `{ roles, bucketRoles }` / `true` to let `catladder project setup` create a least-privilege `cl-r-…` account (with `roles/cloudsql.client` for `cloudSql` and object access on volume buckets). `project setup` now retries IAM bindings while a freshly created service account is not yet visible, and `project doctor` checks the runtime account and warns when a component runs as a default compute account with `roles/editor`.

## 5.20.0 (2026-12-07)

### Minor Changes

- Keep more recent Cloud Run images during post-deploy cleanup to protect images pushed by concurrent pipelines. Add the optional `imagesToKeep` deploy setting to configure image retention.

## 5.19.2 (2026-12-07)

### Patch Changes

- Clarify that `secrets-set`, `secrets-push` and `config-secrets` automatically mirror changes to GitHub. Reserve `secrets-sync-github` for the initial sync, recovery after a mirror warning, or a deliberate full resync.

## 5.19.1 (2026-12-07)

### Patch Changes

- changesets release: the release commit message (the whole changelog of the release) is now passed to git as a file instead of a command-line argument. Releases with a few hundred pending changesets no longer fail on linux runners with `spawn E2BIG` before the commit and tag.

## 5.19.0 (2026-11-26)

### Minor Changes

- github: `pipelines.github.runner.release` sets the runner of the release jobs (create release, release on green) separately from `light`, so the short housekeeping jobs can move to a provider's smallest size (e.g. celesto `micro`) while the jobs holding the release deploy key stay on `ubuntu-latest`. Defaults to `light`.

### Patch Changes

- github: build artifacts now honor `artifactsExcludePaths` and the default excludes, like gitlab does. Node builds no longer upload `.next/cache` (often two thirds of the archive) or a build-time `.env` between jobs.

## 5.18.0 (2026-11-23)

### Minor Changes

- GitHub: `releases.requireStatus: { context, workflow }` gates manual releases on an external result for exactly the released commit — e.g. an e2e suite that runs in its own workflow after the dev deploy and reports the commit status `e2e-main`. `create release` releases when the result is green, queues while it is pending and fails when it is red or missing; `release on green` also runs when the gate workflow completes, and the release job refuses to release when main moved on from the gated commit.

## 5.17.1 (2026-11-23)

### Patch Changes

- GitHub: a release queued via `🚀 catladder create release` no longer gets lost when its main workflow run is replaced by a newer push (main concurrency ends the pending run as cancelled). The release-on-green guard now moves the queued release on to the newer main commit and releases when that commit's run succeeds; every marker change is a compare-and-swap, so a queued release runs at most once. The guard job additionally gets `actions: read`.

## 5.17.0 (2026-11-23)

### Minor Changes

- `postBuildTests` entries take `environments`: the env names the test runs in, e.g. `e2e: { command: "yarn e2e", environments: ["dev"] }` runs the full e2e suite only on the main branch and not on every merge/pull request push. Works for component and workspace builds (which have no per-env overrides); unknown env names fail the generation.

## 5.16.0 (2026-11-23)

### Minor Changes

- GitHub: `pipelines.github.runner` sets the runners of the generated jobs — a literal `runs-on` label or a third-party provider (`{ provider: "blacksmith", vcpu }`, `{ provider: "celesto", size }`), with per-job (`jobs`), per-environment (`environments`) and housekeeping (`light`) runners. Without it every job keeps `ubuntu-latest`. New agent skill `catladder-github-runners` covers measuring the Actions bill, estimating savings, the data-protection decision and the provider setup.

## 5.15.0 (2026-11-20)

### Minor Changes

- npmPackage deploy: new `releaseAsset` option (github) attaches the packed tarball to the github release of the tag, so a release stays installable from github even when the npm publish fails.

## 5.14.0 (2026-11-12)

### Minor Changes

- GitHub Actions workflows now run a single `🐳 catladder images` job that checks and builds all job images, and only where an image is actually used; workflows without an image consumer no longer get image jobs. GitLab pipelines are unchanged.

## 5.13.0 (2026-11-12)

### Minor Changes

- `google-cloudrun` deploys now inject `GOOGLE_CLOUD_PROJECT` (set to the deploy's `projectId`) into every environment's env vars — deployed envs and the `local` env alike. google client libraries and hand-rolled code resolve the GCP project id from the environment without a metadata-server round trip, and projects no longer need their own helper to inject it into local envs. An explicit `vars.public.GOOGLE_CLOUD_PROJECT` still wins.

## 5.12.0 (2026-11-12)

### Minor Changes

- Add an optional `timeout` (e.g. `"10m"`, `"1h 30m"`) to lint/test/audit jobs, `postBuildTests` and `verify`. GitLab emits `timeout`, GitHub emits `timeout-minutes` (rounded up to whole minutes).

## 5.11.0 (2026-11-12)

### Minor Changes

- GitHub Actions: build hand-off artifacts are now uploaded with a 3-day retention instead of the repository default, configurable (and applicable to all uploads) via `pipelines.github.artifactRetentionDays`.

## 5.10.1 (2026-11-02)

### Patch Changes

- The `semantic-release` and `agent-claude` runner images now ship Node 26, and the default job image's `nvm` can install Node 26 as well.

## 5.10.0 (2026-10-29)

### Minor Changes

- `localAccess`: new `vertex` preset (`roles/aiplatform.user`, not read-only: it can use and bill Vertex AI and change Vertex AI resources) and `credentialsEnvVar` to have catenv also export the key file path under a name like `GOOGLE_APPLICATION_CREDENTIALS`, so local evals reach Vertex AI without a personal ADC login. Two envs exporting the same name are rejected.

## 5.9.0 (2026-10-29)

### Minor Changes

- New `localAccess` declaration (project default, overridable per environment): `project setup` provisions a read-only GCP service account per Cloud Run component/env with exactly the declared roles (`logs` preset = `roles/logging.viewer`; only a short allow-list of safe roles, anything else needs `allowAnyRole`) and stores its key in the secret store (never as a CI variable). `catenv` writes the key to a gitignored 0600 file and exports its path, `project doctor` reports missing/extra bindings and key drift.

## 5.8.1 (2026-10-29)

### Patch Changes

- Fix GitLab pipelines skipping the `🐳 catladder image <name>` build jobs when an update changes the image tags but leaves the image definitions untouched (e.g. updating from ≤5.3.1, where only the hash salt changed). Every job on the new tag then failed with an image pull error. Each materialized image dir under `.catladder-generated/images/` now carries an `IMAGE_TAG` file with the tag, so every tag change also changes a file the build job watches. Run `catenv` after updating and commit the new files.

## 5.8.0 (2026-10-29)

### Minor Changes

- Cloud Run schedules (`execute` entries with `when: "schedule"`) accept an optional `timeZone` (IANA name, e.g. `"Europe/Zurich"`), so a scheduled job or http call keeps its local time across daylight saving changes instead of running in UTC.

## 5.7.1 (2026-10-22)

### Patch Changes

- Fix: on GitHub, the review deploy guard no longer re-reads the `catladder ✅` check for a deploy the review run itself dispatched (`source: ci`). The trigger job runs after the aggregate check succeeded, and reading the check again raced the checks api: a deploy dispatched 17 s after the check completed was skipped as "not finished yet" and nobody retried (zue-zuerich-tourismus#159). A ci dispatch now only verifies that the PR is open and still on that head. Manual dispatches keep the full check.
- Fix: on GitHub, a review app label added while the PR's CI is still running is no longer left without a deploy and without a status. The deploy workflow's guard defers (the CI isn't finished) and now sets the commit status `catladder review app` to `pending` ("waiting for the CI"); once `catladder ✅` is green the review workflow's trigger job reads the labels again and starts the deploy.

## 5.7.0 (2026-10-22)

### Minor Changes

- New top-level `reviewApps` config: decide whether merge/pull requests deploy their review apps — every MR/PR (`deploy: "auto"`, default), opt-in or opt-out by label (`optIn` / `optOut`, labels `catladder:review-app` / `catladder:no-review-app`), or only on request (`manual`) — and what drafts run (`drafts: "likeReady" | "checksOnly" | "skip"`). With anything but the defaults, the docker → deploy → verify chains of all components wait for one switch per MR/PR, so pipelines no longer build docker images for review apps nobody deploys; tests, lint and audit always run.
  
  - GitHub: like gitlab, the review workflow decides at its start from the PR's labels and draft state and deploys in the same run (one app build) when the policy says so. Later changes go through a new `▶️ catladder deploy review` workflow: the review workflow dispatches it once green when the policy now says deploy but the run didn't, switching the label on deploys right away (off stops the review apps), and anyone can dispatch it with a PR number (`gh workflow run catladder-deploy-review.yml --ref <branch> -f pr=<n>`). Its guard reuses the PR's green `catladder ✅` instead of rerunning tests. `catladder review app ✅`, the last job of whichever run deploys, is the stable result for merge gates and is also reported as the commit status `catladder review app` on the PR (dispatched runs aren't listed on pull requests otherwise).
  - GitLab: a `🚀 deploy review` job is the switch — automatic or manual depending on labels and draft state, with `allow_failure` so an unplayed switch keeps the pipeline green. `catladder mr review-app-on` / `review-app-off` set the label and trigger a pipeline (gitlab doesn't start one for label changes).
  
  Fix: on GitHub, a review deploy with `when: "manual"` no longer removes the whole review workflow (tests, lint and the required `catladder ✅` check disappeared) and no longer deploys to a shared `…-review-unknown` instance — it now runs through the same review deploy workflow with the PR number.

## 5.6.0 (2026-10-07)

### Minor Changes

- New `postBuildTests` in the build config: named tests (e.g. a Playwright e2e suite with a Postgres service) that run against the build output in a new `post-build` stage between build and deploy, and block the deploy when they fail. Works for standalone builds, workspace builds and components built in a workspace. On GitHub, uploads now also honour `artifacts.when`, so reports of failed jobs are uploaded.

### Patch Changes

- GitHub Actions: build artifacts are now passed between jobs as a tar archive, so symlinks, file modes and repo-relative paths survive, as they do on GitLab. Plain `upload-artifact` turned symlinks into copies, which broke Next.js/Turbopack apps in pnpm workspaces (`.next/node_modules/<pkg>-<hash>` symlinks into the pnpm store) with `ERR_MODULE_NOT_FOUND` at runtime. Regenerate the workflows with `catenv` to pick up the fix.

## 5.5.0 (2026-10-07)

### Minor Changes

- `environments: { <name>: false }` disables an environment for the whole project: no component gets it, so `catladder project setup`, secrets (vault, `config-secrets`, `secrets-sync-github`), generated GitLab jobs / GitHub workflows and catenv all skip it — e.g. `environments: { stage: false }` for a project without stage. Previously this needed `env.<name>: false` on every component. `environments.<name>.on: false` is unchanged and now documented accurately: it keeps the env (setup, secrets, catenv) and only never deploys it from a pipeline.

## 5.4.1 (2026-10-06)

### Patch Changes

- Cloud Run: on review environments `CLOUD_RUN_JOB_TRIGGER_URL_<job>` no longer expands with literal quotes around the job name (`…/jobs/"pan-app-review-"mr123"-api"-myjob:run`). The url is now kept as a bash expression, so the review slug is evaluated like everywhere else.

## 5.4.0 (2026-10-01)

### Minor Changes

- New `build.reuseMainBranchImage` option: in tagged-release pipelines the docker job of stage/prod copies the image the main branch already built for the released commit (registry-side, same digest) instead of building it again, and falls back to a regular build when there is none. Meant for images that don't depend on the env, e.g. Rails apps built with Cloud Native Buildpacks.

## 5.3.2 (2026-10-01)

### Patch Changes

- Fix corrupted kubernetes deploys ("error unpacking mailhog-5.0.1.tgz in the-panter-chart: gzip: invalid header"): the shipped job image definitions were materialized into `.catladder-generated/images/` as utf-8 text, which mangled binary files such as the packaged helm chart dependencies of the kubernetes image. Binary files are now written byte for byte, and the shipped image tags change once, so repositories rebuild the images that were built from the corrupted files.

## 5.3.1 (2026-09-25)

### Patch Changes

- GitLab: the changeset check job stays green when a merge request adds no changeset — the warning is carried by the report, the job log and the sticky MR comment. A failed (`allow_failure`) job left the MR widget's exposed "changeset report" spinning on "Loading artifacts" forever, because GitLab only resolves exposed artifacts of successful jobs.
- GitLab: deploys of components with a nested `dir` (e.g. `pages`, `custom`) now get their environment url — the dotenv report is written under `$CI_PROJECT_DIR` instead of the component dir, where GitLab never found it. The pages docs now note that per-MR previews (parallel deployments) need GitLab Premium/Ultimate; on CE/Free disable the review env, or a review deploy overwrites the main site.

## 5.3.0 (2026-09-22)

### Minor Changes

- Environments can inherit from another environment via `environments.<name>.inherit`. `inherit: "dev"` gives an env dev's per-component config overrides (merged below its own; `host` and `type` are never inherited, and the env type is implied from the inherited env) and dev's secret values — all-or-nothing: its jobs reference dev's `CL_DEV_*` variables and the env has no secret store of its own, so secrets are managed (and rotated) via the source env. The object form `inherit: { config: "dev", secrets: "dev" }` controls the two axes separately (omit `secrets` or set it to `false` for own secrets). Typical use: a stable branch-tracking env that behaves like dev — `environments: { next: { on: { branch: "next" }, inherit: "dev" } }`.
- Environments are now explicitly configurable instead of implied by their type, via the new project-wide top-level `environments` config: `on` controls when an env deploys (`"mainBranch"`, `"mr"`, `"taggedRelease"`, `{ branch: "next" }` for a stable branch-tracking environment with its own pipeline, or `false`) and `autoStop` the gitlab auto-stop duration (`false` to disable, per-component overridable via `env.<name>.autoStop`). Extra envs declared in `environments` apply to every component (opt out with `env.<name>: false`). Cloud run deploys additionally accept `revisionsToKeep` (the rollback history the post-deploy cleanup preserves). The env type keeps supplying the defaults — dev on mainBranch with 4 weeks autoStop, review per-MR with 1 week, stage/prod on tagged releases, prod keeping 5 revisions — so existing configs generate identical pipelines.

## 5.2.0 (2026-09-22)

### Minor Changes

- gitlab: reliably cancel superseded pipelines
  
  Pushing a new commit to a merge request did not always cancel the
  previous pipeline. The release jobs and the `🦋 changeset check` job
  were written directly as gitlab job definitions and so bypassed the
  `interruptible: true` default every other job gets — gitlab defaults a
  job without the keyword to `interruptible: false`, and under its
  default `conservative` auto-cancel mode a single such job that has
  *started* shields the entire pipeline from cancellation. Whether
  `🦋 changeset check` had started when you pushed decided whether the
  old MR pipeline died, which is why it looked intermittent.
  
  Every generated gitlab job now carries an explicit `interruptible`, and
  the generated `workflow:` states the policy directly:
  
  | pipeline | on a new commit |
  |---|---|
  | merge request | cancelled |
  | main branch (dev) | cancelled, except a release already running |
  | tagged release | runs through |
  | agent run (`trigger`) | runs through |
  
  Note that this only tunes gitlab's behaviour — **Settings > CI/CD >
  General pipelines > Auto-cancel redundant pipelines** must be enabled
  on the project, otherwise nothing is ever cancelled.

## 5.1.3 (2026-09-09)

### Patch Changes

- GitHub: the semantic-release release job now pushes the release commit and tag over ssh with the release deploy key (`CATLADDER_RELEASE_KEY`), so the push passes the merge-gating ruleset instead of failing with `GH013 … Required status check "catladder ✅" is expected` — the changesets path already did. The release commit carries `[skip ci]` on GitHub so the explicitly dispatched tagged-release run stays the only one, the generated tagged-release workflow gets a per-tag concurrency group, and `project doctor` reports a committed release workflow that still runs an older release image (regenerate with `catenv`).

## 5.1.2 (2026-09-07)

### Patch Changes

- Fix `catci` crashing with `ReferenceError: __dirname is not defined in ES module scope` in projects whose root `package.json` declares `"type": "module"`. The generated `.catladder-generated/catci/` folder now carries a sibling `package.json` pinning it to CommonJS, so the release guard, security audit and npm publish jobs run again on both backends.

## 5.1.1 (2026-08-31)

### Patch Changes

- fix(github): lowercase the GHCR image paths of mixed-case repositories
  
  GHCR image repository names may not contain uppercase characters, but
  `${{ github.repository }}` interpolates GitHub's display casing. Any
  project whose GitHub owner or repo name has an uppercase letter (common
  for org logins like `AcmeCorp`) therefore failed **every** docker job
  client-side, before any network call:
  
  ```
  invalid tag "ghcr.io/AcmeCorp/nautilus/catladder/docker-build:b343b099980e":
  repository name must be lowercase
  ```
  
  catladder now resolves the repository from the git remote at generation
  time and writes the lowercased path (`ghcr.io/acmecorp/nautilus`) into
  both the workflow-level `CL_REGISTRY_IMAGE` and the `jobs.<id>.container.image`
  of every containerized job — the latter is resolved before any step
  runs, so it could not have been fixed from a shell step. GHCR serves the
  org under that lowercased namespace, so it is the correct address, not a
  workaround.
  
  All-lowercase repositories are unaffected: they keep the
  `${{ github.repository }}` expression, which stays correct in forks, so
  generated output is byte-identical to before.
  
  Set `pipelines.github.repository` when generation cannot see the git
  remote:
  
  ```ts
  pipelines: { github: { repository: "AcmeCorp/Nautilus" } },
  ```
  
  `catladder project doctor` now reports a mixed-case repository whose
  generated workflows still carry the expression.
  
  **If you worked around this by hand-editing the generated workflows,
  revert those edits after upgrading** — `.envrc` runs `eval "$(catenv)"`
  on every `cd` into the repo, so regeneration overwrites them anyway.

## 5.1.0 (2026-08-31)

### Minor Changes

- Review apps of a merge request can now be pinned so they outlive the auto-stop timer (gitlab). Review deploy jobs read their `auto_stop_in` from the pipeline variable `CL_REVIEW_AUTO_STOP`; a workflow rule sets it to `never` while the MR carries the pin label (default `catladder::pin-review`), so the pin lives on the MR and survives redeploys — unlike gitlab's per-environment pin button, which the next deploy resets. Merging or closing the MR still stops the apps. `catladder mr pin` / `mr unpin` manage the label (creating it in the project when missing) and `pin` triggers a pipeline so the pin takes effect immediately. The previously hardcoded lifetimes are now configurable via top-level `autoStop` in catladder.ts (`review` default "1 week", `dev` default "4 weeks", `pinLabel` — `false` disables the mechanism). GitHub is unaffected: it has no auto-stop, review apps live until the pull request closes.

### Patch Changes

- Fixed the bitwarden vault dropping secrets on a partial write: it rewrote an env/component's whole yaml note from the keys of that one write, so `project secrets-set dev:web API_KEY` deleted every other secret of `dev:web` from the vault. Writes are now merged into the existing note, matching the gitlab vault's upsert semantics.
- `project setup` now stores the credentials it provisions — the gcloud deploy service account key, the kubernetes deploy credentials — through the secrets vault and from there to every enabled CI backend, exactly like any other secret. Until now it wrote them straight into GitLab project variables: on a project without a GitLab pipeline the setup of a cloud run or kubernetes component died with `Error: not found` (a 404 from the GitLab API against a host that is not a GitLab), and on a project with a bitwarden vault the credentials silently never reached the vault. The GitLab registry deploy token that kubernetes setup creates is now skipped when no GitLab pipeline is enabled, and a 404 from the GitLab API finally says which call failed against which host.

## 5.0.1 (2026-08-13)

### Patch Changes

- Changesets releases now create the release entry on the git host (gitlab `/-/releases`, github `/releases`) with the changelog as its description — previously only the tag was pushed, so the releases page stayed empty (on the semantic-release path `@semantic-release/gitlab` did this). The api call never fails the job: the commit and tag are already pushed when it runs, so a missing token only warns.
- `semantic-release` on the github backend now creates the entry on the releases page too, via `@semantic-release/github` (the counterpart of the gitlab publish plugin, which is gitlab-only — on github the release used to end at the tag). Only the release is created: commenting on released pull requests/issues and labelling them stays off, so the release job keeps its `contents: write`-only permissions. Projects with their own `.releaserc` are unaffected, as before.

## 5.0.0 (2026-08-13)

### Major Changes

- `customJobs` job model: `needsStages` is removed in favour of semantic requirements — declare `requires: [{ capability: "deployment" }]` instead of `needsStages: [{ stage: "deploy" }]` (capabilities: `build`, `qualityGate`, `deployment`, with `artifacts`, `from` and `strict`). Job `environment` keys are now platform-neutral: `on_stop` → `onStop`, `auto_stop_in` → `autoStopIn`, and `action` is narrowed to `start` | `stop` | `access`. Requirements that consume artifacts (`artifacts: true`) now fail pipeline generation when no job provides them, instead of silently deploying without them.
- Cloud Run `DATABASE_URL` / `DATABASE_JDBC_URL` now default to `dbConnectionStringVariablesMode: "embedded"`: connection strings contain the component's final values instead of `$DB_USER`/`$DB_PASSWORD` placeholders, making them referenceable from other components (`${otherComponent:DATABASE_URL}`). Embedded mode also respects `vars.public` overrides of the `DB_*` vars — a component reusing another component's database via `dbBaseName` plus `DB_PASSWORD: "${owner:DB_PASSWORD}"` now gets the owner's password in its connection string (previously the component's own, usually unset, secret was embedded, producing a password-less URL). The deployed runtime values are unchanged for the common cases, since legacy placeholders were expanded at deploy time anyway — but the generated pipeline YAML changes for every project with `cloudSql`. Set `dbConnectionStringVariablesMode: "legacy"` to restore the old behaviour; that escape hatch will be removed in a future major.
- `@catladder/pipeline` is no longer published to npm. It was always an implementation detail compiled into the CLI; `@catladder/cli` is the only published package. Projects importing `@catladder/pipeline` directly must switch to the `@catladder/cli` exports.
- Job images are now always built from your repository (`jobImages: "repo"` behavior); the central image registry mode has been removed. Image definitions are materialized into `.catladder-generated/images/`, tagged by content hash and built by the pipeline only when missing. Projects still configured with the central mode must drop that setting and commit the materialized image definitions on the next regeneration.
- Job images slim down. The `jobs-testing-chrome` image is removed and test/verify jobs now default to `jobs-default`: if your tests need a browser, point `test.jobImage` (or `verify.jobImage`) at an image that carries one — best the official playwright image matched to your dependency, e.g. `jobImage: "mcr.microsoft.com/playwright:v1.49.0-jammy"` — or declare a project image via `images`. The failure mode without this is a loud "browser not found" in the test job.
  
  `jobs-default` itself is trimmed: base `node:22` (was the EOL `node:18`) with node 20/22/24 pre-installed (was 12–24). Pre-installed node versions are a cache, not a contract — a job with an `.nvmrc` always gets its version (pre-warmed or `nvm install`ed at runtime), a job without one runs the shipped LTS base, which may bump in future minors. Pin with an `.nvmrc` if your project depends on a specific node version.

### Minor Changes

- Agent skills: catladder ships agent-facing documentation as skills (`catladder-config`, `catladder-builds`, `catladder-deploys`, `catladder-secrets`, `catladder-releases`, `catladder-pipelines`, `catladder-cli` with a generated command reference). They are materialized into `.claude/skills/` on every generation (cross-agent `.agents/skills/` opt-in), so AI coding agents always see documentation matching the installed catladder version.
- `catci`, catladder's CI companion: a tree-shaken bundle materialized into `.catladder-generated/catci/` on generation, running the release, security-audit and npm-publish logic in CI with plain `node`. Job images no longer need catladder installed, and CI always runs exactly the version that generated the pipeline.
- catenv is interactive when a human runs it: attached to a terminal it can now run the gitlab token setup and vault unlock prompts, instead of aborting with a `NonInteractiveError` mid-wizard. Under direnv, turbo or CI (stdout not a TTY) it stays non-interactive automatically, and `--non-interactive` forces that on a terminal too. In non-interactive runs a missing gitlab token now fails fast with the remedy ("run `catenv` once in a terminal") rather than starting a prompt it cannot answer, and the bitwarden unlock prompt is suppressed as well.
- The catladder store: `.catladder-store/store.yml` is a committed, non-secret record of machine-fetched facts (currently gcloud project numbers), populated by `catladder project setup`. It makes Cloud Run URLs deterministic at generation time, so generating a pipeline no longer requires cloud access or authentication.
- Changesets guardrails: merge-request pipelines get a `🦋 changeset check` job reporting what merging would release (changesets added by the MR, everything pending, the resulting version with a changelog preview) — as a warning-only job with an exposed artifact on GitLab (sticky MR comment when `GL_TOKEN` is available to MR pipelines) and a sticky PR comment on GitHub. The `⚠️ force create release` job now releases a patch bump even without pending changesets, as the recovery path for changes merged without one.
- The github review workflow gains a generated **`catladder ✅`** job that succeeds exactly when every other review job succeeded (`needs:` all of them, `if: always()`, skipped counts as failed; `continue-on-error` jobs like the audit stay non-blocking). It exists to be the **one required status check** in branch protection: requiring real job names goes stale on every component change — a renamed required job blocks its own PR forever, a new component's jobs are silently not required — while this context never changes. Combined with the repo's "Allow auto-merge" setting this restores gitlab's built-in "merge when pipeline succeeds" on github.
- GitHub Actions backend: `pipelines: { gitlab: true, github: true }` generates workflows for both CI systems in parallel from one config, including build, deploy, review-environment and release jobs. Job scripts are externalized into committed files instead of being inlined into the workflow yaml.
- GitHub environment secrets: secrets are scoped per environment instead of per repository, so `stage` and `prod` can hold different values for the same variable. `secrets-sync-github` takes an `--env` filter to sync a single environment.
- Manual gates on GitHub: manually gated jobs (e.g. a prod deploy) and their build closure are routed into a `workflow_dispatch` "manual tasks" workflow, where each gated job becomes a dropdown choice — GitLab's manual jobs without needing GitHub Environments (Enterprise-only approvals).
- The `pages` deploy type now works on the github backend. The deploy job hands the built site to `actions/upload-pages-artifact` + `actions/deploy-pages`, targets the `github-pages` environment and reports the published url from the deploy step, with `pages: write` / `id-token: write` granted on the job. The repository's Pages source must be set to "GitHub Actions" once. Per-merge-request previews stay gitlab-only: github serves one site per repository and `deploy-pages` replaces all of it, so review environments log why they were skipped instead of generating a deploy job.
- Two new agent skills guide migrations that used to be tribal knowledge: `catladder-migrate-release-method` walks a project from semantic-release to changesets (or back), including backfilling changesets for everything merged since the last release tag so the changelog and version bump stay correct — asking how to group the changes when the history is large or ambiguous. `catladder-migrate-ci-backend` guides a move between GitLab CI and GitHub Actions: the blockers to check up front, running both backends in parallel via `pipelines`, mirroring secrets, the vault and registry consequences, and the manual cleanup a cut-over needs.
- New `npmPackage` deploy type: publishes a component to npm, deriving version and dist-tag from the pipeline trigger — tagged releases publish the tag version as `latest`, branches and merge requests publish `0.0.0-<slug>-<sha>` canaries (with `next`/`beta` branches getting their own dist-tag). Works in workspace monorepos and authenticates via the `NPM_TOKEN` secret.
- `npmPackage` components can publish to npm without a stored token, using npm trusted publishing (OIDC). On github the publish job now declares `id-token: write`, and when the workflow can mint an OIDC token catladder skips the `.npmrc` entirely and lets npm exchange the token for short-lived credentials — provenance is attested automatically. `NPM_TOKEN` stays supported and still wins when it is set, so gitlab and untrusted workflows are unaffected.
  
  Publishing moved to its own `npm-publish` job image, because trusted publishing needs npm >= 11.5.1, which the `jobs-default` node does not carry.
  
  To use it, register the package's trusted publisher on npmjs.com with the repository and the **workflow filename** that publishes it (`catladder-release.yml` for tagged releases). npm allows one trusted publisher per package, so canary publishes from the main-branch and review workflows still need `NPM_TOKEN`.
- New agent skill `catladder-migrate-package-manager` guides a project from yarn to pnpm (or back). It covers what catladder switches on its own once it detects the package manager — install commands, caches, docker prod install, audit and build/start defaults — and, more importantly, the repository work it does not do: the blockers to check first (meteor is yarn-only, Yarn PnP, yarn plugins), writing `pnpm-workspace.yaml` before `pnpm import` so the resolved versions survive the migration, and the fallout to fix locally rather than in a pipeline round-trip. A reference page maps every yarn command and config key to its pnpm equivalent and catalogs the behavioral traps that broke real migrations: phantom dependencies, opt-in install scripts, the root `prepare` running in `--prod` installs, the `pnpm run` banner, `sh` not expanding `**`, the missing root-script fallback, and pnpm 11 reading settings only from `pnpm-workspace.yaml`.
- New `pages` deploy type: publishes a static site (docs, storybook, coverage reports) to GitLab Pages, with per-environment previews. Custom deploys additionally gained `artifactsPaths` and `allowFailure`.
- pnpm support for node builds: the package manager is autodetected (the `packageManager` field in package.json, then the lockfile, falling back to yarn) and can be pinned with the new top-level `packageManager: "pnpm" | "yarn"`. Install commands, the default build/lint/test/audit commands, the docker production install (`pnpm install --prod --frozen-lockfile --filter <component>...`, the equivalent of `yarn workspaces focus`) and the CI caches all follow the detected manager. pnpm projects cache a project-local `.pnpm-store` (keyed per pnpm major, since store formats change on majors) alongside a lockfile-keyed `node_modules` cache; workspace manifests, `pnpm-workspace.yaml` and patch files travel into the docker build context as a single layer, and job images ship pnpm. Yarn projects generate byte-identical pipelines. The `meteor` build type remains yarn-only.
- `catladder project doctor` detects drift between `catladder.ts` and the actual infrastructure — missing or misconfigured access tokens, service accounts, IAM bindings, registries, namespaces and store entries — and reports what to run to fix each finding.
- Project-declared job images: declare Docker images under `images` in catladder.ts and reference them in any `jobImage` field via `{ image: "<name>" }` — build, test, custom/pages deploy, and verify jobs alike. An image is declared either with a directory (`{ dir }`, used in place — nothing is copied into `.catladder-generated`) or with an inline Dockerfile (`{ dockerfile: string | string[] }`, materialized into `.catladder-generated/images/project/<name>/Dockerfile`); both support `context`, `buildArgs` and `hashExtraPaths`. Catladder generates a `🐳 image <name>` job that builds the image content-hashed into the project registry under `job-images/` and skips when the tag already exists, on both the GitLab and GitHub backends. Catladder's own built-in image build jobs are renamed from `🐳 job image <name>` to `🐳 catladder image <name>` to tell the two apart.
- Configurable release method: `releases.method` chooses between `"semantic-release"` (default, commit-message driven) and `"changesets"` (intentional releases declared in `.changeset/*.md`, version derived from git tags — no root package.json required). Both methods share the same release job, changelog maintenance and mandatory security-audit gate.
- `requiresInstall` replaces `requiresYarnInstall` on the `custom` and `pages` deploy configs, since the install now runs with whichever package manager the project uses. `requiresYarnInstall` keeps working as a deprecated alias with identical behavior.
- Per-pipeline-type `runnerVariables`: `pipelines: { gitlab: { runnerVariables: {…} } }` sets CI variables for one backend only, for tuning that differs between GitLab runners and GitHub runners (memory requests, concurrency limits) without leaking into the other.
- Scoped, non-interactive secrets commands: `catladder secrets pull`, `push`, `set` and `list` manage individual secrets or whole environments from the command line without prompts — scriptable in CI and usable by AI coding agents, unlike the interactive `project config-secrets` flow.
- Secrets vault: the source of truth for secrets is configurable (`gitlab` for the legacy behavior, `bitwarden`), with a local cache and mirroring into CI. Vault values are classified as secret or variable, so non-sensitive configuration is no longer masked and hidden like a password.
- `project setup` now configures github merge gating, and `project doctor` verifies it. A fresh github repository lets PRs merge while checks are still running and never shows the auto-merge button — gitlab ships this behavior built-in. Setup enables auto-merge (+ delete-merged-branches) and adds a branch protection rule on the default branch requiring the generated `catladder ✅` check, merging non-destructively into any existing protection. Admins can still bypass per PR. On github-only projects, setup now also skips the gitlab-specific provisioning (access token, agent webhooks) instead of failing.
- The generated yarn audit job actually audits the project. `yarn npm audit` checks only the **current** workspace's **direct** dependencies, so in a monorepo it checked the root manifest — which usually has no production dependencies — and the 🛡 audit job passed without looking at a single app. It now runs with `--all --recursive` (every workspace, transitive dependencies), which is what `pnpm audit --prod` and classic `yarn audit` do on their own; classic additionally gets `--groups dependencies` so `--environment production` and its behaviour match. Expect a previously green audit job on a yarn monorepo to start reporting long-standing vulnerabilities — they were always there, nothing was checking.
  
  The severity threshold is configurable now: `audit: { level: "high" }` on a build config (`info` | `low` | `moderate` | `high` | `critical`, default `critical`), translated to each package manager's own flag — `pnpm audit --audit-level`, `yarn npm audit --severity`, classic `yarn audit --level`. A custom `audit: { command }` still wins over both.
- pnpm projects now run CI without any dependency cache, and the pnpm
  store no longer travels into docker images.
  
  Measured on a 3800-package monorepo, with every configuration run as
  jobs in the same pipeline so they shared fleet conditions:
  
  - **node_modules cache**: restoring it (1.29 GB, 348k files) cost ~125s
    to save 6s of install; writing it cost ~190s more.
  - **store cache**: on gitlab a job with the store took 74s against 35s
    with no cache at all — the restore alone (53s) exceeded a full
    from-registry install (30-42s), because the runner zips the store file
    by file. On github (single zstd stream) it was a wash: ~60s vs ~64s.
  - **store in the docker image**: the worst of the three. The store is
    copied into a layer *below* node_modules, so pnpm cannot hardlink
    across the overlay boundary and copies every package instead. The
    in-image install was *slower* that way (28.4s vs 9.6s from the
    registry), while adding 3 GB to the build context and to the shipped
    image: build 339s → 27s, image 3.35 GB → 0.73 GB.
  
  So pnpm builds now: install with no cache, use pnpm's own store location
  instead of a project-local `.pnpm-store` (nothing to cache, nothing to
  leak into a build context), and let the docker `--prod` install download
  from the registry — into scratch space that is dropped in the same layer,
  so packages ship once.
  
  Generated pipelines lose all pnpm `cache:` blocks and the
  `COPY .pnpm-store` line. Yarn caching is unchanged.
- Manual releases can now be queued while the pipeline is still running: the `create release` button is clickable from the first second of a main-branch pipeline and the release then runs automatically as soon as every other job succeeded (clicking after a green pipeline releases right away; a failed pipeline skips the queued release). On GitLab this is a no-op button job plus an automatic `🚀 release once pipeline succeeds` executor; on GitHub releasing is the new `🚀 catladder create release` dispatch workflow (with forcing as a checkbox), which queues a marker that the new `🛠️ catladder release on green` workflow picks up when the main workflow completes — step summaries explain each run. The GitHub `catladder manual tasks` workflow is replaced by per-kind dispatch workflows (`🚀 create release`, `▶️ deploy`, `🛑 stop`, `↩️ rollback`), each a first-class Actions entry with a short same-kind dropdown; the pipeline workflows get a `🛠️` name prefix so the triggerable workflows sort to the top of the Actions sidebar. Review apps still stop automatically when their pull request closes, but that workflow (`🛑 catladder stop review app`) can now also be dispatched with a PR number to tear a review app down while its pull request is still open (gitlab parity). Side effect on GitLab: main-branch pipelines now end as *passed* (with a skipped executor) instead of *blocked* when nobody clicks the release button (the manual release jobs carry `allow_failure: true` now).

### Patch Changes

- The changeset check's "how to add one" hint now names the project's own
  package manager, instead of always saying `yarn changeset` — which does
  not exist in a pnpm project. Same for the release job's "nothing to
  release" message.
- Cloud Run: keep the generated url resolvable by shortening long service names.
  
  `ROOT_URL`/`ROOT_URL_INTERNAL` for a cloud run service are its deterministic url
  `https://<service>-<projectNumber>.<region>.run.app`. Cloud run only serves that
  url while the hostname's first dns label — service name plus project number —
  stays within the 63 characters dns allows; past that it falls back to a legacy
  url built from a random identifier that cannot be computed in advance.
  
  Until now catladder generated the deterministic url regardless, so a component
  whose name pushed the label over 63 characters got a hostname that can never
  resolve, with no warning at generation time. Anything consuming it failed with
  an opaque dns error — a cloud tasks queue targeting such a service retried
  forever with `HTTP status code 0`.
  
  The component part of the service name is now shortened just enough to fit. The
  env and review slug parts stay intact, and names that already fit are never
  touched, so existing deployments keep their names and generated output is
  unchanged for them. Because review environments resolve their slug at runtime
  (`mr<iid>`/`pr<number>`), 8 characters are reserved for it — a name can
  therefore fit `dev`/`prod` and still be shortened for `review`.
  
  Two cases fail generation with a clear error instead of being shortened: when
  two components would end up with the same service name, and when the fixed
  parts (customerName, appName, env, project number) already leave no usable room
  for the component name.
- The changeset check no longer marks its GitHub job as failed when a pull request adds no changeset. GitHub has no yellow "allow_failure" state like GitLab, so the non-blocking nudge showed up as a red ❌ with "Process completed with exit code 1", which reads like something broke. On GitHub the job now stays green and reports a warning annotation plus the report in the run summary (the sticky PR comment is unchanged); on GitLab the job still turns yellow.
- GitHub: merge gating no longer blocks the release job's push.
  
  `project setup` used to require the `catladder ✅` aggregate check via
  classic branch protection. The release job pushes the release commit and
  tag straight to the default branch with the workflow token — and that
  fresh commit can never have a passing check yet, so catladder's own
  gating rejected its own release (`GH006: Protected branch update
  failed`).
  
  Setup now configures the gating as a repository ruleset
  (`catladder merge gating`) instead: same required check for PRs and
  humans, plus a bypass for the GitHub Actions app so the release job can
  push. Classic-protection gating from earlier versions is migrated away
  automatically (only the aggregate check is touched; other protection
  settings are preserved). `project doctor` verifies the ruleset and flags
  the legacy setup, and the release job now explains the fix when its push
  is rejected by branch protection.
- GitHub: the release job pushes with a provisioned deploy key, making it
  compatible with merge gating.
  
  The previous fix put the required `catladder ✅` check into a ruleset
  with a bypass for the GitHub Actions app — but github refuses the
  built-in actions app on bypass lists by design (any collaborator could
  push anywhere by authoring a workflow), so the release push was still
  blocked.
  
  `project setup` now provisions a **release deploy key**: an ed25519
  write deploy key on the repository, its private half stored as the
  `CATLADDER_RELEASE_KEY` actions secret, and a deploy-key bypass on the
  merge-gating ruleset. The generated release jobs hand the secret to
  catci, which pushes the release commit and tag over ssh with it — the
  only actor that can pass the gating. Deploy keys are repo-scoped, only
  admins can add them, and they never expire (no yearly renewal like
  gitlab's `GL_TOKEN`). Without the secret the job falls back to pushing
  with the workflow token, which keeps working for repositories without
  merge gating.
  
  Because deploy-key pushes trigger workflows (unlike workflow-token
  pushes), the release commit now carries `[skip ci]` on github — the
  explicitly dispatched taggedRelease workflow stays the only release
  run, and the release commit no longer triggers a redundant main
  pipeline. On gitlab the commit message is unchanged (the tag pipeline
  must fire natively there).
  
  `project doctor` verifies the key, the secret and the ruleset bypass,
  and the changesets job image now ships an ssh client. `project setup`
  also no longer tries to set the gitlab project topic on github-only
  projects (it crashed with "not found" before reaching the github
  steps).
- Faster pipelines through better caching: node caches are keyed by lockfile content on GitHub, the yarn cache download is skipped entirely when `node_modules` hits exactly, and lint/test jobs pull the node caches without pushing them back.
- Disabling a pipeline backend now cleans up after itself. `catenv` only ever removed the files of the backends that were still enabled, so switching `pipelines` from gitlab to github left `.gitlab-ci.yml` and `.catladder-generated/gitlab/` behind — and a stale `.gitlab-ci.yml` keeps running a stale pipeline. A full generation now also runs the cleanup of every backend that is *not* enabled. A `.gitlab-ci.yml` is only deleted when it carries catladder's generated-file marker, so a hand-maintained one is left untouched.
- Fixes across both backends: fully-literal dotenv values are no longer bash-escaped, in-workspace component jobs use the workspace's cache slots, hidden files are included in GitHub artifacts, npm publish authentication works in workspace monorepos, cross-component secret references are injected into GitHub job env, stale materialized image definitions are cleaned on every generation, an invalid store file is treated as missing instead of crashing, and Cloud Run database-delete retries are capped instead of looping forever.
- `allowFailure` now works on the github backend. The flag was lowered for gitlab only and silently dropped for github, so a job marked as non-blocking failed the whole workflow — and with it every job depending on it. The `pages` deploy type is the worst case: it is `allowFailure` by default precisely so a broken site publish cannot block the pipeline, but on github a failed publish also skipped the release job. It now lowers to `continue-on-error`.
- catladder no longer assumes it runs against one specific GitLab instance. The host was hardcoded as `https://git.panter.ch` in the security-audit commands, in catci, in the `project ci` job-trace call and in the `gitlabUrl` of the generated semantic-release config — so on any other GitLab those calls silently talked to the wrong server. They now resolve the instance from `CI_SERVER_URL` in CI and from the git remote locally, and the semantic-release GitLab plugin derives its url from the CI environment like it is meant to.
  
  Also removes the GitLab Visual Review toolbar from the kubernetes helm chart: it was off by default, hardcoded the same host, and the GitLab feature behind it was removed upstream in 17.0.
- Kubernetes deploys now create a working image-pull secret on the github backend. The `kubernetesCreateSecret` script read `CI_REGISTRY_USER` / `CI_REGISTRY_PASSWORD` directly, which do not exist on GitHub Actions — the secret was created with empty credentials and pulls from a private ghcr package failed. The deploy job now passes the credentials as `DOCKER_REGISTRY_USER` / `DOCKER_REGISTRY_PASSWORD`, resolved per backend through the CI-variable abstraction (new `registryPassword`), so gitlab keeps the exact same values it used before.
- Two pnpm detection fixes. Standalone (non-workspace) node components generated `yarn lint` / `yarn test` for their lint and test jobs regardless of the detected package manager — they now follow it, like the build and start commands and like workspace builds already did. And a `packageManager` field written by `corepack use` (`pnpm@11.6.0+sha512.…`) had its integrity suffix carried into `npm install -g pnpm@<version>` in the generated docker build, where it is not a valid npm spec; the suffix is now stripped where the field is parsed.
- The queued-release executor (`🚀 release once pipeline succeeds`) now only `needs:` the sink jobs of the main-branch pipeline — the deploy/verify tips and terminal quality jobs — instead of every automatic job. `needs:` is transitive, so the coverage is identical (a failed ancestor still skips its descendants and with them the executor), but the needs list stays far below GitLab's 50-entry cap: large multi-component pipelines that previously fell back to the legacy after-the-pipeline release button get the click-any-time queueing back.
- The semantic-release release method runs semantic-release v25 in a self-contained, exactly-pinned job image, dropping the previously required `@semantic-release/git` fork.

## [4.7.1](https://git.panter.ch/catladder/catladder/compare/v4.7.0...v4.7.1) (2026-07-28)


### Bug Fixes

* **cloudrun:** respect DB var overrides in embedded connection strings ([8dbb6c7](https://git.panter.ch/catladder/catladder/commit/8dbb6c761039ed1338220b01aee98d9cf0e0062f))

# [4.7.0](https://git.panter.ch/catladder/catladder/compare/v4.6.4...v4.7.0) (2026-07-21)


### Bug Fixes

* **semantic-release:** pin plugins to v19-compatible majors ([2e88869](https://git.panter.ch/catladder/catladder/commit/2e888690148e1bcd646765fed3b6baf8c9d5c81f))


### Features

* **pipeline:** add post-deploy verify jobs ([33471ca](https://git.panter.ch/catladder/catladder/commit/33471cad841d990c742b2823071d324d56b9fbbf))

## [4.6.4](https://git.panter.ch/catladder/catladder/compare/v4.6.3...v4.6.4) (2026-07-17)


### Bug Fixes

* **test:** exclude .claude from the vitest run ([5599223](https://git.panter.ch/catladder/catladder/commit/559922393094dc31a06a4572eaa56e51f0145f64))

## [4.6.3](https://git.panter.ch/catladder/catladder/compare/v4.6.2...v4.6.3) (2026-07-17)


### Bug Fixes

* **cli:** connect to postgres maintenance db for restore-db drop/create ([9d2651f](https://git.panter.ch/catladder/catladder/commit/9d2651f894c4f12ce54948d51e07a22f06f0cc73))

## [4.6.2](https://git.panter.ch/catladder/catladder/compare/v4.6.1...v4.6.2) (2026-07-07)


### Bug Fixes

* **cloudRun:** correct headers flag for http scheduler updates ([14ffda6](https://git.panter.ch/catladder/catladder/commit/14ffda6e1903fc2e6949431fdc61ce287280c613))

## [4.6.1](https://git.panter.ch/catladder/catladder/compare/v4.6.0...v4.6.1) (2026-07-07)


### Bug Fixes

* body broke in http schedules ([3707c6a](https://git.panter.ch/catladder/catladder/commit/3707c6a08267b03658eb3574a08a6757b540754c))

# [4.6.0](https://git.panter.ch/catladder/catladder/compare/v4.5.1...v4.6.0) (2026-06-30)


### Features

* **pipeline:** allow running a main pipeline after release commit ([14a907e](https://git.panter.ch/catladder/catladder/commit/14a907e6da3a90c34025d8c0abe9d97dd1975f02))

## [4.5.1](https://git.panter.ch/catladder/catladder/compare/v4.5.0...v4.5.1) (2026-06-30)

# [4.5.0](https://git.panter.ch/catladder/catladder/compare/v4.4.1...v4.5.0) (2026-06-26)


### Features

* expose cloud service name in env vars ([b046175](https://git.panter.ch/catladder/catladder/commit/b046175717030248c8df0dc54c13d426a7f1147c))

## [4.4.1](https://git.panter.ch/catladder/catladder/compare/v4.4.0...v4.4.1) (2026-06-26)

# [4.4.0](https://git.panter.ch/catladder/catladder/compare/v4.3.0...v4.4.0) (2026-06-25)


### Features

* **pipeline:** allow running a main pipeline after release commit ([d30851e](https://git.panter.ch/catladder/catladder/commit/d30851e05ee1880de435f710afea2f8d8f32aafc))
* speed up database copy by piping pg_dump directly into psql ([8545fb5](https://git.panter.ch/catladder/catladder/commit/8545fb5deef48aae61ea6e5e9c5707d1980d928e))

# [4.3.0](https://git.panter.ch/catladder/catladder/compare/v4.2.2...v4.3.0) (2026-06-16)


### Features

* add Node.js 24 to jobs-default runner image ([13f38a8](https://git.panter.ch/catladder/catladder/commit/13f38a81ab46bcdcbd139c57d5dfd9553d453a6e))

## [4.2.2](https://git.panter.ch/catladder/catladder/compare/v4.2.1...v4.2.2) (2026-05-29)


### Bug Fixes

* revert --no-deprecation shebang flag (breaks BusyBox) ([4f40fed](https://git.panter.ch/catladder/catladder/commit/4f40fed0654574155adcfcbec8f6e8584063ebd8))
* suppress minified source dump on CLI errors ([98112de](https://git.panter.ch/catladder/catladder/commit/98112de78e35f5ac8464480b76e4c7bb3289f39b))
* suppress punycode deprecation warning in CLI ([e965db8](https://git.panter.ch/catladder/catladder/commit/e965db8c01ee439cfe11fcbc1a09afb1f46e58f3))


### Performance Improvements

* replace tsx with jiti for config loading ([0f5d23b](https://git.panter.ch/catladder/catladder/commit/0f5d23b03e2c2405feadeebfe3ecc851f6680eff))

## [4.2.1](https://git.panter.ch/catladder/catladder/compare/v4.2.0...v4.2.1) (2026-05-29)


### Bug Fixes

* enable source maps in bundled CLI for readable error stack traces ([4888e4d](https://git.panter.ch/catladder/catladder/commit/4888e4df6013652eccd98e4ff73a9b3bfce25821))

# [4.2.0](https://git.panter.ch/catladder/catladder/compare/v4.1.0...v4.2.0) (2026-05-22)


### Bug Fixes

* remove config file watcher so CLI exits after command completes ([c1b942c](https://git.panter.ch/catladder/catladder/commit/c1b942c1a9af35b61334310ebded3ed26bfc7bb2))


### Features

* add isAvailable to CLI commands and make getComponentDirs async ([f93519a](https://git.panter.ch/catladder/catladder/commit/f93519ad9c889b393b59979494f06b2fa3918350))

# [4.1.0](https://git.panter.ch/catladder/catladder/compare/v4.0.1...v4.1.0) (2026-05-20)


### Features

* update docker to 29.5.1 ([3eba1eb](https://git.panter.ch/catladder/catladder/commit/3eba1eb74bf7950f4f1cc2d2af7cea7f7a75fbf9))
* update gcloud sdk to 525.0.0 ([e126076](https://git.panter.ch/catladder/catladder/commit/e126076c5fa38ef5343153c8af6aff621e8c3f50))

## [4.0.1](https://git.panter.ch/catladder/catladder/compare/v4.0.0...v4.0.1) (2026-05-20)


### Bug Fixes

* don't prompt for optional inputs (required: [secure]) ([da0a101](https://git.panter.ch/catladder/catladder/commit/da0a101b8dd447d7e20cc2ca95959249872110de))

# [4.0.0](https://git.panter.ch/catladder/catladder/compare/v3.48.0...v4.0.0) (2026-05-20)


### Bug Fixes

* add -A flag to yarn workspaces foreach for Yarn 4 compat ([b2300dd](https://git.panter.ch/catladder/catladder/commit/b2300dd6756e13526070626dc393c7267e265b92))
* completion engine handles flags after nested subcommands ([52525b5](https://git.panter.ch/catladder/catladder/commit/52525b58d116e785fff677d68886abace8e206f4))


* feat!: replace Vorpal REPL with Commander.js single-command CLI ([80ac360](https://git.panter.ch/catladder/catladder/commit/80ac360a72d1ae620e0db771ee55f67c5a8d23f6))


### Features

* add completion install/uninstall commands and documentation ([81f2905](https://git.panter.ch/catladder/catladder/commit/81f29058f1c86b560f55c28b139a52d39e5d8426))
* add print-variables option to catenv ([a1b7455](https://git.panter.ch/catladder/catladder/commit/a1b7455ef862411333714dbdfc8ece3c58927e77))
* add zsh shell completion support ([dc2f1b7](https://git.panter.ch/catladder/catladder/commit/dc2f1b71e123ba5f83e28610cec96db5354b5be9))
* group commands into nested subcommands ([a65ec26](https://git.panter.ch/catladder/catladder/commit/a65ec2620135f4bc6e1ea65ef915b9351f0a5cfb))
* improve shell completions with dynamic binary discovery ([2270956](https://git.panter.ch/catladder/catladder/commit/2270956d83c2f137c273a96ccd64b749a70c3f44))
* merge catci security commands into main CLI ([16b1ee6](https://git.panter.ch/catladder/catladder/commit/16b1ee6205a6d202bd6a193eff74aadf18d31114))
* replace Vorpal with Commander.js CLI abstraction ([74494d6](https://git.panter.ch/catladder/catladder/commit/74494d6f95f4b6e9f719375eee73913979b6369c))
* speed up package manager info resolution ([ac1bc69](https://git.panter.ch/catladder/catladder/commit/ac1bc69b1e0c1f66891d6252e8036a893e2b9edf))
* support optional inputs with required: [secure] ([6d5f896](https://git.panter.ch/catladder/catladder/commit/6d5f896c4d892dd1f05882ef007eeab7b40c2b9f))


### BREAKING CHANGES

* catenv no longer prints variables by default. Use -p or --print-variables to print variables
* The interactive REPL shell (Vorpal) has been removed. The CLI now uses single-command invocation instead of an interactive shell. All commands work the same but are invoked directly (e.g. `catladder project-namespace dev:web`) rather than from within a REPL. Interactive prompts still work for missing inputs.

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>

# [3.48.0](https://git.panter.ch/catladder/catladder/compare/v3.47.1...v3.48.0) (2026-05-18)


### Features

* allow build command to be [secure] or null ([017d962](https://git.panter.ch/catladder/catladder/commit/017d96256d9f41d016999346aaf3e889edb21a09))

## [3.47.1](https://git.panter.ch/catladder/catladder/compare/v3.47.0...v3.47.1) (2026-05-12)


### Bug Fixes

* pin mcp-gitlab to v2.1.10 for work items support ([78af8dd](https://git.panter.ch/catladder/catladder/commit/78af8dd204022da19bab6ca9e15ac9c4d5c0c565))

# [3.47.0](https://git.panter.ch/catladder/catladder/compare/v3.46.2...v3.47.0) (2026-05-12)


### Features

* update claude code to 2.1.139 ([798796f](https://git.panter.ch/catladder/catladder/commit/798796f5f4e6b9b0156071e6b7b3f4e64b5eee2b))

## [3.46.2](https://git.panter.ch/catladder/catladder/compare/v3.46.1...v3.46.2) (2026-04-21)


### Bug Fixes

* inline INLINE_PIPELINE_IMAGE_TAG so that it uses the correct image of that version ([8814f0c](https://git.panter.ch/catladder/catladder/commit/8814f0c20768ac1524f16569c1d99e7566fcc306))

## [3.46.1](https://git.panter.ch/catladder/catladder/compare/v3.46.0...v3.46.1) (2026-04-21)

# [3.46.0](https://git.panter.ch/catladder/catladder/compare/v3.45.0...v3.46.0) (2026-04-20)


### Features

* **meteor:** support yarn 2+  for build scripts in meteor dockerfile ([b84a56a](https://git.panter.ch/catladder/catladder/commit/b84a56aa024aace284a716d51bdc408c2ce50d51))

# [3.45.0](https://git.panter.ch/catladder/catladder/compare/v3.44.0...v3.45.0) (2026-04-19)


### Features

* do not install meteor prod shell ([9568b1f](https://git.panter.ch/catladder/catladder/commit/9568b1fda38ba9593234d54523d5f09b9134e4be))

# [3.44.0](https://git.panter.ch/catladder/catladder/compare/v3.43.0...v3.44.0) (2026-04-14)


### Features

* no longer install healthcheck package in meteor build ([a5fa431](https://git.panter.ch/catladder/catladder/commit/a5fa4316287721eb476a240fd285bada891902a7))

# [3.43.0](https://git.panter.ch/catladder/catladder/compare/v3.42.1...v3.43.0) (2026-03-30)


### Features

* add Cloud Run worker pool support ([a9a7973](https://git.panter.ch/catladder/catladder/commit/a9a7973975cd162f1c47f51233a9c78049ab544d))

## [3.42.1](https://git.panter.ch/catladder/catladder/compare/v3.42.0...v3.42.1) (2026-03-20)


### Bug Fixes

* audit command broken in yarn 2+ ([44c3ecb](https://git.panter.ch/catladder/catladder/commit/44c3ecb9dbb46d2614e5a9b13f89cb88453c4481))

# [3.42.0](https://git.panter.ch/catladder/catladder/compare/v3.41.0...v3.42.0) (2026-03-19)


### Features

* update claude-code version ([317afa1](https://git.panter.ch/catladder/catladder/commit/317afa1fcc2d4b282f432dd0c6102aa6dd76f893))

# [3.41.0](https://git.panter.ch/catladder/catladder/compare/v3.40.1...v3.41.0) (2026-03-19)


### Features

* remove sbom ([a1bd384](https://git.panter.ch/catladder/catladder/commit/a1bd384a0b3e2ce7ebf984edf78bc2283ac68f3d))

## [3.40.1](https://git.panter.ch/catladder/catladder/compare/v3.40.0...v3.40.1) (2026-03-10)


### Bug Fixes

* **rails:** configure google as docker mirror to avoid rate limits ([339b48f](https://git.panter.ch/catladder/catladder/commit/339b48ff4368d1fb1665556c75d6238182712616))

# [3.40.0](https://git.panter.ch/catladder/catladder/compare/v3.39.1...v3.40.0) (2026-03-03)


### Features

* allow failure configurable ([84a02ce](https://git.panter.ch/catladder/catladder/commit/84a02ce491543bb633e73f638cb1751db39332d5))

## [3.39.1](https://git.panter.ch/catladder/catladder/compare/v3.39.0...v3.39.1) (2026-02-26)


### Bug Fixes

* execute uses key on post/pre deploy/stop for job name instead of job ([23485ed](https://git.panter.ch/catladder/catladder/commit/23485eda746e0b6f09c7f2e1796c677f1b744da1))

# [3.39.0](https://git.panter.ch/catladder/catladder/compare/v3.38.0...v3.39.0) (2026-02-23)


### Features

* **cli:** show alert icon on prod environments in restore-db target list ([fae18d6](https://git.panter.ch/catladder/catladder/commit/fae18d6912aabfde70dd745059e7eb93e5672d74))

# [3.38.0](https://git.panter.ch/catladder/catladder/compare/v3.37.0...v3.38.0) (2026-02-23)


### Features

* **cli:** filter restore-db choices to cloudsql-enabled envs ([fa0b08b](https://git.panter.ch/catladder/catladder/commit/fa0b08b60f963a0584e5b92c51067313049596e6))

# [3.37.0](https://git.panter.ch/catladder/catladder/compare/v3.36.1...v3.37.0) (2026-02-20)


### Features

* **cloudrun:** add session affinity to cloud run service ([3d6f804](https://git.panter.ch/catladder/catladder/commit/3d6f8045f9c32e2af9333635475af2cbcdcf3b51))

## [3.36.1](https://git.panter.ch/catladder/catladder/compare/v3.36.0...v3.36.1) (2026-02-10)


### Bug Fixes

* do not stop on hotfix branches ([f2af97c](https://git.panter.ch/catladder/catladder/commit/f2af97c3c250d01d46e3266d104691752ba1453b))

# [3.36.0](https://git.panter.ch/catladder/catladder/compare/v3.35.0...v3.36.0) (2026-01-30)


### Features

* do not wait for build when build is disabled ([0eaf2ef](https://git.panter.ch/catladder/catladder/commit/0eaf2efe9d91eb8852b513fd6925ca5e429b1521))

# [3.35.0](https://git.panter.ch/catladder/catladder/compare/v3.34.2...v3.35.0) (2026-01-22)


### Features

* **cli:** support postgresql:// schema for cloud-sql-restore-db command ([4a04eb1](https://git.panter.ch/catladder/catladder/commit/4a04eb13361155587495f4b47b486ecbc49442ae))

## [3.34.2](https://git.panter.ch/catladder/catladder/compare/v3.34.1...v3.34.2) (2026-01-10)


### Performance Improvements

* cache install-state.gz for yarn berry ([1f9c012](https://git.panter.ch/catladder/catladder/commit/1f9c0121ccb76316b23896ab9d583bfd1f177652))

## [3.34.1](https://git.panter.ch/catladder/catladder/compare/v3.34.0...v3.34.1) (2026-01-10)

# [3.34.0](https://git.panter.ch/catladder/catladder/compare/v3.33.0...v3.34.0) (2026-01-10)


### Features

* always retry twice by default ([1303b0e](https://git.panter.ch/catladder/catladder/commit/1303b0e99a8c0c4dd353b911030f85ef044eb723))

# [3.33.0](https://git.panter.ch/catladder/catladder/compare/v3.32.1...v3.33.0) (2026-01-09)


### Features

* **catenv:** verbose mode and disable local ports ([71fce7b](https://git.panter.ch/catladder/catladder/commit/71fce7b1ccab8bc31f6c7b327598bceb32621f19))

## [3.32.1](https://git.panter.ch/catladder/catladder/compare/v3.32.0...v3.32.1) (2026-01-05)


### Bug Fixes

* avoid duplicate paths in artifacts exclude ([62f57d7](https://git.panter.ch/catladder/catladder/commit/62f57d7ff49a91ec107ee3ea84c9162b157d2b1b))

# [3.32.0](https://git.panter.ch/catladder/catladder/compare/v3.31.0...v3.32.0) (2025-12-30)


### Features

* custom docker file content ([db41b6d](https://git.panter.ch/catladder/catladder/commit/db41b6d1f4097f78bea0f71b2d3a7cc805cd2029))

# [3.31.0](https://git.panter.ch/catladder/catladder/compare/v3.30.5...v3.31.0) (2025-12-29)


### Bug Fixes

* remove log ([aed4d64](https://git.panter.ch/catladder/catladder/commit/aed4d64e6d4661da30a5342cfeaf9e065bb023cc))


### Features

* enable to set runner variables for test and lint job separately ([7beb484](https://git.panter.ch/catladder/catladder/commit/7beb484089cc17c54376154fa564fa1203ed8cad))
* update tsx and buid tools ([6b9107c](https://git.panter.ch/catladder/catladder/commit/6b9107c540814a636b74da145ee617b81aeddac6))

## [3.30.5](https://git.panter.ch/catladder/catladder/compare/v3.30.4...v3.30.5) (2025-12-12)


### Bug Fixes

* **pipeline:** ensure hint about expiring token is always shown in job log ([4891a63](https://git.panter.ch/catladder/catladder/commit/4891a63e6b5171f2ea40e51e34713e48f0f7b86c))

## [3.30.4](https://git.panter.ch/catladder/catladder/compare/v3.30.3...v3.30.4) (2025-12-08)


### Bug Fixes

* **kube:** mongodb image registry and repository no longer available ([d958dee](https://git.panter.ch/catladder/catladder/commit/d958deea195851051ae54842747e5c45a6fb80e0))

## [3.30.3](https://git.panter.ch/catladder/catladder/compare/v3.30.2...v3.30.3) (2025-11-17)


### Bug Fixes

* **cli:** cloud sql restore fails if password contains special characters ([2641fe2](https://git.panter.ch/catladder/catladder/commit/2641fe28e17affac7d76a8a277a65bb499b62e95))

## [3.30.2](https://git.panter.ch/catladder/catladder/compare/v3.30.1...v3.30.2) (2025-11-07)

## [3.30.1](https://git.panter.ch/catladder/catladder/compare/v3.30.0...v3.30.1) (2025-11-07)

# [3.30.0](https://git.panter.ch/catladder/catladder/compare/v3.29.1...v3.30.0) (2025-11-07)


### Features

* **cloud-run:** add support for executing scripts on deploy ([b384766](https://git.panter.ch/catladder/catladder/commit/b3847666ab64589cb25bb7f75e48991ce53ac1f8))
* **cloud-run:** add support for executing scripts on deploy stop ([10fc114](https://git.panter.ch/catladder/catladder/commit/10fc114ca7597d258950b085565ba49ee2dc3f2a))

## [3.29.1](https://git.panter.ch/catladder/catladder/compare/v3.29.0...v3.29.1) (2025-10-28)

# [3.29.0](https://git.panter.ch/catladder/catladder/compare/v3.28.0...v3.29.0) (2025-10-27)


### Features

* **node workspace:** allow to set docker defaults (currently only yarnRebuildEnabled) ([048d386](https://git.panter.ch/catladder/catladder/commit/048d386b97dda37df58dede088a9db2e6b187107))

# [3.28.0](https://git.panter.ch/catladder/catladder/compare/v3.27.0...v3.28.0) (2025-10-24)


### Features

* allow to disable yarn rebuild in docker ([cda13e0](https://git.panter.ch/catladder/catladder/commit/cda13e033c8dc76f898e4e553b296cdd666484e9))

# [3.27.0](https://git.panter.ch/catladder/catladder/compare/v3.26.0...v3.27.0) (2025-10-24)


### Features

* **yarn:** set inline builds to true by default ([ee0fff9](https://git.panter.ch/catladder/catladder/commit/ee0fff9fc9c1c9c32879aa95f10ac7ec734ab341))

# [3.26.0](https://git.panter.ch/catladder/catladder/compare/v3.25.0...v3.26.0) (2025-10-20)


### Features

* add cache fallback for mr ([9b62fbb](https://git.panter.ch/catladder/catladder/commit/9b62fbb1c5811b4ad3a84f42b89efbfe7c62ddbd))
* remove envMode none ([f765c1a](https://git.panter.ch/catladder/catladder/commit/f765c1ae770897679604f1ce071b3aac29c5cb37))

# [3.25.0](https://git.panter.ch/catladder/catladder/compare/v3.24.0...v3.25.0) (2025-10-09)


### Features

* exclude .next/cache/**/* from artifacts by default ([49cf4dd](https://git.panter.ch/catladder/catladder/commit/49cf4dd9fbac2df248966454d0a8cd6e33351792))

# [3.24.0](https://git.panter.ch/catladder/catladder/compare/v3.23.1...v3.24.0) (2025-10-09)


### Features

* allow to exclude artifacts paths ([6545ebf](https://git.panter.ch/catladder/catladder/commit/6545ebf1dd6a4e51bdd7fabf9b369b2f9f951134))

## [3.23.1](https://git.panter.ch/catladder/catladder/compare/v3.23.0...v3.23.1) (2025-10-02)


### Bug Fixes

* pipeline on main would not run if commit message is too long ([fb266e7](https://git.panter.ch/catladder/catladder/commit/fb266e7fe14655caed1572a1ea8d986fd7ae9561))

# [3.23.0](https://git.panter.ch/catladder/catladder/compare/v3.22.3...v3.23.0) (2025-09-22)


### Features

* **agent:** readd more payload fields to the webhook ([2341ccb](https://git.panter.ch/catladder/catladder/commit/2341ccb797191efb9696a7e078febd74d8d26fbb))

## [3.22.3](https://git.panter.ch/catladder/catladder/compare/v3.22.2...v3.22.3) (2025-09-22)

## [3.22.2](https://git.panter.ch/catladder/catladder/compare/v3.22.1...v3.22.2) (2025-09-18)

## [3.22.1](https://git.panter.ch/catladder/catladder/compare/v3.22.0...v3.22.1) (2025-09-18)

# [3.22.0](https://git.panter.ch/catladder/catladder/compare/v3.21.1...v3.22.0) (2025-09-18)


### Features

* improve pipeline labels ([6a8b606](https://git.panter.ch/catladder/catladder/commit/6a8b606feca6d8225c7153c48a55a633f0d16ea2))

## [3.21.1](https://git.panter.ch/catladder/catladder/compare/v3.21.0...v3.21.1) (2025-09-18)

# [3.21.0](https://git.panter.ch/catladder/catladder/compare/v3.20.2...v3.21.0) (2025-09-18)


### Features

* introduce hooks to transform yaml ([16d091c](https://git.panter.ch/catladder/catladder/commit/16d091cbfbeb7d2b54ae66df6ad267bf48eb09b6))

## [3.20.2](https://git.panter.ch/catladder/catladder/compare/v3.20.1...v3.20.2) (2025-09-17)

## [3.20.1](https://git.panter.ch/catladder/catladder/compare/v3.20.0...v3.20.1) (2025-09-17)


### Bug Fixes

* review job blocks pipeline ([0bed496](https://git.panter.ch/catladder/catladder/commit/0bed496dc72e6ee456bb1b2ffba05700ee1a1dcf))

# [3.20.0](https://git.panter.ch/catladder/catladder/compare/v3.19.0...v3.20.0) (2025-09-17)


### Features

* allow automatic releases on main branch ([36cd2ea](https://git.panter.ch/catladder/catladder/commit/36cd2ea8561bb904b3e916a50c383d401df5199d))

# [3.19.0](https://git.panter.ch/catladder/catladder/compare/v3.18.0...v3.19.0) (2025-09-17)


### Features

* you can now transform files before they are written ([0b5c90c](https://git.panter.ch/catladder/catladder/commit/0b5c90c3e530e4916e2eeb2b8200fc116c66b491))

# [3.18.0](https://git.panter.ch/catladder/catladder/compare/v3.17.1...v3.18.0) (2025-09-17)


### Features

* **cli:** setup base setup  before components ([4d1a3af](https://git.panter.ch/catladder/catladder/commit/4d1a3af5f12d1260c61ad0f058e6fa3e3bd1cc23))

## [3.17.1](https://git.panter.ch/catladder/catladder/compare/v3.17.0...v3.17.1) (2025-09-17)


### Bug Fixes

* **agent:** small improvement ([18bd451](https://git.panter.ch/catladder/catladder/commit/18bd4513f1d72c10a20a9379aaf8bd096781eca3))

# [3.17.0](https://git.panter.ch/catladder/catladder/compare/v3.16.1...v3.17.0) (2025-09-16)


### Bug Fixes

* **agent:** allow all bash ([124a457](https://git.panter.ch/catladder/catladder/commit/124a4578c497481b90605a1d277b9892accce0ae))


### Features

* **agent:** improve prompt and permissions ([db6ec1e](https://git.panter.ch/catladder/catladder/commit/db6ec1ef87456642359f325085775b45b07ffc1e))

## [3.16.1](https://git.panter.ch/catladder/catladder/compare/v3.16.0...v3.16.1) (2025-09-15)


### Bug Fixes

* reduce risk of double quotes in gitlab webhooks ([b67a4ad](https://git.panter.ch/catladder/catladder/commit/b67a4ad49416c7f91578941e303cdceabe78bc8f))

# [3.16.0](https://git.panter.ch/catladder/catladder/compare/v3.15.1...v3.16.0) (2025-09-15)


### Bug Fixes

* **agent:** asking the agent to review does not properly try to trigger the review job if available ([ee4d2a9](https://git.panter.ch/catladder/catladder/commit/ee4d2a943f86980301ed02273b625e2728325d1b))
* **agent:** don't try to retry jobs ([e36f3c6](https://git.panter.ch/catladder/catladder/commit/e36f3c6878283ccbcdb6fdaaaa6ebbdb5c897ee0))
* **agent:** webhook does not work if not main branch ([4fc3c2e](https://git.panter.ch/catladder/catladder/commit/4fc3c2ec2a8e8d6b3577570ea182be408ea0fe3c))


### Features

* **agent:** improve message discussion handling ([aafb3c3](https://git.panter.ch/catladder/catladder/commit/aafb3c3b74cd6611bfb76bac276e3a1ae22ac936))

## [3.15.1](https://git.panter.ch/catladder/catladder/compare/v3.15.0...v3.15.1) (2025-09-14)

# [3.15.0](https://git.panter.ch/catladder/catladder/compare/v3.14.1...v3.15.0) (2025-09-14)


### Features

* **agent:** reviewer looks at pipeline state ([7d4f1d8](https://git.panter.ch/catladder/catladder/commit/7d4f1d8843b3eee6e26d1e3d386ea34e8368df46))
* **agent:** several improvements ([76f21f2](https://git.panter.ch/catladder/catladder/commit/76f21f2008bf702c0a09e92220a810edc120ccbe))

## [3.14.1](https://git.panter.ch/catladder/catladder/compare/v3.14.0...v3.14.1) (2025-09-13)


### Bug Fixes

* agent broken ([a99d800](https://git.panter.ch/catladder/catladder/commit/a99d80006b0542e7f0af8f7a6d7f8cd0d8b93e83))
* **agent:** not looking at pipeline state ([6131a0e](https://git.panter.ch/catladder/catladder/commit/6131a0e3ae675827979aeb5a06de4e2f705b4d4c))

# [3.14.0](https://git.panter.ch/catladder/catladder/compare/v3.13.1...v3.14.0) (2025-09-13)


### Features

* claude code (experimental) ([f29db9e](https://git.panter.ch/catladder/catladder/commit/f29db9e2f363d54bc52154c007d5b25951020d0b))

## [3.13.1](https://git.panter.ch/catladder/catladder/compare/v3.13.0...v3.13.1) (2025-09-13)


### Bug Fixes

* main main in pipeline name is redundant ([4077661](https://git.panter.ch/catladder/catladder/commit/4077661b0fee29c01e1a017ab33481eeff38c783))

# [3.13.0](https://git.panter.ch/catladder/catladder/compare/v3.12.5...v3.13.0) (2025-09-13)


### Features

* custom pipeline name ([5bdbbbe](https://git.panter.ch/catladder/catladder/commit/5bdbbbe0655f5ba589dd7c1879b56d2341cec568))

## [3.12.5](https://git.panter.ch/catladder/catladder/compare/v3.12.4...v3.12.5) (2025-09-04)

## [3.12.4](https://git.panter.ch/catladder/catladder/compare/v3.12.3...v3.12.4) (2025-08-11)

## [3.12.3](https://git.panter.ch/catladder/catladder/compare/v3.12.2...v3.12.3) (2025-08-05)


### Bug Fixes

* deploy fails when new scheduler name is prefix from existing scheduler name ([727a25e](https://git.panter.ch/catladder/catladder/commit/727a25ee536ef991c58cf5ec23bb1530366a994b))

## [3.12.2](https://git.panter.ch/catladder/catladder/compare/v3.12.1...v3.12.2) (2025-08-05)


### Bug Fixes

* don't set job trigger url variable for disabled jobs ([fdfc56f](https://git.panter.ch/catladder/catladder/commit/fdfc56f5f878e5f534f9ab3bab83e5025857e7e0))

## [3.12.1](https://git.panter.ch/catladder/catladder/compare/v3.12.0...v3.12.1) (2025-08-02)

# [3.12.0](https://git.panter.ch/catladder/catladder/compare/v3.11.2...v3.12.0) (2025-07-18)


### Features

* cleanup is allowed to fail ([a70829d](https://git.panter.ch/catladder/catladder/commit/a70829d862fe39dfe73750e466257cfe7e390246))

## [3.11.2](https://git.panter.ch/catladder/catladder/compare/v3.11.1...v3.11.2) (2025-06-30)

## [3.11.1](https://git.panter.ch/catladder/catladder/compare/v3.11.0...v3.11.1) (2025-06-26)

# [3.11.0](https://git.panter.ch/catladder/catladder/compare/v3.10.1...v3.11.0) (2025-05-28)


### Features

* support disabling additional services on envs ([adecb28](https://git.panter.ch/catladder/catladder/commit/adecb282a6a662d99dd7ee43139b754f85fc8d4b))

## [3.10.1](https://git.panter.ch/catladder/catladder/compare/v3.10.0...v3.10.1) (2025-03-04)

# [3.10.0](https://git.panter.ch/catladder/catladder/compare/v3.9.3...v3.10.0) (2025-03-04)


### Features

* add example for cloud run with multiple dbs or referencing database-url from another component ([1befbbe](https://git.panter.ch/catladder/catladder/commit/1befbbee64542c73602957888551c57a47af59f4))

## [3.9.3](https://git.panter.ch/catladder/catladder/compare/v3.9.2...v3.9.3) (2025-02-17)


### Bug Fixes

* **rails:** prepare test db without any seeds ([f6857d3](https://git.panter.ch/catladder/catladder/commit/f6857d3ab80b1f422b75b83a75054122c2a9fa27))

## [3.9.2](https://git.panter.ch/catladder/catladder/compare/v3.9.1...v3.9.2) (2025-02-17)


### Bug Fixes

* **rails:** ensure assets are ready for test job ([13602ca](https://git.panter.ch/catladder/catladder/commit/13602ca4529c317cf7b87cbaf4efb1b2b1a947d0))

## [3.9.1](https://git.panter.ch/catladder/catladder/compare/v3.9.0...v3.9.1) (2025-02-13)

# [3.9.0](https://git.panter.ch/catladder/catladder/compare/v3.8.10...v3.9.0) (2025-02-13)


### Features

* **rails:** run postgresql db service for test job ([281aa9d](https://git.panter.ch/catladder/catladder/commit/281aa9d456988df09779267ead8d4417b33ba841))

## [3.8.10](https://git.panter.ch/catladder/catladder/compare/v3.8.9...v3.8.10) (2025-02-12)

## [3.8.9](https://git.panter.ch/catladder/catladder/compare/v3.8.8...v3.8.9) (2025-02-06)


### Bug Fixes

* **semantic-release:** pin exec to v6 for v19 compatability ([1f24e49](https://git.panter.ch/catladder/catladder/commit/1f24e49f251d736637ca5d6fb6b78dabbeec907f))

## [3.8.8](https://git.panter.ch/catladder/catladder/compare/v3.8.7...v3.8.8) (2025-02-01)


### Bug Fixes

* **rails:** use default container image entrypoint ([6a3a072](https://git.panter.ch/catladder/catladder/commit/6a3a072335a9997a88350a1ad2e4ca8c2b201e04))

## [3.8.7](https://git.panter.ch/catladder/catladder/compare/v3.8.6...v3.8.7) (2025-01-31)

## [3.8.6](https://git.panter.ch/catladder/catladder/compare/v3.8.5...v3.8.6) (2025-01-27)

## [3.8.5](https://git.panter.ch/catladder/catladder/compare/v3.8.4...v3.8.5) (2025-01-27)


### Bug Fixes

* **sbom:** unset default image entrypoint for docker executor runners ([f7bb634](https://git.panter.ch/catladder/catladder/commit/f7bb634c8dedf7b4d8643c3d70755c1211c249f9))

## [3.8.4](https://git.panter.ch/catladder/catladder/compare/v3.8.3...v3.8.4) (2025-01-27)


### Bug Fixes

* **docker:** set build host to service name for docker executor compatability ([07e1543](https://git.panter.ch/catladder/catladder/commit/07e1543a56cd80ee9aa0154b3645c04ec6ca667b))

## [3.8.3](https://git.panter.ch/catladder/catladder/compare/v3.8.2...v3.8.3) (2025-01-24)


### Bug Fixes

* **docs:** fix docs build ([55bf5d6](https://git.panter.ch/catladder/catladder/commit/55bf5d635e9ff82c7a7508a9d7157d33dbe47230))

## [3.8.2](https://git.panter.ch/catladder/catladder/compare/v3.8.1...v3.8.2) (2025-01-24)

## [3.8.1](https://git.panter.ch/catladder/catladder/compare/v3.8.0...v3.8.1) (2025-01-23)

# [3.8.0](https://git.panter.ch/catladder/catladder/compare/v3.7.0...v3.8.0) (2025-01-21)


### Features

* **cloud-run:** add support for health check ([7219b03](https://git.panter.ch/catladder/catladder/commit/7219b03feaeae5970244517b03e46302a07a2898))

# [3.7.0](https://git.panter.ch/catladder/catladder/compare/v3.6.0...v3.7.0) (2025-01-10)


### Features

* allow to disable build ([3c734de](https://git.panter.ch/catladder/catladder/commit/3c734de54346280227853bb80670f0ed63d13bd2))
* **cloud-run:** allow to specify args and image on service ([ffb3375](https://git.panter.ch/catladder/catladder/commit/ffb3375e698aa5037a1feb4e6627211805a61cfc))

# [3.6.0](https://git.panter.ch/catladder/catladder/compare/v3.5.0...v3.6.0) (2025-01-10)


### Features

* **cloud-run:** add support for GPU in cloud run ([864c4fe](https://git.panter.ch/catladder/catladder/commit/864c4fe3a5924870eb95b4c72c5d1fc19ba971a7))

# [3.5.0](https://git.panter.ch/catladder/catladder/compare/v3.4.0...v3.5.0) (2025-01-07)


### Features

* **runner-images:** add node 22 and remove node 10 from jobs-default image ([0ce5cb2](https://git.panter.ch/catladder/catladder/commit/0ce5cb2ffd29e95d4c5a27b328a5eda2f68a61e9))

# [3.4.0](https://git.panter.ch/catladder/catladder/compare/v3.3.0...v3.4.0) (2024-12-23)


### Features

* **cli:** add optional component filter to projectSetup ([a31b7e8](https://git.panter.ch/catladder/catladder/commit/a31b7e826bda9dcad8f8b4f5ababdae6a0d8997f))

# [3.3.0](https://git.panter.ch/catladder/catladder/compare/v3.2.1...v3.3.0) (2024-12-23)


### Features

* don't ask for config secrets in project-setup ([e889391](https://git.panter.ch/catladder/catladder/commit/e8893919bd625e1f479f81f807d755e62f5c5983))

## [3.2.1](https://git.panter.ch/catladder/catladder/compare/v3.2.0...v3.2.1) (2024-12-10)


### Bug Fixes

* **gcloud:** project-setup throws error on newer glcoud versions ([840038c](https://git.panter.ch/catladder/catladder/commit/840038cfd8bca9a4dc4d4abb2f35774f26231aaf))

# [3.2.0](https://git.panter.ch/catladder/catladder/compare/v3.1.1...v3.2.0) (2024-12-09)


### Features

* **cloud-sql-proxy:** log errors better to user ([eb79b9b](https://git.panter.ch/catladder/catladder/commit/eb79b9b11780b823c6aa80c173f6a05b80096596))
* **loging:** fix missing types on logError and add more convenience ([9f89d4a](https://git.panter.ch/catladder/catladder/commit/9f89d4ae2c6ccd86aa8bbbafa2f5289385da3be3))

## [3.1.1](https://git.panter.ch/catladder/catladder/compare/v3.1.0...v3.1.1) (2024-12-09)


### Bug Fixes

* customJobs config that takes a function breaks catenv ([ccd87a9](https://git.panter.ch/catladder/catladder/commit/ccd87a98e173adedb03dc1758892e3cd7e32c624))

# [3.1.0](https://git.panter.ch/catladder/catladder/compare/v3.0.0...v3.1.0) (2024-11-15)


### Features

* **cloud run:** jobs can have maxRetries ([ddb8b24](https://git.panter.ch/catladder/catladder/commit/ddb8b249d8932c7bc299432d38c7efad7597d404))

# [3.0.0](https://git.panter.ch/catladder/catladder/compare/v2.10.3...v3.0.0) (2024-11-14)


### Features

* custom env configs no longer merge arrays, but now optionally allow to specify an array ([4188853](https://git.panter.ch/catladder/catladder/commit/4188853efaffae86da1be32d6479b8c2ff93c53b))


### BREAKING CHANGES

* custom env configs no longer merge arrays, but now optionally allow to specify an array

Background:

custom env config was merged with merging arrays as well.
this was mainly done because you sometimes add additional secrets to some envs (e.g. local or review).

however in some other cases, merging arrays was very unexpected and caused issues.
indeed we had even an example that showed this issue (custom-deploy).

the solution is to no longer merge arrays, but provide a new way of doing that.
the new way is to optionally allow that the value can be a function that takes the original value and returns the new value.

## [2.10.3](https://git.panter.ch/catladder/catladder/compare/v2.10.2...v2.10.3) (2024-11-14)

## [2.10.2](https://git.panter.ch/catladder/catladder/compare/v2.10.1...v2.10.2) (2024-11-14)

## [2.10.1](https://git.panter.ch/catladder/catladder/compare/v2.10.0...v2.10.1) (2024-11-11)


### Bug Fixes

* **catenv printVariables:** print variables (dotEnv: [secure]) breaks json strings ([ca4b855](https://git.panter.ch/catladder/catladder/commit/ca4b8550485f329bf8af1261659efab8437a9926))

# [2.10.0](https://git.panter.ch/catladder/catladder/compare/v2.9.3...v2.10.0) (2024-11-11)


### Features

* **cloud-run:** new job executions ([c5bbedc](https://git.panter.ch/catladder/catladder/commit/c5bbedc628a25d96a142899a727b346dde70256a))

## [2.9.3](https://git.panter.ch/catladder/catladder/compare/v2.9.2...v2.9.3) (2024-11-04)

## [2.9.2](https://git.panter.ch/catladder/catladder/compare/v2.9.1...v2.9.2) (2024-11-01)

## [2.9.1](https://git.panter.ch/catladder/catladder/compare/v2.9.0...v2.9.1) (2024-10-31)


### Bug Fixes

* **cli:** config move does not remove legacy config file from ~/.catladder ([bf01264](https://git.panter.ch/catladder/catladder/commit/bf0126448679c79f13355ba0dada3a17549fd7d7))

# [2.9.0](https://git.panter.ch/catladder/catladder/compare/v2.8.0...v2.9.0) (2024-10-18)


### Features

* **yarn-updates:** globals ([4b12a1b](https://git.panter.ch/catladder/catladder/commit/4b12a1b7f063fca15b8db23478433e6f171d6533))

# [2.8.0](https://git.panter.ch/catladder/catladder/compare/v2.7.8...v2.8.0) (2024-10-18)


### Features

* update nvm ([9bd74b3](https://git.panter.ch/catladder/catladder/commit/9bd74b3425a883ea6c09308aa18a440756be3cf6))

## [2.7.8](https://git.panter.ch/catladder/catladder/compare/v2.7.7...v2.7.8) (2024-10-18)


### Performance Improvements

* memoizee package manager function ([626db6d](https://git.panter.ch/catladder/catladder/commit/626db6d9fe0661b4fd7acfc4f1e3e02e3d6e8b8b))

## [2.7.7](https://git.panter.ch/catladder/catladder/compare/v2.7.6...v2.7.7) (2024-10-15)


### Bug Fixes

* **cli:** chmod the pref file not the folder ([5f0f33e](https://git.panter.ch/catladder/catladder/commit/5f0f33efb109b1516b62ae52f3c2fac02b9493ea))

## [2.7.6](https://git.panter.ch/catladder/catladder/compare/v2.7.5...v2.7.6) (2024-10-07)


### Bug Fixes

* **pipeline:** allow custom jobs with env mode none on tagged pipelines ([33040db](https://git.panter.ch/catladder/catladder/commit/33040dbec39f51c8dab82a4586181ab82a39b6e6))

## [2.7.5](https://git.panter.ch/catladder/catladder/compare/v2.7.4...v2.7.5) (2024-10-03)


### Bug Fixes

* fix redirect to gitlab's user settings page for creating PAT ([715d131](https://git.panter.ch/catladder/catladder/commit/715d13177e5d9dbaed0d77c3148fa4f15f29d279))

## [2.7.4](https://git.panter.ch/catladder/catladder/compare/v2.7.3...v2.7.4) (2024-10-02)


### Bug Fixes

* **cli:** preferences file move not working properly ([430e412](https://git.panter.ch/catladder/catladder/commit/430e4128a77862005fc599cd9fe21f63a807d4e0))

## [2.7.3](https://git.panter.ch/catladder/catladder/compare/v2.7.2...v2.7.3) (2024-10-01)

## [2.7.2](https://git.panter.ch/catladder/catladder/compare/v2.7.1...v2.7.2) (2024-10-01)

## [2.7.1](https://git.panter.ch/catladder/catladder/compare/v2.7.0...v2.7.1) (2024-10-01)

# [2.7.0](https://git.panter.ch/catladder/catladder/compare/v2.6.3...v2.7.0) (2024-10-01)


### Features

* **cloud run:** jobs can have network settings ([daaec75](https://git.panter.ch/catladder/catladder/commit/daaec7559d9ee73ab3536199c3fcaa3d5e2c64bd))

## [2.6.3](https://git.panter.ch/catladder/catladder/compare/v2.6.2...v2.6.3) (2024-09-16)


### Bug Fixes

* **cli:** git config get breaking change fails on older git vesions ([c2f81f5](https://git.panter.ch/catladder/catladder/commit/c2f81f59e82721db94cb312e4041574f313bffd1))

## [2.6.2](https://git.panter.ch/catladder/catladder/compare/v2.6.1...v2.6.2) (2024-09-15)


### Bug Fixes

* **cli:** preferences missing change of new write path ([bcd7ed7](https://git.panter.ch/catladder/catladder/commit/bcd7ed75b3a5ed6f650799ab8de2367e9b6f1970))

## [2.6.1](https://git.panter.ch/catladder/catladder/compare/v2.6.0...v2.6.1) (2024-09-15)

# [2.6.0](https://git.panter.ch/catladder/catladder/compare/v2.5.0...v2.6.0) (2024-09-10)


### Features

* **doGitlabRequest:** use git remote hostname instead of git.panter.ch ([1a1ec6a](https://git.panter.ch/catladder/catladder/commit/1a1ec6a5a1a20256b509c969d96f75efaf8200e9))
* **gitProjectInformation:** function to get basic project information from git ([bbe562c](https://git.panter.ch/catladder/catladder/commit/bbe562c82cb6cd2212042029fc0ecfd207c1e107))
* **setupGitlabToken:** open page no longer uses hard coded git.panter.ch hostname ([8ec1b61](https://git.panter.ch/catladder/catladder/commit/8ec1b61a410c0ded40b095d9e7e1c40634e7a52a))

# [2.5.0](https://git.panter.ch/catladder/catladder/compare/v2.4.0...v2.5.0) (2024-09-10)


### Features

* **docs:** add local search in docusaurus ([e792d83](https://git.panter.ch/catladder/catladder/commit/e792d83e6bd10710c35073a0266752b9ccac1953))

# [2.4.0](https://git.panter.ch/catladder/catladder/compare/v2.3.0...v2.4.0) (2024-09-06)


### Features

* **cloud run:** allow to wait for completion for pre/post deploy jobs ([46d37e5](https://git.panter.ch/catladder/catladder/commit/46d37e54aa89a7c069de4af45f9079f0c96202e2))

# [2.3.0](https://git.panter.ch/catladder/catladder/compare/v2.2.4...v2.3.0) (2024-09-05)


### Bug Fixes

* **pipeline:** create gitlab environment when there is no stop job ([cb17404](https://git.panter.ch/catladder/catladder/commit/cb1740485b9c68b971a8f5ede4a71fd879e73d34))
* **pipeline:** only set url on jobs starting a gitlab environment ([6197615](https://git.panter.ch/catladder/catladder/commit/619761512892cb2cec771b086a594e809cba26d9))


### Features

* **pipeline:** dynamic urls in custom deployments ([b22c51b](https://git.panter.ch/catladder/catladder/commit/b22c51b5a95c9c7b728a7e53391d92c87e509007))

## [2.2.4](https://git.panter.ch/catladder/catladder/compare/v2.2.3...v2.2.4) (2024-09-05)

## [2.2.3](https://git.panter.ch/catladder/catladder/compare/v2.2.2...v2.2.3) (2024-09-03)

## [2.2.2](https://git.panter.ch/catladder/catladder/compare/v2.2.1...v2.2.2) (2024-09-03)

## [2.2.1](https://git.panter.ch/catladder/catladder/compare/v2.2.0...v2.2.1) (2024-09-03)


### Bug Fixes

* don't fail when catladder generated folder does not exist ([4a74b6c](https://git.panter.ch/catladder/catladder/commit/4a74b6cbbd2e284c66f417b527e1a0717e4d9bf5))

# [2.2.0](https://git.panter.ch/catladder/catladder/compare/v2.1.0...v2.2.0) (2024-09-03)


### Features

* **gitlab:** create multiple gitlab includes ([3df5566](https://git.panter.ch/catladder/catladder/commit/3df5566dbe57d61f10518718b2391fe00003c2c2))

# [2.1.0](https://git.panter.ch/catladder/catladder/compare/v2.0.5...v2.1.0) (2024-09-03)


### Bug Fixes

* **catenv:** broken pipeline type argument breaks build ([4c89910](https://git.panter.ch/catladder/catladder/commit/4c89910990cd8bca5e4e3d1977823811075d516f))


### Features

* **updates:** all packages where no breaking changes are expected ([7d749f5](https://git.panter.ch/catladder/catladder/commit/7d749f5dab9f9ee308364e1a62941670ac2da547))

## [2.0.5](https://git.panter.ch/catladder/catladder/compare/v2.0.4...v2.0.5) (2024-09-02)


### Bug Fixes

* **cloud run:** add volumes when creating tasks ([20c54c1](https://git.panter.ch/catladder/catladder/commit/20c54c168d2aba41d3e86b9685523bc070094057))

## [2.0.4](https://git.panter.ch/catladder/catladder/compare/v2.0.3...v2.0.4) (2024-09-02)

## [2.0.3](https://git.panter.ch/catladder/catladder/compare/v2.0.2...v2.0.3) (2024-09-02)

## [2.0.2](https://git.panter.ch/catladder/catladder/compare/v2.0.1...v2.0.2) (2024-08-29)

## [2.0.1](https://git.panter.ch/catladder/catladder/compare/v2.0.0...v2.0.1) (2024-08-22)

# [2.0.0](https://git.panter.ch/catladder/catladder/compare/v1.170.1...v2.0.0) (2024-08-19)


### Bug Fixes

* deduplicate copy paths in docker ([f2d8534](https://git.panter.ch/catladder/catladder/commit/f2d85341f4e8e87fbd8e5aa4273e77ec22328f24))
* several problems in variables ([1624691](https://git.panter.ch/catladder/catladder/commit/16246913e46b523991627d86d0d6047ab3d721a6))


### Features

* **cli:** remove deprecated stuff ([c6a29f8](https://git.panter.ch/catladder/catladder/commit/c6a29f859a668b724d2996821c35a28ff1826307))
* create dotEnv and env.d.ts by default ([ce5b161](https://git.panter.ch/catladder/catladder/commit/ce5b161bd1b0a1373b6b17ce1b365907fefa647b))
* don't throw if env is disabled ([b2d3f7f](https://git.panter.ch/catladder/catladder/commit/b2d3f7f72679ef69210c8852383b4d201b1a0945))
* **dotenv:** when all quotes are present, fallback to double quotes as outer quotes ([ffa6c16](https://git.panter.ch/catladder/catladder/commit/ffa6c1621a3de46ea52f78b1a5cdb0ebb4e787fe))
* improve collapseable sections readability in log ([191e95e](https://git.panter.ch/catladder/catladder/commit/191e95e0430b17eae311cdc074c7cf98964ca6bc))
* **kube:** deprecate leaderElector ([b097d49](https://git.panter.ch/catladder/catladder/commit/b097d4905e5d1d82486acb468783df233a6313b7))
* **kube:** remove deprecated legacy cloud sql support ([4acb764](https://git.panter.ch/catladder/catladder/commit/4acb764ffbcc33e6fbb956ab24115f69f62489a7))
* **kube:** remove legacyprisma1 ([f7bff99](https://git.panter.ch/catladder/catladder/commit/f7bff99e0676fa49721724a093e7d2bfb4d95395))
* **kubernetes:** remove secretsAsFile ([8a0480c](https://git.panter.ch/catladder/catladder/commit/8a0480cdf3bbee2e42dd9fd624a33806ee8b670c))
* remove internal property ([08099e7](https://git.panter.ch/catladder/catladder/commit/08099e72c23adb17e4a059b4a9fbd32732c95925))
* remove legacy fromComponents ([65f99e2](https://git.panter.ch/catladder/catladder/commit/65f99e259878ab9e8ff4b0c4ad0d3a1dcddf610d))
* remove parent-child-pipeline mode ([b3a5a79](https://git.panter.ch/catladder/catladder/commit/b3a5a791a35c801ac9091db0bb0ec699d5328686))
* remove unused internal property ([862e398](https://git.panter.ch/catladder/catladder/commit/862e398878b90afd738bfeaffde5aec3678946a1))
* remove version number in generated files ([7ed2ab8](https://git.panter.ch/catladder/catladder/commit/7ed2ab88dd25f97cbe838ca42dcad28e143dec8f))


### BREAKING CHANGES

* you have to use local pipeline (which is anyway better for you)
* this is a breaking change
* **kubernetes:** The secretsAsFile feature is removed from the kubernetes deployment
* The fromComponents function has been removed, but it was probably never used

## [1.170.1](https://git.panter.ch/catladder/catladder/compare/v1.170.0...v1.170.1) (2024-08-13)

# [1.170.0](https://git.panter.ch/catladder/catladder/compare/v1.169.0...v1.170.0) (2024-07-29)


### Bug Fixes

* variables containing quotes are not escaped properly ([35ebcfb](https://git.panter.ch/catladder/catladder/commit/35ebcfb1cebe878a420861df2cbc6061adf09c2f))


### Features

* **cloud run:** allow to specify network and subnet for vpc ([2743937](https://git.panter.ch/catladder/catladder/commit/2743937797284b56f8d4445c0c41e2a4a136d3f4))

# [1.169.0](https://git.panter.ch/catladder/catladder/compare/v1.168.4...v1.169.0) (2024-07-26)


### Features

* **docker:** use registry mirror ([aa8f226](https://git.panter.ch/catladder/catladder/commit/aa8f226e5506e1f993d6e48da406135c161e7016))

## [1.168.4](https://git.panter.ch/catladder/catladder/compare/v1.168.3...v1.168.4) (2024-07-22)


### Bug Fixes

* yarn cache broken if not in workspace and in subdirectory ([660dd5f](https://git.panter.ch/catladder/catladder/commit/660dd5f1e54d45d221c34bbb7c04d5a65223c4f3))

## [1.168.3](https://git.panter.ch/catladder/catladder/compare/v1.168.2...v1.168.3) (2024-07-22)

## [1.168.2](https://git.panter.ch/catladder/catladder/compare/v1.168.1...v1.168.2) (2024-07-19)

## [1.168.1](https://git.panter.ch/catladder/catladder/compare/v1.168.0...v1.168.1) (2024-07-19)


### Bug Fixes

* problems in new cache config, add also new cache config to custom deploy ([b38c122](https://git.panter.ch/catladder/catladder/commit/b38c122b8f532916d17e146e2c2c50a4c812712d))

# [1.168.0](https://git.panter.ch/catladder/catladder/compare/v1.167.0...v1.168.0) (2024-07-19)


### Features

* **pipeline:** faster scheduler and job deployments ([2f2f483](https://git.panter.ch/catladder/catladder/commit/2f2f483ee8e50538815f9f3f5f643f026f8d567c))

# [1.167.0](https://git.panter.ch/catladder/catladder/compare/v1.166.1...v1.167.0) (2024-07-17)


### Features

* **cloud run:** http2 option ([c595e7a](https://git.panter.ch/catladder/catladder/commit/c595e7af72368644bef790f56d9286d6f61a456a))

## [1.166.1](https://git.panter.ch/catladder/catladder/compare/v1.166.0...v1.166.1) (2024-07-16)


### Bug Fixes

* yarn cache in workspaces ([d53664e](https://git.panter.ch/catladder/catladder/commit/d53664e538ac977a71a5a0e3b5b5200657834328))

# [1.166.0](https://git.panter.ch/catladder/catladder/compare/v1.165.1...v1.166.0) (2024-07-16)


### Features

* custom cache ([9e46886](https://git.panter.ch/catladder/catladder/commit/9e468869d4f263425338cbc43c7adec781b429b9))

## [1.165.1](https://git.panter.ch/catladder/catladder/compare/v1.165.0...v1.165.1) (2024-07-16)


### Bug Fixes

* meteor cache key ([86167d3](https://git.panter.ch/catladder/catladder/commit/86167d30f3c48991c1d491039c47825983ae40f7))

# [1.165.0](https://git.panter.ch/catladder/catladder/compare/v1.164.0...v1.165.0) (2024-07-16)


### Features

* **cli:** lift engines.node to >= 18.0.0 ([32f9781](https://git.panter.ch/catladder/catladder/commit/32f978114b7ae82a5e5ae1a3e763133675835369))


### Performance Improvements

* **cli:** sligtly reduce build size by setting tsconfig target ([7c9385f](https://git.panter.ch/catladder/catladder/commit/7c9385f9341b2d7bafa24cb75127a102b7f1c75f))

# [1.164.0](https://git.panter.ch/catladder/catladder/compare/v1.163.2...v1.164.0) (2024-07-15)


### Features

* **cloud run:** allow to customize vpc settings ([6be6d6e](https://git.panter.ch/catladder/catladder/commit/6be6d6e89bc669a5b50ef524914f0ef1e019494e))

## [1.163.2](https://git.panter.ch/catladder/catladder/compare/v1.163.1...v1.163.2) (2024-07-15)

## [1.163.1](https://git.panter.ch/catladder/catladder/compare/v1.163.0...v1.163.1) (2024-07-15)


### Bug Fixes

* **pipeline:** yaml snapshots only with local pipeline ([09b93f4](https://git.panter.ch/catladder/catladder/commit/09b93f440d23ea4779d98b69fb32d59cfb9d29f5))

# [1.163.0](https://git.panter.ch/catladder/catladder/compare/v1.162.0...v1.163.0) (2024-07-08)


### Features

* deprecated buildType node-static and storybook ([d815e0b](https://git.panter.ch/catladder/catladder/commit/d815e0b9368e1c3d614e568a911f969ea841affe))

# [1.162.0](https://git.panter.ch/catladder/catladder/compare/v1.161.1...v1.162.0) (2024-07-08)


### Bug Fixes

* **eslint:** add prettier plugin to config for it to work ([6a1f89f](https://git.panter.ch/catladder/catladder/commit/6a1f89f7d5b3fda2a23e55c68c12a69390516a5e))


### Features

* **eslint:** update packages and add missing eslint-config-prettier package ([2a0f02f](https://git.panter.ch/catladder/catladder/commit/2a0f02f023fa4715d40ec862eb257fce077c7571))

## [1.161.1](https://git.panter.ch/catladder/catladder/compare/v1.161.0...v1.161.1) (2024-07-08)


### Bug Fixes

* **cli:** bash expression toString verifys not null and more efficient ([583cebe](https://git.panter.ch/catladder/catladder/commit/583cebe718db4c114285c7146ec9ccc0b5cce294))

# [1.161.0](https://git.panter.ch/catladder/catladder/compare/v1.160.0...v1.161.0) (2024-07-05)


### Bug Fixes

* **docs:** broken links corrected for working docusaurus build ([50ff9ea](https://git.panter.ch/catladder/catladder/commit/50ff9eaf62eaa2ae2ca489ce108908c109d9efdf))
* **docs:** generated examples as plain markdown instead of mdx react component ([c965363](https://git.panter.ch/catladder/catladder/commit/c9653631d281b17c9911940f8c9b00d054562bed))
* **docs:** global build script excludes docs workspace for project build ([66e7674](https://git.panter.ch/catladder/catladder/commit/66e7674dfa0082868e94237b041640c167af7f31))
* **docs:** pages job should not block merge requests ([febcf9a](https://git.panter.ch/catladder/catladder/commit/febcf9adb4e74759dc6f74954c588d175bf4edd6))
* **docs:** several small markdown content fixes ([f4a7fb8](https://git.panter.ch/catladder/catladder/commit/f4a7fb8ec6523299cdb7a35148d8e374a18a7c69))


### Features

* **docs:** add docusaurus docs link to readme ([8818355](https://git.panter.ch/catladder/catladder/commit/881835583f16caf89aa856e77c5abe8c64c18994))
* **docs:** config examples cosmetics ([fbc001c](https://git.panter.ch/catladder/catladder/commit/fbc001c1b119b885a2a1fad0be5d61ea8b480d8d))
* **docs:** docusaurus also supports plantuml rendering ([ddbf274](https://git.panter.ch/catladder/catladder/commit/ddbf2749a47757f1829a16625e90751bcea2c55e))
* **docs:** gitlab pages deploy job ([33b3d86](https://git.panter.ch/catladder/catladder/commit/33b3d8647aa198128cfd5d745a046fbd8c756352))
* **docs:** install and setup docusaurus ([651e258](https://git.panter.ch/catladder/catladder/commit/651e258df4a369ac7f7013f5b0312dfa8f2b6d28))
* **docs:** pipeline config examples generated for docusaurus ([8d6ccee](https://git.panter.ch/catladder/catladder/commit/8d6ccee8cbc3a478df549366ddc2204beaa07689))

# [1.160.0](https://git.panter.ch/catladder/catladder/compare/v1.159.1...v1.160.0) (2024-07-05)


### Features

* **pipeline:** remove examples tests from example files and test seperately ([42eb554](https://git.panter.ch/catladder/catladder/commit/42eb5549248e6a626a5b8cd7daf90da34be306db))

## [1.159.1](https://git.panter.ch/catladder/catladder/compare/v1.159.0...v1.159.1) (2024-07-05)


### Bug Fixes

* force tsx version in cli ([79e5339](https://git.panter.ch/catladder/catladder/commit/79e5339227a3991bffdf8fbe7b8cc9cbaf4f48f2))

# [1.159.0](https://git.panter.ch/catladder/catladder/compare/v1.158.1...v1.159.0) (2024-07-05)


### Features

* support catladder to be run in esm projects ([60ad925](https://git.panter.ch/catladder/catladder/commit/60ad9257621fb39623985a6ad3c08ab5473137ce))

## [1.158.1](https://git.panter.ch/catladder/catladder/compare/v1.158.0...v1.158.1) (2024-07-05)

# [1.158.0](https://git.panter.ch/catladder/catladder/compare/v1.157.1...v1.158.0) (2024-07-05)


### Features

* **project:** upgrade project ci image to node v20 (was v16) ([d1a006b](https://git.panter.ch/catladder/catladder/commit/d1a006b3b0dfca054cc8e243001c62832654be0b))

## [1.157.1](https://git.panter.ch/catladder/catladder/compare/v1.157.0...v1.157.1) (2024-07-03)

# [1.157.0](https://git.panter.ch/catladder/catladder/compare/v1.156.4...v1.157.0) (2024-07-03)


### Features

* allow to set component dir as docker build context in custom docker build ([7c33cb1](https://git.panter.ch/catladder/catladder/commit/7c33cb10230152c7ccc04f64c6fead60aefe8f6d))
* support for setting base pipeline runner variables ([a546d75](https://git.panter.ch/catladder/catladder/commit/a546d754553e67d8fbbd9bd1af50b403bf358774))

## [1.156.4](https://git.panter.ch/catladder/catladder/compare/v1.156.3...v1.156.4) (2024-06-28)

## [1.156.3](https://git.panter.ch/catladder/catladder/compare/v1.156.2...v1.156.3) (2024-06-28)


### Performance Improvements

* optimize resources to better fit availalbe runners ([fac9d5c](https://git.panter.ch/catladder/catladder/commit/fac9d5cf0c0f071075839a8544e551b3b384680c))

## [1.156.2](https://git.panter.ch/catladder/catladder/compare/v1.156.1...v1.156.2) (2024-06-27)


### Bug Fixes

* cache and artifacts are huge in gitlab ([6dcede6](https://git.panter.ch/catladder/catladder/commit/6dcede6c54406273523deb18eaa83f65135353c3))

## [1.156.1](https://git.panter.ch/catladder/catladder/compare/v1.156.0...v1.156.1) (2024-06-27)


### Performance Improvements

* faster cache in gitlab ([d644a92](https://git.panter.ch/catladder/catladder/commit/d644a92ed6ff67231bcacc0b3e426b40c260ff91))

# [1.156.0](https://git.panter.ch/catladder/catladder/compare/v1.155.0...v1.156.0) (2024-06-27)


### Features

* add turbo cache to all workspace jobs in node ([53ba248](https://git.panter.ch/catladder/catladder/commit/53ba248112e56e00dc513c3ef604f78562640819))

# [1.155.0](https://git.panter.ch/catladder/catladder/compare/v1.154.3...v1.155.0) (2024-06-27)


### Features

* cache .turbo by default in workspaces ([3bc751c](https://git.panter.ch/catladder/catladder/commit/3bc751ca3e8603401b0257d6c5a074740724fa66))
* exclude build variables from .env ([06545b0](https://git.panter.ch/catladder/catladder/commit/06545b0f623a8008192454260e25614a41e1346b))

## [1.154.3](https://git.panter.ch/catladder/catladder/compare/v1.154.2...v1.154.3) (2024-06-26)

## [1.154.2](https://git.panter.ch/catladder/catladder/compare/v1.154.1...v1.154.2) (2024-06-25)

## [1.154.1](https://git.panter.ch/catladder/catladder/compare/v1.154.0...v1.154.1) (2024-06-25)

# [1.154.0](https://git.panter.ch/catladder/catladder/compare/v1.153.1...v1.154.0) (2024-06-25)


### Features

* workspace builds support ([718a0ca](https://git.panter.ch/catladder/catladder/commit/718a0caac206cec4094a17e323b478a3985fb38d))

## [1.153.1](https://git.panter.ch/catladder/catladder/compare/v1.153.0...v1.153.1) (2024-06-25)

# [1.153.0](https://git.panter.ch/catladder/catladder/compare/v1.152.0...v1.153.0) (2024-06-25)


### Features

* prevent .env files to end up in job artifacts ([0d4bfa0](https://git.panter.ch/catladder/catladder/commit/0d4bfa0c7e6b620e9830dfbcb3b09d0165cdde76))

# [1.152.0](https://git.panter.ch/catladder/catladder/compare/v1.151.0...v1.152.0) (2024-06-25)


### Features

* **cli:** catenv returns usage message and doc link on --help ([acb3bf6](https://git.panter.ch/catladder/catladder/commit/acb3bf6b3126d68af380e3ea7e4c461bc3df098d))

# [1.151.0](https://git.panter.ch/catladder/catladder/compare/v1.150.3...v1.151.0) (2024-06-19)


### Features

* **cli:** add project-renew-token command ([4fa518c](https://git.panter.ch/catladder/catladder/commit/4fa518cc39a03223b8b34bc5ca2ffc3d30d415bc))
* **cli:** ensure fresh gl_token on project setup ([b79f6de](https://git.panter.ch/catladder/catladder/commit/b79f6de50186ed956f9adc1ae264ec68a33248d4))

## [1.150.3](https://git.panter.ch/catladder/catladder/compare/v1.150.2...v1.150.3) (2024-06-18)


### Bug Fixes

* remove log ([85a0b1a](https://git.panter.ch/catladder/catladder/commit/85a0b1ad85a30fbc575e585b93632137303d9e28))

## [1.150.2](https://git.panter.ch/catladder/catladder/compare/v1.150.1...v1.150.2) (2024-06-18)

## [1.150.1](https://git.panter.ch/catladder/catladder/compare/v1.150.0...v1.150.1) (2024-06-18)

# [1.150.0](https://git.panter.ch/catladder/catladder/compare/v1.149.4...v1.150.0) (2024-06-18)


### Features

* **cloud run:** support setting a timeout for the service ([d9bfb4f](https://git.panter.ch/catladder/catladder/commit/d9bfb4f584b09b32bea925a95f9a600162e0a9df))

## [1.149.4](https://git.panter.ch/catladder/catladder/compare/v1.149.3...v1.149.4) (2024-06-18)

## [1.149.3](https://git.panter.ch/catladder/catladder/compare/v1.149.2...v1.149.3) (2024-06-18)

## [1.149.2](https://git.panter.ch/catladder/catladder/compare/v1.149.1...v1.149.2) (2024-06-18)

## [1.149.1](https://git.panter.ch/catladder/catladder/compare/v1.149.0...v1.149.1) (2024-06-18)


### Bug Fixes

* project-setup does not work when component name is too long ([74b7952](https://git.panter.ch/catladder/catladder/commit/74b7952cb068157e772effb2bce41a8115edc0d6))

# [1.149.0](https://git.panter.ch/catladder/catladder/compare/v1.148.1...v1.149.0) (2024-06-18)


### Bug Fixes

* BUILD_INFO_CURRENT_VERSION contains an unexpected v in front of the version number ([071efcd](https://git.panter.ch/catladder/catladder/commit/071efcd6c11d33762292b625a45683e38ce32b8d))
* **pipeline:** getPipelineStages() creates no stages for local env ([42a9fea](https://git.panter.ch/catladder/catladder/commit/42a9feaf4f864021807c8ee78ede854a771d362c))
* update snapshots ([39d452d](https://git.panter.ch/catladder/catladder/commit/39d452d63dad9ba6559a55d9bc0e86dfa6a422b7))


### Features

* **pipeline:** less automatically collapsed lines in yaml output ([049e2ce](https://git.panter.ch/catladder/catladder/commit/049e2ce6216d21d44f8b9fd123c270dc1b53895e))

## [1.148.1](https://git.panter.ch/catladder/catladder/compare/v1.148.0...v1.148.1) (2024-06-17)


### Bug Fixes

* **pipeline:** echo statement of unquoted string ([7971bbe](https://git.panter.ch/catladder/catladder/commit/7971bbe74ef2f0a47b09739130a3eef82ab41b9f))

# [1.148.0](https://git.panter.ch/catladder/catladder/compare/v1.147.0...v1.148.0) (2024-06-17)


### Features

* **removeUndefined:** make function multi-purpose with generic type ([c48e1ec](https://git.panter.ch/catladder/catladder/commit/c48e1eceb9341cd8cbf818ca949486973df29d18))

# [1.147.0](https://git.panter.ch/catladder/catladder/compare/v1.146.2...v1.147.0) (2024-06-17)


### Features

* improve docker config ([45f6e73](https://git.panter.ch/catladder/catladder/commit/45f6e733016c5d49ae2b3943226df911c7b9e85f))

## [1.146.2](https://git.panter.ch/catladder/catladder/compare/v1.146.1...v1.146.2) (2024-06-17)


### Bug Fixes

* build broken ([085e963](https://git.panter.ch/catladder/catladder/commit/085e963ce7efc38d1d233483b99e8d66ca237a51))
* readd missing export ([36ad281](https://git.panter.ch/catladder/catladder/commit/36ad281c7ae3833bf18fdfa28eb0b967d8602179))

## [1.146.1](https://git.panter.ch/catladder/catladder/compare/v1.146.0...v1.146.1) (2024-06-14)

# [1.146.0](https://git.panter.ch/catladder/catladder/compare/v1.145.0...v1.146.0) (2024-06-14)


### Features

* **cli:** speed up catenv ([905a5c2](https://git.panter.ch/catladder/catladder/commit/905a5c25d80e70295fd7dc6fd56bce4297a53514))

# [1.145.0](https://git.panter.ch/catladder/catladder/compare/v1.144.1...v1.145.0) (2024-06-13)


### Features

* allow to create pipeline locally ([dce682b](https://git.panter.ch/catladder/catladder/commit/dce682b5c3540e62127c5e3c58f06b5922cc8aee))
* new variable handling ([9474444](https://git.panter.ch/catladder/catladder/commit/9474444cba2ecf16d45e730eccf3669cb903bb7f))

## [1.144.1](https://git.panter.ch/catladder/catladder/compare/v1.144.0...v1.144.1) (2024-06-13)

# [1.144.0](https://git.panter.ch/catladder/catladder/compare/v1.143.0...v1.144.0) (2024-06-12)


### Features

* new welcome message ([6a2bca8](https://git.panter.ch/catladder/catladder/commit/6a2bca87ee90dc5f1e02855d1c1cd16f6d2fde50))

# [1.143.0](https://git.panter.ch/catladder/catladder/compare/v1.142.2...v1.143.0) (2024-06-12)


### Features

* remove old migration scripts ([81a23fa](https://git.panter.ch/catladder/catladder/commit/81a23fae4dedf983f51fb2dc707fb69311fe8485))

## [1.142.2](https://git.panter.ch/catladder/catladder/compare/v1.142.1...v1.142.2) (2024-06-11)


### Bug Fixes

* version number not displayed correctly in cli ([50277fb](https://git.panter.ch/catladder/catladder/commit/50277fbb3f7ec1dcc11fb2b31dac8b3e6c39bd1c))

## [1.142.1](https://git.panter.ch/catladder/catladder/compare/v1.142.0...v1.142.1) (2024-06-10)

# [1.142.0](https://git.panter.ch/catladder/catladder/compare/v1.141.1...v1.142.0) (2024-06-07)


### Features

* **cloud run:** make database url configurable for different libraries ([842b2cf](https://git.panter.ch/catladder/catladder/commit/842b2cfa0c265f01e79a5927f921a0b7a3c45f43))

## [1.141.1](https://git.panter.ch/catladder/catladder/compare/v1.141.0...v1.141.1) (2024-06-06)

# [1.141.0](https://git.panter.ch/catladder/catladder/compare/v1.140.2...v1.141.0) (2024-06-05)


### Features

* **pipeline:** do not create pipeline from schedules ([2e3a88f](https://git.panter.ch/catladder/catladder/commit/2e3a88fa649a3ce4ab0a8a7eb2c2569ba97707ca))

## [1.140.2](https://git.panter.ch/catladder/catladder/compare/v1.140.1...v1.140.2) (2024-05-29)

## [1.140.1](https://git.panter.ch/catladder/catladder/compare/v1.140.0...v1.140.1) (2024-05-29)

# [1.140.0](https://git.panter.ch/catladder/catladder/compare/v1.139.5...v1.140.0) (2024-05-27)


### Features

* **cloud run:** expose DEPLOY_CLOUD_RUN_PROJECT_ID and DEPLOY_CLOUD_RUN_REGION as env vars ([3159816](https://git.panter.ch/catladder/catladder/commit/315981618fdc08c2fa919389c0a9d0e50cd2c720))

## [1.139.5](https://git.panter.ch/catladder/catladder/compare/v1.139.4...v1.139.5) (2024-05-03)


### Bug Fixes

* **cloud run:** no gitlab environment url when there is no service ([7c848b0](https://git.panter.ch/catladder/catladder/commit/7c848b0b509937a930323143371df6e61d66d345))

## [1.139.4](https://git.panter.ch/catladder/catladder/compare/v1.139.3...v1.139.4) (2024-05-03)

## [1.139.3](https://git.panter.ch/catladder/catladder/compare/v1.139.2...v1.139.3) (2024-04-29)


### Bug Fixes

* **cloud run:** allow increasing minimum cpus for higher memory limits ([3ff798e](https://git.panter.ch/catladder/catladder/commit/3ff798eafdce88fae71214b796f8e74972a3913e))

## [1.139.2](https://git.panter.ch/catladder/catladder/compare/v1.139.1...v1.139.2) (2024-04-22)

## [1.139.1](https://git.panter.ch/catladder/catladder/compare/v1.139.0...v1.139.1) (2024-04-19)

# [1.139.0](https://git.panter.ch/catladder/catladder/compare/v1.138.1...v1.139.0) (2024-04-19)


### Features

* dotenv can now be enabled for local dev only ([ace9276](https://git.panter.ch/catladder/catladder/commit/ace927600ece0167bf8f0b82012a3a78160de9ba))

## [1.138.1](https://git.panter.ch/catladder/catladder/compare/v1.138.0...v1.138.1) (2024-03-26)

# [1.138.0](https://git.panter.ch/catladder/catladder/compare/v1.137.3...v1.138.0) (2024-03-19)


### Features

* **cloud-run:** add support for volumes in cloud run services ([e3289b9](https://git.panter.ch/catladder/catladder/commit/e3289b9f4eb7738cf080a162a945f524edb11ea1))

## [1.137.3](https://git.panter.ch/catladder/catladder/compare/v1.137.2...v1.137.3) (2024-03-11)


### Bug Fixes

* **rails:** run build inside component directory ([0fb24c4](https://git.panter.ch/catladder/catladder/commit/0fb24c4d8bff9482e8d10781077f51872f0750f9))

## [1.137.2](https://git.panter.ch/catladder/catladder/compare/v1.137.1...v1.137.2) (2024-03-08)


### Bug Fixes

* **cloud run:** task retry syntax ([769c42d](https://git.panter.ch/catladder/catladder/commit/769c42d343e2a18f20ceb4b1274db6f51446ffb4))

## [1.137.1](https://git.panter.ch/catladder/catladder/compare/v1.137.0...v1.137.1) (2024-03-08)


### Bug Fixes

* **cloud run:** disable default retries on cloud run tasks ([4f09f9d](https://git.panter.ch/catladder/catladder/commit/4f09f9d9d507a597c033698585bb59045d10bf92))
* **cloud run:** make max retry attempts apply to both the task and the schedule ([d788e3a](https://git.panter.ch/catladder/catladder/commit/d788e3a77b023262fdfe8b64446619cba4a54e0b))

# [1.137.0](https://git.panter.ch/catladder/catladder/compare/v1.136.9...v1.137.0) (2024-03-08)


### Features

* **cloud run:** configuration for job parallelism ([32d2142](https://git.panter.ch/catladder/catladder/commit/32d2142339b5750407c61347c0a7cf9ddc7b3164))

## [1.136.9](https://git.panter.ch/catladder/catladder/compare/v1.136.8...v1.136.9) (2024-03-07)

## [1.136.8](https://git.panter.ch/catladder/catladder/compare/v1.136.7...v1.136.8) (2024-03-07)

## [1.136.7](https://git.panter.ch/catladder/catladder/compare/v1.136.6...v1.136.7) (2024-03-07)


### Bug Fixes

* project-config-secrets throwing type error ([e41cc8a](https://git.panter.ch/catladder/catladder/commit/e41cc8a16b4f725f919fe236d997c8a72574bf5f))

## [1.136.6](https://git.panter.ch/catladder/catladder/compare/v1.136.5...v1.136.6) (2024-02-27)


### Bug Fixes

* .env file do not contain referenced secrets ([281bd5b](https://git.panter.ch/catladder/catladder/commit/281bd5b855658ee944633dcda8c6627a983eba1e))
* catladder cli can't be run locally without ts-node ([ed4191d](https://git.panter.ch/catladder/catladder/commit/ed4191d10fee48b231b5eec1c2c5e1e05aca79e5))

## [1.136.5](https://git.panter.ch/catladder/catladder/compare/v1.136.4...v1.136.5) (2024-02-21)

## [1.136.4](https://git.panter.ch/catladder/catladder/compare/v1.136.3...v1.136.4) (2024-02-16)


### Bug Fixes

* **cli:** workaround to make stdout device file available on more platforms ([13db1c9](https://git.panter.ch/catladder/catladder/commit/13db1c9eaa9435c1d2141c49675e8c6fdcf53743))
* **pipeline:** end variable substitution matching on first closing brace ([7a1055b](https://git.panter.ch/catladder/catladder/commit/7a1055b3687e3593feafbad06eba41d8a05f1068))

## [1.136.3](https://git.panter.ch/catladder/catladder/compare/v1.136.2...v1.136.3) (2024-02-14)


### Bug Fixes

* **catci:** allow passing variables starting with dash ([a1365dc](https://git.panter.ch/catladder/catladder/commit/a1365dcf71a78749da2b36523620763c1fc6694c))

## [1.136.2](https://git.panter.ch/catladder/catladder/compare/v1.136.1...v1.136.2) (2024-02-14)

## [1.136.1](https://git.panter.ch/catladder/catladder/compare/v1.136.0...v1.136.1) (2024-02-13)

# [1.136.0](https://git.panter.ch/catladder/catladder/compare/v1.135.0...v1.136.0) (2024-02-13)


### Features

* add CI tools for creating and evaluating security audit ([a717e2d](https://git.panter.ch/catladder/catladder/commit/a717e2de24b59552316671a68e72d50d9e8d83ab))

# [1.135.0](https://git.panter.ch/catladder/catladder/compare/v1.134.1...v1.135.0) (2024-02-05)


### Features

* **cloud run:** use non beta version for cloud run jobs ([84dc1fb](https://git.panter.ch/catladder/catladder/commit/84dc1fbccdf7f064f711614d471d85ad1c6d894e))
* **cloud-run:** add support for Cloud Run Gen2 ([c423d99](https://git.panter.ch/catladder/catladder/commit/c423d9911cdac872b64b188ac043b17fad9e112f))

## [1.134.1](https://git.panter.ch/catladder/catladder/compare/v1.134.0...v1.134.1) (2024-02-05)

# [1.134.0](https://git.panter.ch/catladder/catladder/compare/v1.133.11...v1.134.0) (2024-02-01)


### Features

* use VISUAL and EDITOR env vars as preferred editor ([c78c1d0](https://git.panter.ch/catladder/catladder/commit/c78c1d0644714342a3fac90d5c68ae0a1791e72d))

## [1.133.11](https://git.panter.ch/catladder/catladder/compare/v1.133.10...v1.133.11) (2024-01-08)

## [1.133.10](https://git.panter.ch/catladder/catladder/compare/v1.133.9...v1.133.10) (2024-01-08)

## [1.133.9](https://git.panter.ch/catladder/catladder/compare/v1.133.8...v1.133.9) (2023-12-12)


### Bug Fixes

* remove openssl1.1-compat-dev from node, which curently breaks all build ([f76d3f3](https://git.panter.ch/catladder/catladder/commit/f76d3f3149fc923a34302078e22321acd88af1b6))

## [1.133.8](https://git.panter.ch/catladder/catladder/compare/v1.133.7...v1.133.8) (2023-12-05)

## [1.133.7](https://git.panter.ch/catladder/catladder/compare/v1.133.6...v1.133.7) (2023-12-01)

## [1.133.6](https://git.panter.ch/catladder/catladder/compare/v1.133.5...v1.133.6) (2023-11-30)


### Bug Fixes

* **meteor:** only install yarn if it does not exists (only true for newer meteor versions which come with their own docker image) ([9d19f14](https://git.panter.ch/catladder/catladder/commit/9d19f14a4e163770ccd737a5555e700834693712))

## [1.133.5](https://git.panter.ch/catladder/catladder/compare/v1.133.4...v1.133.5) (2023-11-30)

## [1.133.4](https://git.panter.ch/catladder/catladder/compare/v1.133.3...v1.133.4) (2023-11-29)


### Bug Fixes

* **meteor:** still broken ([64abaa0](https://git.panter.ch/catladder/catladder/commit/64abaa07d684e04a6b6f8443822369e6e907e766))

## [1.133.3](https://git.panter.ch/catladder/catladder/compare/v1.133.2...v1.133.3) (2023-11-29)


### Bug Fixes

* **meteor:** new meteor docker image has no yarn installed ([c829e0e](https://git.panter.ch/catladder/catladder/commit/c829e0ec822110ada02a1ad79e33ff79bebe871e))

## [1.133.2](https://git.panter.ch/catladder/catladder/compare/v1.133.1...v1.133.2) (2023-11-29)

## [1.133.1](https://git.panter.ch/catladder/catladder/compare/v1.133.0...v1.133.1) (2023-11-29)


### Bug Fixes

* **meteor:** don't switch to node user on meteor docker image as it does not exist there as user ([b19c05a](https://git.panter.ch/catladder/catladder/commit/b19c05a80e0961691a7d5f942b2664b353fb5832))

# [1.133.0](https://git.panter.ch/catladder/catladder/compare/v1.132.1...v1.133.0) (2023-11-29)


### Features

* remove cpu limit for all jobs ([dee7860](https://git.panter.ch/catladder/catladder/commit/dee7860db9dc93ffb366c3e71e9fb31d13343f03))

## [1.132.1](https://git.panter.ch/catladder/catladder/compare/v1.132.0...v1.132.1) (2023-11-28)

# [1.132.0](https://git.panter.ch/catladder/catladder/compare/v1.131.0...v1.132.0) (2023-11-28)


### Features

* **k8s:** allow disabling liveness probe on worker pod ([2b70f10](https://git.panter.ch/catladder/catladder/commit/2b70f10298e3de100965a179254ba20e37526c24))

# [1.131.0](https://git.panter.ch/catladder/catladder/compare/v1.130.0...v1.131.0) (2023-11-24)


### Bug Fixes

* **gitlab:** collapsible sections do not collapse ([4706a1e](https://git.panter.ch/catladder/catladder/commit/4706a1eff4af45e673affee6bb019f834f584a70))


### Features

* **cli:** improve logging of project-config-secrets ([e93edd8](https://git.panter.ch/catladder/catladder/commit/e93edd8501755499292e0d83528ceb43b0b12614))

# [1.130.0](https://git.panter.ch/catladder/catladder/compare/v1.129.1...v1.130.0) (2023-11-12)


### Bug Fixes

* **node:** nvmrc in the workspace root is not respected in lint and test jobs ([b10392f](https://git.panter.ch/catladder/catladder/commit/b10392f302fc345cfe4b2889f9482397322ff11e))


### Features

* **gitlab:** better collapsing ([1597f81](https://git.panter.ch/catladder/catladder/commit/1597f81fa7e67715ca4698b45d73f42b7256c9ac))

## [1.129.1](https://git.panter.ch/catladder/catladder/compare/v1.129.0...v1.129.1) (2023-11-12)


### Bug Fixes

* nvm shows warning about unary operator ([8f65e19](https://git.panter.ch/catladder/catladder/commit/8f65e195e784f709dcd0a5af0491899931064f3f))

# [1.129.0](https://git.panter.ch/catladder/catladder/compare/v1.128.1...v1.129.0) (2023-11-09)


### Features

* **cloud-run:** additional labels ([e13689d](https://git.panter.ch/catladder/catladder/commit/e13689dd19ddffb0f65370a2e3ad90ac474ff9ec))

## [1.128.1](https://git.panter.ch/catladder/catladder/compare/v1.128.0...v1.128.1) (2023-11-09)


### Bug Fixes

* **cli:** project-cloud-sql-restore-db uses wrong db name ([a854e86](https://git.panter.ch/catladder/catladder/commit/a854e86f24c53aa3aa698fafc05144e2ec4f2f7d))

# [1.128.0](https://git.panter.ch/catladder/catladder/compare/v1.127.0...v1.128.0) (2023-11-02)


### Features

* **cloud-run:** expose ROOT_URL_INTERNAL which always points to the internal cloud-run url ([b1c24b9](https://git.panter.ch/catladder/catladder/commit/b1c24b97dd4be5f9643f282bf4c64d2e0868244e))
* expose HOST_INTERNAL and ROOT_URL_INTERNAL for all services ([b9921f1](https://git.panter.ch/catladder/catladder/commit/b9921f15a2b5971bfc631905ae41e5714f9c73de))

# [1.127.0](https://git.panter.ch/catladder/catladder/compare/v1.126.2...v1.127.0) (2023-11-02)


### Features

* Dependency-Track-Uploader to 0.3.0 (Support for Dependency Track 4.9.1) ([e934b57](https://git.panter.ch/catladder/catladder/commit/e934b573a7594b0014037aeceac9039456f5619d))
* support node 20 ([630eaf1](https://git.panter.ch/catladder/catladder/commit/630eaf1c052917e830782bae1efa390c8d454d00))

## [1.126.2](https://git.panter.ch/catladder/catladder/compare/v1.126.1...v1.126.2) (2023-11-02)


### Bug Fixes

* base pipeline runs under node 16, so new packageManager features don't work ([21a73c2](https://git.panter.ch/catladder/catladder/commit/21a73c29bfaa7d7002eb4be62efe1fb3584caa93))

## [1.126.1](https://git.panter.ch/catladder/catladder/compare/v1.126.0...v1.126.1) (2023-11-02)

# [1.126.0](https://git.panter.ch/catladder/catladder/compare/v1.125.2...v1.126.0) (2023-10-30)


### Bug Fixes

* cloud run on-stop may fail to finish as they are deleted ([3c47862](https://git.panter.ch/catladder/catladder/commit/3c47862d34024745c46de0f6a9bf5d668b98aac9))


### Features

* **cloud-run:** on-stop jobs ([47096bf](https://git.panter.ch/catladder/catladder/commit/47096bf1347723b9db5b9cbcd15a2714aba6ad0c))
* custom image for cloud run jobs, allow arrays in command of jobs ([0d0565d](https://git.panter.ch/catladder/catladder/commit/0d0565d806fcf953849afeb7f7accf7f6e207807))
* shorten review time ([584f159](https://git.panter.ch/catladder/catladder/commit/584f159c4b2a020b1e214357c0eff2838f0f8364))

## [1.125.2](https://git.panter.ch/catladder/catladder/compare/v1.125.1...v1.125.2) (2023-10-30)

## [1.125.1](https://git.panter.ch/catladder/catladder/compare/v1.125.0...v1.125.1) (2023-10-30)

# [1.125.0](https://git.panter.ch/catladder/catladder/compare/v1.124.4...v1.125.0) (2023-10-20)


### Features

* **cloud run:** allow array for start command in service ([6592952](https://git.panter.ch/catladder/catladder/commit/65929522e17f29fb234aeffcf4a7eb73551bca12))

## [1.124.4](https://git.panter.ch/catladder/catladder/compare/v1.124.3...v1.124.4) (2023-10-19)

## [1.124.3](https://git.panter.ch/catladder/catladder/compare/v1.124.2...v1.124.3) (2023-10-03)

## [1.124.2](https://git.panter.ch/catladder/catladder/compare/v1.124.1...v1.124.2) (2023-10-03)


### Bug Fixes

* **chart:** sync up docker image name var ([67111f5](https://git.panter.ch/catladder/catladder/commit/67111f50318c6b1e0fc3ba2d370be0ce59d4f4da))

## [1.124.1](https://git.panter.ch/catladder/catladder/compare/v1.124.0...v1.124.1) (2023-10-03)


### Bug Fixes

* **cloud-run:** remove usage of gitlab container registry ([306bab0](https://git.panter.ch/catladder/catladder/commit/306bab0b4603332e6817ac8db558ebbeaf79f46d))

# [1.124.0](https://git.panter.ch/catladder/catladder/compare/v1.123.1...v1.124.0) (2023-10-03)


### Features

* collapse section in docker build ([4dffbaa](https://git.panter.ch/catladder/catladder/commit/4dffbaad20b1197273cc7d4005dad3a75f038a2a))

## [1.123.1](https://git.panter.ch/catladder/catladder/compare/v1.123.0...v1.123.1) (2023-10-03)

# [1.123.0](https://git.panter.ch/catladder/catladder/compare/v1.122.1...v1.123.0) (2023-10-03)


### Features

* update docker ([45e8c78](https://git.panter.ch/catladder/catladder/commit/45e8c78a023de529a162080724c88a323184b3e4))

## [1.122.1](https://git.panter.ch/catladder/catladder/compare/v1.122.0...v1.122.1) (2023-10-03)

# [1.122.0](https://git.panter.ch/catladder/catladder/compare/v1.121.4...v1.122.0) (2023-09-26)


### Features

* **cli:** project-cloud-sql-restore-db command ([c963a07](https://git.panter.ch/catladder/catladder/commit/c963a076405dfecfaba127ade853638d0859332c))

## [1.121.4](https://git.panter.ch/catladder/catladder/compare/v1.121.3...v1.121.4) (2023-09-26)


### Bug Fixes

* meteor 2.13 with node 14.21.4 not building ([742cb2e](https://git.panter.ch/catladder/catladder/commit/742cb2e653f4928056c52ca1064af68d3354c2c7))


### Performance Improvements

* always do a GIT_DEPTH: 1 clone ([6c6259e](https://git.panter.ch/catladder/catladder/commit/6c6259ee7e7eba4dbcadd3edd945b99b280bd705))

## [1.121.3](https://git.panter.ch/catladder/catladder/compare/v1.121.2...v1.121.3) (2023-09-25)


### Bug Fixes

* **meteor:** does not work for meteor 2.13 ([450889d](https://git.panter.ch/catladder/catladder/commit/450889df935d6ec2f6f81f6539116d7bb783ff4d))

## [1.121.2](https://git.panter.ch/catladder/catladder/compare/v1.121.1...v1.121.2) (2023-09-25)

## [1.121.1](https://git.panter.ch/catladder/catladder/compare/v1.121.0...v1.121.1) (2023-09-25)

# [1.121.0](https://git.panter.ch/catladder/catladder/compare/v1.120.0...v1.121.0) (2023-09-13)


### Features

* group yarn install in gitlab log ([3d4317e](https://git.panter.ch/catladder/catladder/commit/3d4317e7f52109508759c94fec83c4696b59430e))

# [1.120.0](https://git.panter.ch/catladder/catladder/compare/v1.119.0...v1.120.0) (2023-09-12)


### Features

* **cloud-run:** allow to configure ingress ([7ebc968](https://git.panter.ch/catladder/catladder/commit/7ebc9685d67cd5fc4f651f664c3311404b650b68))
* **meteor:** use latest meteor version ([53480fe](https://git.panter.ch/catladder/catladder/commit/53480fedfe3264c85968f888c8a2515cd464e5f0))

# [1.119.0](https://git.panter.ch/catladder/catladder/compare/v1.118.0...v1.119.0) (2023-09-12)


### Features

* always upload build artifacts for node and custom builds ([0d31612](https://git.panter.ch/catladder/catladder/commit/0d316121dfae4fdb46e3224356d33906bf3a99e6))

# [1.118.0](https://git.panter.ch/catladder/catladder/compare/v1.117.2...v1.118.0) (2023-09-06)


### Bug Fixes

* don't include node_modules twice in cache paths ([5282068](https://git.panter.ch/catladder/catladder/commit/52820683614c2dd20f9c3edb8295f72a6d302724))


### Features

* **yarn:** also include yarn workspace dependencies dist folders as artifacts ([10d761b](https://git.panter.ch/catladder/catladder/commit/10d761b1b73605e465e069c344f6a3fdc8a274d3))

## [1.117.2](https://git.panter.ch/catladder/catladder/compare/v1.117.1...v1.117.2) (2023-09-06)


### Bug Fixes

* yarn workspaces are not copied over recursivly and does not work when name is not same as path name ([777ad52](https://git.panter.ch/catladder/catladder/commit/777ad52c988e9e8f14415d90fad0ca930635f6f7))

## [1.117.1](https://git.panter.ch/catladder/catladder/compare/v1.117.0...v1.117.1) (2023-08-28)

# [1.117.0](https://git.panter.ch/catladder/catladder/compare/v1.116.0...v1.117.0) (2023-08-21)


### Features

* **cloud-run:** delete unused images from artifact registry in order to save costs and removes old revisions from cloud run ([30854c6](https://git.panter.ch/catladder/catladder/commit/30854c6a1d937d26dcfce161002422048cef9eed))

# [1.116.0](https://git.panter.ch/catladder/catladder/compare/v1.115.0...v1.116.0) (2023-08-21)


### Features

* **cloudrun:** better log collapsing ([deeb54d](https://git.panter.ch/catladder/catladder/commit/deeb54d7d76390b37f068c5ea3f56ab50b3d337e))

# [1.115.0](https://git.panter.ch/catladder/catladder/compare/v1.114.1...v1.115.0) (2023-08-21)


### Features

* **cloudrun:** collapse docker image logs ([04ed14d](https://git.panter.ch/catladder/catladder/commit/04ed14d835d65de66d1c95a83702ab86a81c4504))

## [1.114.1](https://git.panter.ch/catladder/catladder/compare/v1.114.0...v1.114.1) (2023-08-21)

# [1.114.0](https://git.panter.ch/catladder/catladder/compare/v1.113.1...v1.114.0) (2023-08-18)


### Features

* **rails:** support dockerfile builds ([f8d8637](https://git.panter.ch/catladder/catladder/commit/f8d86374db4ebb6dd4c72322b175c6ee7ea4dd10))

## [1.113.1](https://git.panter.ch/catladder/catladder/compare/v1.113.0...v1.113.1) (2023-08-18)

# [1.113.0](https://git.panter.ch/catladder/catladder/compare/v1.112.1...v1.113.0) (2023-08-18)


### Features

* add new label component-name to resources ([2ce14b2](https://git.panter.ch/catladder/catladder/commit/2ce14b213e65a0d51712db9e536cc59788d4dbd6))

## [1.112.1](https://git.panter.ch/catladder/catladder/compare/v1.112.0...v1.112.1) (2023-08-17)


### Bug Fixes

* build broken ([8462e63](https://git.panter.ch/catladder/catladder/commit/8462e63f792571f6954905e36456aca674295b46))

# [1.112.0](https://git.panter.ch/catladder/catladder/compare/v1.111.5...v1.112.0) (2023-08-16)


### Features

* **gitlab-types:** generate from editor json schema ([2199c5a](https://git.panter.ch/catladder/catladder/commit/2199c5a284b3cac1ddc7bd79b1124f7995f3bb2d))

## [1.111.5](https://git.panter.ch/catladder/catladder/compare/v1.111.4...v1.111.5) (2023-08-16)

## [1.111.4](https://git.panter.ch/catladder/catladder/compare/v1.111.3...v1.111.4) (2023-08-16)

## [1.111.3](https://git.panter.ch/catladder/catladder/compare/v1.111.2...v1.111.3) (2023-08-16)


### Bug Fixes

* **chart:** do less job name truncation to reduce chance of duplicate names breaking deploy ([bb5c249](https://git.panter.ch/catladder/catladder/commit/bb5c24986e1307024a2430564fc1b2f80556c555))

## [1.111.2](https://git.panter.ch/catladder/catladder/compare/v1.111.1...v1.111.2) (2023-08-16)


### Bug Fixes

* meteor breaks gitlab pipleine generation ([890c03d](https://git.panter.ch/catladder/catladder/commit/890c03dd246df30711475f967b60dba26993ce22))

## [1.111.1](https://git.panter.ch/catladder/catladder/compare/v1.111.0...v1.111.1) (2023-08-16)

# [1.111.0](https://git.panter.ch/catladder/catladder/compare/v1.110.3...v1.111.0) (2023-08-16)


### Features

* **catenv:** no longer prints env vars for components that define dotenv ([19c86f2](https://git.panter.ch/catladder/catladder/commit/19c86f2e6070ea546fdcba814c35a0b8be5b5f2f))

## [1.110.3](https://git.panter.ch/catladder/catladder/compare/v1.110.2...v1.110.3) (2023-08-16)

## [1.110.2](https://git.panter.ch/catladder/catladder/compare/v1.110.1...v1.110.2) (2023-08-14)


### Bug Fixes

* **typo:** coverage_report instead of overage_report ([0653b4d](https://git.panter.ch/catladder/catladder/commit/0653b4d0889668393633b850d9fb6038c56b3921))

## [1.110.1](https://git.panter.ch/catladder/catladder/compare/v1.110.0...v1.110.1) (2023-08-14)


### Bug Fixes

* node audit and test should not use build image ([a008667](https://git.panter.ch/catladder/catladder/commit/a008667a28f42e1ccbe5bbabf20aa2b5e6de0ec8))

# [1.110.0](https://git.panter.ch/catladder/catladder/compare/v1.109.2...v1.110.0) (2023-08-11)


### Features

* all build types can now specify a custom image ([e7ef37a](https://git.panter.ch/catladder/catladder/commit/e7ef37ac85a643d0022f02270978d31819c3f686))

## [1.109.2](https://git.panter.ch/catladder/catladder/compare/v1.109.1...v1.109.2) (2023-08-04)

## [1.109.1](https://git.panter.ch/catladder/catladder/compare/v1.109.0...v1.109.1) (2023-07-31)

# [1.109.0](https://git.panter.ch/catladder/catladder/compare/v1.108.1...v1.109.0) (2023-07-24)


### Features

* **cloudrun:** jobs can now specify timeout (defaults to 10min) ([2f7a4b4](https://git.panter.ch/catladder/catladder/commit/2f7a4b4ae22d4de216b6484628ed239826f53ad0))

## [1.108.1](https://git.panter.ch/catladder/catladder/compare/v1.108.0...v1.108.1) (2023-07-06)


### Bug Fixes

* **pipeline:** prefix hotflix slug with alpha chars to conform to k8s specs ([18cb8d8](https://git.panter.ch/catladder/catladder/commit/18cb8d8614d51acc8a16e6b7150f57d4764160a8))

# [1.108.0](https://git.panter.ch/catladder/catladder/compare/v1.107.2...v1.108.0) (2023-06-19)


### Features

* **cloud run:** use cpu boost for faster cold starts ([bbb818f](https://git.panter.ch/catladder/catladder/commit/bbb818f3fbe62e888da6195157bfdb5807693dd2))

## [1.107.2](https://git.panter.ch/catladder/catladder/compare/v1.107.1...v1.107.2) (2023-06-19)


### Bug Fixes

* **pipeline:** use branch name as hotfix slug ([4cc9594](https://git.panter.ch/catladder/catladder/commit/4cc959422946af05feb145911a488be9e450b299))

## [1.107.1](https://git.panter.ch/catladder/catladder/compare/v1.107.0...v1.107.1) (2023-06-13)

# [1.107.0](https://git.panter.ch/catladder/catladder/compare/v1.106.3...v1.107.0) (2023-06-08)


### Features

* **kube:** update cloud sql proxy to latest version ([4b28f1d](https://git.panter.ch/catladder/catladder/commit/4b28f1d2ac22cbb0de216d315dc672c4e3d21f99))

## [1.106.3](https://git.panter.ch/catladder/catladder/compare/v1.106.2...v1.106.3) (2023-06-08)

## [1.106.2](https://git.panter.ch/catladder/catladder/compare/v1.106.1...v1.106.2) (2023-05-25)

## [1.106.1](https://git.panter.ch/catladder/catladder/compare/v1.106.0...v1.106.1) (2023-05-25)

# [1.106.0](https://git.panter.ch/catladder/catladder/compare/v1.105.2...v1.106.0) (2023-05-17)


### Features

* **cli:** support cloud-sql-proxy 2.x ([675caed](https://git.panter.ch/catladder/catladder/commit/675caed25bf7a7c6a9d980656be4a81d567eab4d))

## [1.105.2](https://git.panter.ch/catladder/catladder/compare/v1.105.1...v1.105.2) (2023-05-03)


### Bug Fixes

* dotenv prints hidden env vars ([1e915e2](https://git.panter.ch/catladder/catladder/commit/1e915e242b7f1422fdf4d4bc38b390f597fdf6ff))

## [1.105.1](https://git.panter.ch/catladder/catladder/compare/v1.105.0...v1.105.1) (2023-05-02)


### Bug Fixes

* don't run build post install on custom deploy ([84b0442](https://git.panter.ch/catladder/catladder/commit/84b044248da2d3c63af5988c711f61a10c812ef8))

# [1.105.0](https://git.panter.ch/catladder/catladder/compare/v1.104.1...v1.105.0) (2023-05-02)


### Features

* allow to run command after yarn install for all jobs ([c5de17a](https://git.panter.ch/catladder/catladder/commit/c5de17aa94dc2cab6865e07534214844f7074061))

## [1.104.1](https://git.panter.ch/catladder/catladder/compare/v1.104.0...v1.104.1) (2023-04-30)

# [1.104.0](https://git.panter.ch/catladder/catladder/compare/v1.103.0...v1.104.0) (2023-04-30)


### Features

* add env.d.ts file creation option ([e0262e4](https://git.panter.ch/catladder/catladder/commit/e0262e40263d71c8c93e1dd1826bf2fda27843ff))

# [1.103.0](https://git.panter.ch/catladder/catladder/compare/v1.102.0...v1.103.0) (2023-04-20)


### Features

* **experimental:** dotenv ([8656dff](https://git.panter.ch/catladder/catladder/commit/8656dffe0502f8664b4bf8bec34d10ef46370b0c))

# [1.102.0](https://git.panter.ch/catladder/catladder/compare/v1.101.4...v1.102.0) (2023-04-20)


### Features

* job only env vars ([fc37e0d](https://git.panter.ch/catladder/catladder/commit/fc37e0dba2301d690ee4cbc14132f5471f9ccb1e))

## [1.101.4](https://git.panter.ch/catladder/catladder/compare/v1.101.3...v1.101.4) (2023-04-20)


### Performance Improvements

* increase memory limit for certain small jobs ([005713d](https://git.panter.ch/catladder/catladder/commit/005713dd0bd47c0b14817682b6e655728f1ae513))

## [1.101.3](https://git.panter.ch/catladder/catladder/compare/v1.101.2...v1.101.3) (2023-04-19)

## [1.101.2](https://git.panter.ch/catladder/catladder/compare/v1.101.1...v1.101.2) (2023-04-19)


### Bug Fixes

* **node-static:** broken nginx config ([60473b6](https://git.panter.ch/catladder/catladder/commit/60473b68c4dd36a62e21b2af1ef06d3467a15baa))

## [1.101.1](https://git.panter.ch/catladder/catladder/compare/v1.101.0...v1.101.1) (2023-04-18)


### Bug Fixes

* job does fail if repo contains nvmrc but image does not provide nvm ([14cf564](https://git.panter.ch/catladder/catladder/commit/14cf5640e0ac37800e94d6c8ef1182057dcc3485))
* update tests ([8d606de](https://git.panter.ch/catladder/catladder/commit/8d606de8b95207aca174b4de3aa57e5dca36d234))

# [1.101.0](https://git.panter.ch/catladder/catladder/compare/v1.100.2...v1.101.0) (2023-04-18)


### Features

* add build info environment variables ([4dd17ee](https://git.panter.ch/catladder/catladder/commit/4dd17ee115909b53e197a9dab6b9bd732e7dcc67))
* allow to set tags and cache options on build and deploy ([d6b2b8f](https://git.panter.ch/catladder/catladder/commit/d6b2b8f05c95f0f14187c3b1673bac4e74d05deb))

## [1.100.2](https://git.panter.ch/catladder/catladder/compare/v1.100.1...v1.100.2) (2023-04-14)


### Bug Fixes

* remove undefined props from gitlab job ([66ca133](https://git.panter.ch/catladder/catladder/commit/66ca13369bea65a6073b45ae33d454ab59553082))

## [1.100.1](https://git.panter.ch/catladder/catladder/compare/v1.100.0...v1.100.1) (2023-04-13)


### Bug Fixes

* **node-static:** add mjs mime type ([8865989](https://git.panter.ch/catladder/catladder/commit/88659890e0a779a3783a702194bce7719ff82513))

# [1.100.0](https://git.panter.ch/catladder/catladder/compare/v1.99.1...v1.100.0) (2023-04-12)


### Features

* add option for artifacts reports in custom test, lint, audit jobs ([03e0177](https://git.panter.ch/catladder/catladder/commit/03e0177ef08a6b1d2401d7e888f664de9a286214))

## [1.99.1](https://git.panter.ch/catladder/catladder/compare/v1.99.0...v1.99.1) (2023-04-12)


### Bug Fixes

* yarn berry does not work if its not a workspace setup ([205341d](https://git.panter.ch/catladder/catladder/commit/205341d4c1890a583183de0f3e8ddaf2f09e2134))

# [1.99.0](https://git.panter.ch/catladder/catladder/compare/v1.98.2...v1.99.0) (2023-04-12)


### Features

* **kube:** tolerations for mongodb ([bc2a338](https://git.panter.ch/catladder/catladder/commit/bc2a3387df55a5f07d3f1f630ff171d5360f712a))

## [1.98.2](https://git.panter.ch/catladder/catladder/compare/v1.98.1...v1.98.2) (2023-04-06)


### Bug Fixes

* **pipeline:** create build and custom jobs when deploy is disabled ([7b58db1](https://git.panter.ch/catladder/catladder/commit/7b58db1e2abd61fcd6dc625703d96e62f275423a))

## [1.98.1](https://git.panter.ch/catladder/catladder/compare/v1.98.0...v1.98.1) (2023-04-06)


### Bug Fixes

* **kubernetes:** deployement fails on newly (re-)setup kubernetes deploy type ([91b2d41](https://git.panter.ch/catladder/catladder/commit/91b2d4126cb07c5c030fa076f7b9c8737f3a98cf))

# [1.98.0](https://git.panter.ch/catladder/catladder/compare/v1.97.2...v1.98.0) (2023-04-05)


### Features

* **pipeline:** add sbom reporting with dependency track ([85ebd31](https://git.panter.ch/catladder/catladder/commit/85ebd31f1c1d4bdf4ccfed6af458c56f01e68380))

## [1.97.2](https://git.panter.ch/catladder/catladder/compare/v1.97.1...v1.97.2) (2023-03-27)

## [1.97.1](https://git.panter.ch/catladder/catladder/compare/v1.97.0...v1.97.1) (2023-03-27)

# [1.97.0](https://git.panter.ch/catladder/catladder/compare/v1.96.0...v1.97.0) (2023-03-24)


### Features

* share job services in test, lint, audit jobs ([7ca3605](https://git.panter.ch/catladder/catladder/commit/7ca360529030128bafc73535248921f7b97e5d19))

# [1.96.0](https://git.panter.ch/catladder/catladder/compare/v1.95.0...v1.96.0) (2023-03-22)


### Bug Fixes

* slightly alter ([28af10c](https://git.panter.ch/catladder/catladder/commit/28af10cfa5afd173828e8bebe0736f133f173ce8))


### Features

* **cli:** cloud sql proxy now shows different string formats ([defeed7](https://git.panter.ch/catladder/catladder/commit/defeed7a4e4e352bb206478b0dc6e5d347898701))

# [1.95.0](https://git.panter.ch/catladder/catladder/compare/v1.94.2...v1.95.0) (2023-03-20)


### Features

* add test, lint, audit jobs for custom type ([de1c1d2](https://git.panter.ch/catladder/catladder/commit/de1c1d21e5c902ccaa73a1581decf3958ed5fff7))

## [1.94.2](https://git.panter.ch/catladder/catladder/compare/v1.94.1...v1.94.2) (2023-03-06)


### Bug Fixes

* add mising options for coverage_report type ([78ea52b](https://git.panter.ch/catladder/catladder/commit/78ea52b7e66dbc3a95ca992bd7fa87c439aebd83))
* **pipeline:** typings of gitlab artifact report types ([07fbe5c](https://git.panter.ch/catladder/catladder/commit/07fbe5cd9181577c997a2b0eb04157f9f47966b6))

## [1.94.1](https://git.panter.ch/catladder/catladder/compare/v1.94.0...v1.94.1) (2023-03-06)


### Bug Fixes

* **cloud run:** jobs cannot be deleted on review stop when a job is still running ([8ee27ff](https://git.panter.ch/catladder/catladder/commit/8ee27ffefb00377a394b7309ec9e133fdb9d0920))

# [1.94.0](https://git.panter.ch/catladder/catladder/compare/v1.93.1...v1.94.0) (2023-03-03)


### Features

* **cloudrun:** scheduled jobs can now define how many times they retry ([6fc5cb4](https://git.panter.ch/catladder/catladder/commit/6fc5cb4ec11c5325feead768df0ad13a7440a86b))

## [1.93.1](https://git.panter.ch/catladder/catladder/compare/v1.93.0...v1.93.1) (2023-02-28)


### Bug Fixes

* **cli:** only propose running pods to shell into ([de1ff2f](https://git.panter.ch/catladder/catladder/commit/de1ff2f107665f7542ccf7e761198dcb85048318))

# [1.93.0](https://git.panter.ch/catladder/catladder/compare/v1.92.0...v1.93.0) (2023-02-23)


### Features

* **node-static:** create unprivileged nginx container for increased security ([c142365](https://git.panter.ch/catladder/catladder/commit/c1423652556d66de78cb060109a271fdea85d47d))

# [1.92.0](https://git.panter.ch/catladder/catladder/compare/v1.91.3...v1.92.0) (2023-02-20)


### Features

* force release also for hotfix branches ([9ffcb12](https://git.panter.ch/catladder/catladder/commit/9ffcb1216f1f4f6feafebda94c01528df3cbffe5))

## [1.91.3](https://git.panter.ch/catladder/catladder/compare/v1.91.2...v1.91.3) (2023-02-20)


### Bug Fixes

* if repo is using git-lfs ([0ba3abf](https://git.panter.ch/catladder/catladder/commit/0ba3abfcf01d13e452d0cc4a129a8715fea2518a))

## [1.91.2](https://git.panter.ch/catladder/catladder/compare/v1.91.1...v1.91.2) (2023-02-17)


### Bug Fixes

* **cloud run:** any error in stop script will prevent rest of stop script from running ([c5b1754](https://git.panter.ch/catladder/catladder/commit/c5b17545cf3f6b0d64cfe33e60ab2d2af0ad6cee))

## [1.91.1](https://git.panter.ch/catladder/catladder/compare/v1.91.0...v1.91.1) (2023-02-17)


### Bug Fixes

* don't use cloudsqlProxyCredentials as its not needed and might be wrong ([351d46f](https://git.panter.ch/catladder/catladder/commit/351d46f5041b95bf19f785f8e53ec9f7ec2852fa))
* error in db delete is surpressed ([dc247fd](https://git.panter.ch/catladder/catladder/commit/dc247fdd41f2d5f4479735351e5a2f0fad9bfb28))

# [1.91.0](https://git.panter.ch/catladder/catladder/compare/v1.90.0...v1.91.0) (2023-02-17)


### Features

* **kube:** new cloudsql config that is similar to the one from cloudRun ([032ef73](https://git.panter.ch/catladder/catladder/commit/032ef73b4098340abe2afe5f14b04b8bc51fb416))

# [1.90.0](https://git.panter.ch/catladder/catladder/compare/v1.89.4...v1.90.0) (2023-02-16)


### Bug Fixes

* **custom deploy:** stopScript does not work ([c698737](https://git.panter.ch/catladder/catladder/commit/c698737600e20e60c19173f9b7bde26e783ad4cd))


### Features

* hide GCLOUD_DEPLOY_credentialsKey from config-secrets ([76519b6](https://git.panter.ch/catladder/catladder/commit/76519b66c61c2f6e9455c481a90d9961e88b80a6))

## [1.89.4](https://git.panter.ch/catladder/catladder/compare/v1.89.3...v1.89.4) (2023-02-14)


### Bug Fixes

* lock semantic release gitlab ([b7c3d58](https://git.panter.ch/catladder/catladder/commit/b7c3d58728c81451a9b496785574d30ec4b27070))

## [1.89.3](https://git.panter.ch/catladder/catladder/compare/v1.89.2...v1.89.3) (2023-02-09)

## [1.89.2](https://git.panter.ch/catladder/catladder/compare/v1.89.1...v1.89.2) (2023-02-09)

## [1.89.1](https://git.panter.ch/catladder/catladder/compare/v1.89.0...v1.89.1) (2023-02-08)

# [1.89.0](https://git.panter.ch/catladder/catladder/compare/v1.88.0...v1.89.0) (2023-02-03)


### Features

* **kube:** customize command in application ([59ed84c](https://git.panter.ch/catladder/catladder/commit/59ed84ccf66d76f8aff330a5cf746ee39b04d6c6))

# [1.88.0](https://git.panter.ch/catladder/catladder/compare/v1.87.0...v1.88.0) (2023-02-03)


### Features

* needs can now reference other components ([aae6e67](https://git.panter.ch/catladder/catladder/commit/aae6e67d62132a6e96290e9ee1b36ee2900b7e0e))

# [1.87.0](https://git.panter.ch/catladder/catladder/compare/v1.86.0...v1.87.0) (2023-02-02)


### Features

* **custom build:** allow to set job cache ([75ccd35](https://git.panter.ch/catladder/catladder/commit/75ccd35736c3a8f07c0ffa568662e6f13e0d1717))

# [1.86.0](https://git.panter.ch/catladder/catladder/compare/v1.85.0...v1.86.0) (2023-02-01)


### Features

* **pipeine:** allow entrypoint override on all job images ([8888903](https://git.panter.ch/catladder/catladder/commit/8888903a5279b7596b63c89bcdbde59bc165ad2c))

# [1.85.0](https://git.panter.ch/catladder/catladder/compare/v1.84.0...v1.85.0) (2023-02-01)


### Features

* **cli:** add gitlab topic on project setup to improve discovery ([cda30de](https://git.panter.ch/catladder/catladder/commit/cda30ded4e72223a8514d81bbf85eb62c3462971))

# [1.84.0](https://git.panter.ch/catladder/catladder/compare/v1.83.2...v1.84.0) (2023-01-31)


### Features

* **deploy-k8s:** add support for a custom helm chart ([374de9e](https://git.panter.ch/catladder/catladder/commit/374de9e574d69945d04330e6dfa6a15886c87151))

## [1.83.2](https://git.panter.ch/catladder/catladder/compare/v1.83.1...v1.83.2) (2023-01-31)

## [1.83.1](https://git.panter.ch/catladder/catladder/compare/v1.83.0...v1.83.1) (2023-01-27)


### Bug Fixes

* **rails:** add default start command ([300c1e0](https://git.panter.ch/catladder/catladder/commit/300c1e03a4672feded3dc0a788f3bc4de5b0b75f))

# [1.83.0](https://git.panter.ch/catladder/catladder/compare/v1.82.2...v1.83.0) (2023-01-27)


### Features

* **cloud run:** you can now change the db base name ([064ce68](https://git.panter.ch/catladder/catladder/commit/064ce68fee66b69e703943ab6893f8eebb05afbe))

## [1.82.2](https://git.panter.ch/catladder/catladder/compare/v1.82.1...v1.82.2) (2023-01-26)


### Bug Fixes

* **cloud run:** removing command does not change it once the service is deployed ([710f75f](https://git.panter.ch/catladder/catladder/commit/710f75f12c0a8ade869f8e6e0be4b654d4b32d6e))

## [1.82.1](https://git.panter.ch/catladder/catladder/compare/v1.82.0...v1.82.1) (2023-01-25)


### Bug Fixes

* **cloud run:** min/max instance keep last value if undefined ([619b31f](https://git.panter.ch/catladder/catladder/commit/619b31f222302b834850d7b862658de607a0704d))

# [1.82.0](https://git.panter.ch/catladder/catladder/compare/v1.81.5...v1.82.0) (2023-01-25)


### Features

* **cloud run:** allow to specify container memory ([5d321f0](https://git.panter.ch/catladder/catladder/commit/5d321f012a1a2abe8f36e7cfd8757f57e3c3c0ec))

## [1.81.5](https://git.panter.ch/catladder/catladder/compare/v1.81.4...v1.81.5) (2023-01-24)

## [1.81.4](https://git.panter.ch/catladder/catladder/compare/v1.81.3...v1.81.4) (2023-01-24)

## [1.81.3](https://git.panter.ch/catladder/catladder/compare/v1.81.2...v1.81.3) (2023-01-23)


### Bug Fixes

* always set either cpu-throttling (the default) or no-cpu-throttling ([8b09a18](https://git.panter.ch/catladder/catladder/commit/8b09a188d43f194eb59897da159c758c64f8f144))

## [1.81.2](https://git.panter.ch/catladder/catladder/compare/v1.81.1...v1.81.2) (2023-01-23)

## [1.81.1](https://git.panter.ch/catladder/catladder/compare/v1.81.0...v1.81.1) (2023-01-20)


### Bug Fixes

* **kube:** cluster cannot scale down ([83c6703](https://git.panter.ch/catladder/catladder/commit/83c6703d94c8b4d7a5e37a3a650e18ceda5e9ce3))
* **kube:** remove unessecary exit trap ([0926970](https://git.panter.ch/catladder/catladder/commit/0926970a0c22b6bbe59389b28c30bebcc7b02d26))

# [1.81.0](https://git.panter.ch/catladder/catladder/compare/v1.80.4...v1.81.0) (2023-01-20)


### Features

* cloud run port forward ([7bf3072](https://git.panter.ch/catladder/catladder/commit/7bf3072741eadcb784d9de14f289475474248a55))
* **cloud run:** allow to specify --no-allow-unauthenticated ([5726cc4](https://git.panter.ch/catladder/catladder/commit/5726cc4794a2a067eb0eef9beada49b37cc7ea00))

## [1.80.4](https://git.panter.ch/catladder/catladder/compare/v1.80.3...v1.80.4) (2023-01-20)

## [1.80.3](https://git.panter.ch/catladder/catladder/compare/v1.80.2...v1.80.3) (2023-01-19)

## [1.80.2](https://git.panter.ch/catladder/catladder/compare/v1.80.1...v1.80.2) (2023-01-19)

## [1.80.1](https://git.panter.ch/catladder/catladder/compare/v1.80.0...v1.80.1) (2023-01-19)

# [1.80.0](https://git.panter.ch/catladder/catladder/compare/v1.79.0...v1.80.0) (2023-01-19)


### Features

* **mongodb:** expire snapshots after a while ([1836752](https://git.panter.ch/catladder/catladder/commit/1836752bd983fc6c0fc76e3d12e7a9cb58205555))

# [1.79.0](https://git.panter.ch/catladder/catladder/compare/v1.78.1...v1.79.0) (2023-01-18)


### Features

* **kube:** autorollback failed deployments on review branches ([0bb4209](https://git.panter.ch/catladder/catladder/commit/0bb42099c05714329b8af42948f3f81ba8a9ac76))

## [1.78.1](https://git.panter.ch/catladder/catladder/compare/v1.78.0...v1.78.1) (2023-01-18)

# [1.78.0](https://git.panter.ch/catladder/catladder/compare/v1.77.2...v1.78.0) (2023-01-18)


### Features

* **kube:** allow to disable jobs and cronjobs ([0e2b472](https://git.panter.ch/catladder/catladder/commit/0e2b472ab24571e3df410fc0c9a15836c3db366f))

## [1.77.2](https://git.panter.ch/catladder/catladder/compare/v1.77.1...v1.77.2) (2023-01-18)

## [1.77.1](https://git.panter.ch/catladder/catladder/compare/v1.77.0...v1.77.1) (2023-01-18)

# [1.77.0](https://git.panter.ch/catladder/catladder/compare/v1.76.2...v1.77.0) (2023-01-16)


### Features

* **pipeline:** add support for multiple instances of the same custom job ([4ba2432](https://git.panter.ch/catladder/catladder/commit/4ba2432f7fbe373e76d7f1e775fe7682a23ed8b1))

## [1.76.2](https://git.panter.ch/catladder/catladder/compare/v1.76.1...v1.76.2) (2023-01-16)


### Bug Fixes

* **pipeline:** slugify cache key in case component is in subdirectory ([f41fc34](https://git.panter.ch/catladder/catladder/commit/f41fc34fb9128a03ed4b7118723a82574aad464e))

## [1.76.1](https://git.panter.ch/catladder/catladder/compare/v1.76.0...v1.76.1) (2023-01-10)


### Bug Fixes

* **kube:** mongodb wrong type ([d52d365](https://git.panter.ch/catladder/catladder/commit/d52d3655631f5928104056756a5fab832adcf402))

# [1.76.0](https://git.panter.ch/catladder/catladder/compare/v1.75.5...v1.76.0) (2023-01-10)


### Features

* allow to specify db username ([2a759f4](https://git.panter.ch/catladder/catladder/commit/2a759f407c7e62fe17023a855859172837106cec))

## [1.75.5](https://git.panter.ch/catladder/catladder/compare/v1.75.4...v1.75.5) (2023-01-10)


### Bug Fixes

* pin semantic release to 19 as 20 uses node 18. ([f3a3750](https://git.panter.ch/catladder/catladder/commit/f3a3750fcaa0d2204285c67879bdf1bc3ddfbd6f))

## [1.75.4](https://git.panter.ch/catladder/catladder/compare/v1.75.3...v1.75.4) (2023-01-09)

## [1.75.3](https://git.panter.ch/catladder/catladder/compare/v1.75.2...v1.75.3) (2023-01-05)


### Bug Fixes

* **rails:** sed command escapes for git repo replacement ([e721743](https://git.panter.ch/catladder/catladder/commit/e7217433dd7dbc988386d5e0757a91e5c55c331f))

## [1.75.2](https://git.panter.ch/catladder/catladder/compare/v1.75.1...v1.75.2) (2023-01-05)


### Bug Fixes

* force release job shown after release commit ([0ea6279](https://git.panter.ch/catladder/catladder/commit/0ea627924650b1fdb95b6816ba0c428de036a3db))

## [1.75.1](https://git.panter.ch/catladder/catladder/compare/v1.75.0...v1.75.1) (2023-01-04)


### Bug Fixes

* force release only on main branch ([6c20eab](https://git.panter.ch/catladder/catladder/commit/6c20eabfa69f533ae7cc6b14bc5c9b958fa70f43))

# [1.75.0](https://git.panter.ch/catladder/catladder/compare/v1.74.0...v1.75.0) (2023-01-03)


### Features

* allow to force a new release independent on pipeline status ([a1be1c6](https://git.panter.ch/catladder/catladder/commit/a1be1c6b60812fb492313a4b802ae2b9c096e702))

# [1.74.0](https://git.panter.ch/catladder/catladder/compare/v1.73.0...v1.74.0) (2023-01-03)


### Features

* **cli:** restore db command now supports local db as source or target ([f23b236](https://git.panter.ch/catladder/catladder/commit/f23b2362e1a4883dda5da3b41943c2d54c721a4a))

# [1.73.0](https://git.panter.ch/catladder/catladder/compare/v1.72.0...v1.73.0) (2023-01-03)


### Bug Fixes

* accidential merge conflict ([18fe87b](https://git.panter.ch/catladder/catladder/commit/18fe87b8bb8e6126793c252cdecd46068c653612))
* cache missing in custom job ([6bca300](https://git.panter.ch/catladder/catladder/commit/6bca300ea7ffe1ca82cb18067cceabf77f7618db))


### Features

* remove prisma1 deploy job. This anyway did not work and was only used in one project which has now a workaround ([e2178f4](https://git.panter.ch/catladder/catladder/commit/e2178f40616ea88b7b8ce4de3c97a974c0a5da66))

# [1.72.0](https://git.panter.ch/catladder/catladder/compare/v1.71.0...v1.72.0) (2022-12-28)


### Features

* **custom deploy job:** allow to specify cache ([33d4592](https://git.panter.ch/catladder/catladder/commit/33d4592466ee048ff04a99563eff006f6ff47945))

# [1.71.0](https://git.panter.ch/catladder/catladder/compare/v1.70.0...v1.71.0) (2022-12-28)


### Features

* **custom deploy job:** custom deploy supports now custom image ([fc4475f](https://git.panter.ch/catladder/catladder/commit/fc4475f017a8e9fe158ca91b5cb10b410a805759))

# [1.70.0](https://git.panter.ch/catladder/catladder/compare/v1.69.0...v1.70.0) (2022-12-28)


### Features

* **cli:** command to copy a cloud sql instance to another ([c3e3046](https://git.panter.ch/catladder/catladder/commit/c3e304655b860f467d7cd82914f206d70c8a1f14))

# [1.69.0](https://git.panter.ch/catladder/catladder/compare/v1.68.0...v1.69.0) (2022-12-28)


### Bug Fixes

* **rails:** docker image env vars ([5c045e0](https://git.panter.ch/catladder/catladder/commit/5c045e0e87d32f3fb01f582eb0317f0ae313f20e))
* **rails:** suppress the HOST env variable as it breaks deployments on rails 6.0 and lower ([0c61eca](https://git.panter.ch/catladder/catladder/commit/0c61ecaddd91d2e73f6f4d46f3942ff54d11bf42))


### Features

* rails build ([e9e87a3](https://git.panter.ch/catladder/catladder/commit/e9e87a32570e23fed71bae481eb629a1bc1671ff))
* **rails:** add basic test stage jobs ([17b2278](https://git.panter.ch/catladder/catladder/commit/17b2278806e86f481ac53b1d2e973f0dee416a49))
* **rails:** add build vars support ([5639dac](https://git.panter.ch/catladder/catladder/commit/5639dacaeb6befb9ad8870e9b864b5bb42cc2b8c))

# [1.68.0](https://git.panter.ch/catladder/catladder/compare/v1.67.2...v1.68.0) (2022-12-22)


### Features

* **cloud run:** allow to specify additional services, e.g. for workers ([aa15686](https://git.panter.ch/catladder/catladder/commit/aa1568622015a62feccf0e73ab6d420e3a9f97b9))
* **cloudrun:** allow to set min, max and cpu allocation ([88d943e](https://git.panter.ch/catladder/catladder/commit/88d943e019aa372e1845dbe58189f29fa9613aa9))

## [1.67.2](https://git.panter.ch/catladder/catladder/compare/v1.67.1...v1.67.2) (2022-12-21)


### Bug Fixes

* starwars ([e52d663](https://git.panter.ch/catladder/catladder/commit/e52d6632bbea7f0729880e08b9aacb8beb857081))
* very important stuff ([1259766](https://git.panter.ch/catladder/catladder/commit/1259766c18e3009a423ecec3ecd43bd635eca342))

## [1.67.1](https://git.panter.ch/catladder/catladder/compare/v1.67.0...v1.67.1) (2022-12-18)


### Bug Fixes

* **pipeline:** add openssl dependency base-pipeline image ([2119ac2](https://git.panter.ch/catladder/catladder/commit/2119ac28043a36c7a460a741bfd5cfb6fd48e0e3))

# [1.67.0](https://git.panter.ch/catladder/catladder/compare/v1.66.1...v1.67.0) (2022-12-16)


### Features

* **cloud run:** dbAdditionalQueryParams can now be speciified ([7d7b68f](https://git.panter.ch/catladder/catladder/commit/7d7b68fa07f6bd9d8ea1eb3cf568dd3d9067ea4b))

## [1.66.1](https://git.panter.ch/catladder/catladder/compare/v1.66.0...v1.66.1) (2022-12-16)


### Bug Fixes

* **cloud-run:** wrong job url in trigger env var ([c6343c5](https://git.panter.ch/catladder/catladder/commit/c6343c508b52ceb7625f8924881eaa392d9093b6))

# [1.66.0](https://git.panter.ch/catladder/catladder/compare/v1.65.1...v1.66.0) (2022-12-15)


### Features

* add option for extending artifacts reports ([b56aac3](https://git.panter.ch/catladder/catladder/commit/b56aac3e7cff2b60ed198bddb5677314b6b14a47))

## [1.65.1](https://git.panter.ch/catladder/catladder/compare/v1.65.0...v1.65.1) (2022-12-08)


### Bug Fixes

* **prisma1 legacy:** wait before try to deploy ([a3cf9c2](https://git.panter.ch/catladder/catladder/commit/a3cf9c2c72d2420a39c371c0c0180f4a687722f7))

# [1.65.0](https://git.panter.ch/catladder/catladder/compare/v1.64.2...v1.65.0) (2022-12-02)


### Features

* **pipeline:** add some more artifact and custom job options ([82c00e9](https://git.panter.ch/catladder/catladder/commit/82c00e9ec529173d0bf932055cb8a8aa7eaa07cf))

## [1.64.2](https://git.panter.ch/catladder/catladder/compare/v1.64.1...v1.64.2) (2022-12-02)


### Bug Fixes

* **cli:** support migrating jobs in dictionary format ([7288f39](https://git.panter.ch/catladder/catladder/commit/7288f396607c8128836ed7974cbddc4afbd8add8))

## [1.64.1](https://git.panter.ch/catladder/catladder/compare/v1.64.0...v1.64.1) (2022-12-02)


### Bug Fixes

* **pipeline:** make job service command optional ([d766e40](https://git.panter.ch/catladder/catladder/commit/d766e40d1f15a888447ce1664587d7605a42ac84))

# [1.64.0](https://git.panter.ch/catladder/catladder/compare/v1.63.0...v1.64.0) (2022-11-29)


### Features

* **kube:** increase helm timeout ([dba18e6](https://git.panter.ch/catladder/catladder/commit/dba18e64604ee808be3a74cb8ff877faa02a7aa9))

# [1.63.0](https://git.panter.ch/catladder/catladder/compare/v1.62.1...v1.63.0) (2022-11-29)


### Features

* **cloudrun:** job schedule ([4f1268c](https://git.panter.ch/catladder/catladder/commit/4f1268c56ed64d987bf355137525325a51010ccc))
* **custom build job:** allow to specify jobServices on custom build job ([2d26ea2](https://git.panter.ch/catladder/catladder/commit/2d26ea20c5e6c697bcdf60925e2c9f85f05d22bc))

## [1.62.1](https://git.panter.ch/catladder/catladder/compare/v1.62.0...v1.62.1) (2022-11-17)


### Bug Fixes

* **catenv:** do not throw when env is disabled ([7c0e2c7](https://git.panter.ch/catladder/catladder/commit/7c0e2c743f8d8358ab4cf07d1ee90d6563f13810))

# [1.62.0](https://git.panter.ch/catladder/catladder/compare/v1.61.2...v1.62.0) (2022-11-16)


### Features

* expose DATABASE_JDBC_URL ([e085519](https://git.panter.ch/catladder/catladder/commit/e08551907ceb2cb0b4cc7c9ce7c70981b9bf18a7))

## [1.61.2](https://git.panter.ch/catladder/catladder/compare/v1.61.1...v1.61.2) (2022-11-16)

## [1.61.1](https://git.panter.ch/catladder/catladder/compare/v1.61.0...v1.61.1) (2022-11-16)

# [1.61.0](https://git.panter.ch/catladder/catladder/compare/v1.60.0...v1.61.0) (2022-11-16)


### Features

* DATABASE_URL_NO_PW for libs that do not accept full connection strings (looking at you, spring boot) ([752fde5](https://git.panter.ch/catladder/catladder/commit/752fde5b63f1bf21027f15ffb0fdb19ceaea6990))

# [1.60.0](https://git.panter.ch/catladder/catladder/compare/v1.59.1...v1.60.0) (2022-11-16)


### Bug Fixes

* deploy fails if job name contains dash ([332b079](https://git.panter.ch/catladder/catladder/commit/332b079a88e8c8e7cc271da580aff6ed8b4d2303))


### Features

* **cloudrun:** basic support for cloud sql ([5ebc657](https://git.panter.ch/catladder/catladder/commit/5ebc657d22767cf7881be9119736ead8549cf018))

## [1.59.1](https://git.panter.ch/catladder/catladder/compare/v1.59.0...v1.59.1) (2022-11-15)


### Bug Fixes

* **cloudRun:** fails on deleting jobs on stop... again 🤦‍♂️ ([1060ad3](https://git.panter.ch/catladder/catladder/commit/1060ad3a0dff484ddedd1ba79e83adf481e1b6ec))

# [1.59.0](https://git.panter.ch/catladder/catladder/compare/v1.58.1...v1.59.0) (2022-11-15)


### Features

* **build:** custom docker type ([ab77ebf](https://git.panter.ch/catladder/catladder/commit/ab77ebf755c2abf2497ed68df14dcd6d27b0edec))

## [1.58.1](https://git.panter.ch/catladder/catladder/compare/v1.58.0...v1.58.1) (2022-11-15)


### Bug Fixes

* **cloudRun:** jobs are not properly removed on stop ([8cd7e9c](https://git.panter.ch/catladder/catladder/commit/8cd7e9cce6378cfd3a27f71a4a995c2218fd9fb7))

# [1.58.0](https://git.panter.ch/catladder/catladder/compare/v1.57.1...v1.58.0) (2022-11-15)


### Features

* allow (simple) custom build jobs ([a8796ed](https://git.panter.ch/catladder/catladder/commit/a8796ed9294f1dba99f5f34a4a4e75b4d9b614bb))

## [1.57.1](https://git.panter.ch/catladder/catladder/compare/v1.57.0...v1.57.1) (2022-11-15)


### Bug Fixes

* add missing dep ([3cb199b](https://git.panter.ch/catladder/catladder/commit/3cb199ba6ea695541aec68edaed1aad44d04c480))

# [1.57.0](https://git.panter.ch/catladder/catladder/compare/v1.56.1...v1.57.0) (2022-11-15)


### Features

* allow to specify custom envs to workaround a typescirpt limitation ([74585a9](https://git.panter.ch/catladder/catladder/commit/74585a900a2117a4d59bcc59b13255a8c69e1560))

## [1.56.1](https://git.panter.ch/catladder/catladder/compare/v1.56.0...v1.56.1) (2022-11-14)


### Bug Fixes

* **cloudRun:** stop job does not delete services ([8835fbc](https://git.panter.ch/catladder/catladder/commit/8835fbc46a7268a9f723a1f717b6b0dc342181fe))

# [1.56.0](https://git.panter.ch/catladder/catladder/compare/v1.55.1...v1.56.0) (2022-11-14)


### Bug Fixes

* remove accidential commit ([c4786f8](https://git.panter.ch/catladder/catladder/commit/c4786f8d984b3e263f45a853ad1cb52a6b72ff67))


### Features

* basic support for cloud run ([6a73435](https://git.panter.ch/catladder/catladder/commit/6a73435fb927f7051c767a206b6a6d413e752027))

## [1.55.1](https://git.panter.ch/catladder/catladder/compare/v1.55.0...v1.55.1) (2022-11-14)

# [1.55.0](https://git.panter.ch/catladder/catladder/compare/v1.54.0...v1.55.0) (2022-11-14)


### Features

* add jobs to cloud-run ([6b15c77](https://git.panter.ch/catladder/catladder/commit/6b15c770b8b6eeb67857f6bd7f38ed1320e73e04))

# [1.54.0](https://git.panter.ch/catladder/catladder/compare/v1.53.0...v1.54.0) (2022-11-10)


### Features

* **cloud-run:** allow to deploy cloud run jobs ([368846a](https://git.panter.ch/catladder/catladder/commit/368846adea738abfcf23f4b7b294c04f9813be00))

# [1.53.0](https://git.panter.ch/catladder/catladder/compare/v1.52.2...v1.53.0) (2022-11-10)


### Features

* **cli:** allow to clear backups ([6a81d84](https://git.panter.ch/catladder/catladder/commit/6a81d84f0f9cc0d12b6b72aef510b1d5a1163dc8))

## [1.52.2](https://git.panter.ch/catladder/catladder/compare/v1.52.1...v1.52.2) (2022-11-05)


### Bug Fixes

* **cloudRun:** do not mask service suffix ([0a548b2](https://git.panter.ch/catladder/catladder/commit/0a548b20504045d93f7acc4bd4afe7d0e507e349))
* keep masked in backup ([7b4a3dd](https://git.panter.ch/catladder/catladder/commit/7b4a3dd5f60276721ed9e570657357527badb2b6))

## [1.52.1](https://git.panter.ch/catladder/catladder/compare/v1.52.0...v1.52.1) (2022-11-05)

# [1.52.0](https://git.panter.ch/catladder/catladder/compare/v1.51.1...v1.52.0) (2022-10-31)


### Features

* **node-static:** add default security headers ([b65f36e](https://git.panter.ch/catladder/catladder/commit/b65f36e412ce33e1a5d4ee2694a6c647fedbee7f))

## [1.51.1](https://git.panter.ch/catladder/catladder/compare/v1.51.0...v1.51.1) (2022-10-24)


### Bug Fixes

* trigger full pipeline on hotfix branch ([3147f63](https://git.panter.ch/catladder/catladder/commit/3147f6346a0cecf6f33569cc0b38aacb2a4f86a1))

# [1.51.0](https://git.panter.ch/catladder/catladder/compare/v1.50.2...v1.51.0) (2022-10-19)


### Bug Fixes

* **kube:** increase deploy timeout ([001e545](https://git.panter.ch/catladder/catladder/commit/001e545906687f734f349bf1e6a5e280318fa7e1))
* prisma legacy deploy ([d5c891d](https://git.panter.ch/catladder/catladder/commit/d5c891d902e03d2a0488bfda60f3425e338e25ee))


### Features

* no longer trigger dev release on tagged releases ([0327107](https://git.panter.ch/catladder/catladder/commit/032710730c52aca40c0531e8db62711203b7df26))

## [1.50.2](https://git.panter.ch/catladder/catladder/compare/v1.50.1...v1.50.2) (2022-10-18)

## [1.50.1](https://git.panter.ch/catladder/catladder/compare/v1.50.0...v1.50.1) (2022-10-05)

# [1.50.0](https://git.panter.ch/catladder/catladder/compare/v1.49.4...v1.50.0) (2022-10-03)


### Features

* stop jobs can also be triggered when deployment failed ([f018a40](https://git.panter.ch/catladder/catladder/commit/f018a4081652dfea9777412aef64d385f6a50d45))

## [1.49.4](https://git.panter.ch/catladder/catladder/compare/v1.49.3...v1.49.4) (2022-09-27)

## [1.49.3](https://git.panter.ch/catladder/catladder/compare/v1.49.2...v1.49.3) (2022-09-26)

## [1.49.2](https://git.panter.ch/catladder/catladder/compare/v1.49.1...v1.49.2) (2022-09-26)


### Bug Fixes

* **meteor:** maybe improve build time ([7dba80c](https://git.panter.ch/catladder/catladder/commit/7dba80cd1a37e56d1d3824ed9e1e7552f912c861))

## [1.49.1](https://git.panter.ch/catladder/catladder/compare/v1.49.0...v1.49.1) (2022-09-22)


### Bug Fixes

* increase timeout to 10min (default is 5min) ([0ba85af](https://git.panter.ch/catladder/catladder/commit/0ba85af21623530caa2005a8b237683da9213986))

# [1.49.0](https://git.panter.ch/catladder/catladder/compare/v1.48.2...v1.49.0) (2022-09-20)


### Features

* remove update notifier ([ecee5ee](https://git.panter.ch/catladder/catladder/commit/ecee5eea51feadb56a40d68c270f155be431a910))

## [1.48.2](https://git.panter.ch/catladder/catladder/compare/v1.48.1...v1.48.2) (2022-09-20)


### Bug Fixes

* always expose a canonical url ([e5e0296](https://git.panter.ch/catladder/catladder/commit/e5e0296fa065d223f0b7288ede1a7f95b4c6e9d3))
* more logging ([fdec7ec](https://git.panter.ch/catladder/catladder/commit/fdec7ec612bf93d2a0351e4b6efad403616756fb))

## [1.48.1](https://git.panter.ch/catladder/catladder/compare/v1.48.0...v1.48.1) (2022-09-20)


### Bug Fixes

* does not work with yarn2 ([c079d76](https://git.panter.ch/catladder/catladder/commit/c079d764278fed08f8a75904a7f13bfd59397c5d))

# [1.48.0](https://git.panter.ch/catladder/catladder/compare/v1.47.1...v1.48.0) (2022-09-19)


### Features

* **cloudrun:** open dashboard ([8e6e080](https://git.panter.ch/catladder/catladder/commit/8e6e0805ec0df54101c86aa03878733a60404e8f))

## [1.47.1](https://git.panter.ch/catladder/catladder/compare/v1.47.0...v1.47.1) (2022-09-19)


### Bug Fixes

* **cloudrun:** make sure service name is lowercase ([8baf8f3](https://git.panter.ch/catladder/catladder/commit/8baf8f32c867e325f91a705a377ae82c1268be47))
* **cloudrun:** url wrong ([39609fd](https://git.panter.ch/catladder/catladder/commit/39609fd6f3d3318d97f19a97bc7da18f86088411))

# [1.47.0](https://git.panter.ch/catladder/catladder/compare/v1.46.0...v1.47.0) (2022-09-19)


### Bug Fixes

* broken ([90605e1](https://git.panter.ch/catladder/catladder/commit/90605e10e021f94bc8342fc495d4bdeca950d0f4))


### Features

* **cloudrun:** use fullName as service name ([80da672](https://git.panter.ch/catladder/catladder/commit/80da6721fae8111c6b91f31881e8f8ba37c520b6))

# [1.46.0](https://git.panter.ch/catladder/catladder/compare/v1.45.0...v1.46.0) (2022-09-19)


### Features

* increase autostop time ([582c181](https://git.panter.ch/catladder/catladder/commit/582c181cafbd22f53808665dc5cb16e03ae276ff))

# [1.45.0](https://git.panter.ch/catladder/catladder/compare/v1.44.1...v1.45.0) (2022-09-19)


### Features

* deploy type that adds a docker tag ([8dd0a89](https://git.panter.ch/catladder/catladder/commit/8dd0a89ce844a16baf0491fb286baa8ffb123d6b))

## [1.44.1](https://git.panter.ch/catladder/catladder/compare/v1.44.0...v1.44.1) (2022-09-19)


### Bug Fixes

* cloud run does not stop on merge ([24bccda](https://git.panter.ch/catladder/catladder/commit/24bccda4358b6fc2b2e9980eafe29df21cfdb4b5))

# [1.44.0](https://git.panter.ch/catladder/catladder/compare/v1.43.0...v1.44.0) (2022-09-19)


### Features

* google cloud run support ([b6a775a](https://git.panter.ch/catladder/catladder/commit/b6a775a10dc04a3fbf5eec53f41723a5f4a62506))

# [1.43.0](https://git.panter.ch/catladder/catladder/compare/v1.42.2...v1.43.0) (2022-09-19)


### Features

* **custom deploy:** custom deploy can now define whether it requires yarn install ([b997836](https://git.panter.ch/catladder/catladder/commit/b9978361e4ed48c8dc295687406a5a4dd236333d))

## [1.42.2](https://git.panter.ch/catladder/catladder/compare/v1.42.1...v1.42.2) (2022-09-19)

## [1.42.1](https://git.panter.ch/catladder/catladder/compare/v1.42.0...v1.42.1) (2022-09-19)

# [1.42.0](https://git.panter.ch/catladder/catladder/compare/v1.41.4...v1.42.0) (2022-09-19)


### Features

* **custom deploy:** allow to specify image ([e3fce8c](https://git.panter.ch/catladder/catladder/commit/e3fce8c3fb77de4cff4bb3dacd3c63c359fb750a))

## [1.41.4](https://git.panter.ch/catladder/catladder/compare/v1.41.3...v1.41.4) (2022-09-16)

## [1.41.3](https://git.panter.ch/catladder/catladder/compare/v1.41.2...v1.41.3) (2022-09-13)

## [1.41.2](https://git.panter.ch/catladder/catladder/compare/v1.41.1...v1.41.2) (2022-09-13)


### Bug Fixes

* problem with update notifier ([d50fae6](https://git.panter.ch/catladder/catladder/commit/d50fae6c8cf62d184576b9e5fb3ed53435d2141e))

## [1.41.1](https://git.panter.ch/catladder/catladder/compare/v1.41.0...v1.41.1) (2022-09-13)

# [1.41.0](https://git.panter.ch/catladder/catladder/compare/v1.40.4...v1.41.0) (2022-09-13)


### Features

* less (nearly no) runtime dependencies for cli and pipeline ([db2f553](https://git.panter.ch/catladder/catladder/commit/db2f553f5df6a72667bee99470f30e96575d182a))

## [1.40.4](https://git.panter.ch/catladder/catladder/compare/v1.40.3...v1.40.4) (2022-09-12)

## [1.40.3](https://git.panter.ch/catladder/catladder/compare/v1.40.2...v1.40.3) (2022-09-09)


### Bug Fixes

* **cli:** does not work with https clones ([00323ce](https://git.panter.ch/catladder/catladder/commit/00323cef898cb3a3f87eae0e34a3902e622b83f7))

## [1.40.2](https://git.panter.ch/catladder/catladder/compare/v1.40.1...v1.40.2) (2022-09-02)


### Bug Fixes

* add missing type in worker def ([72e9c10](https://git.panter.ch/catladder/catladder/commit/72e9c10e21f70db9ff254fceb6355e7a65b96e76))

## [1.40.1](https://git.panter.ch/catladder/catladder/compare/v1.40.0...v1.40.1) (2022-09-01)


### Bug Fixes

* **cli:** give hint which role to select for semantic relase token ([7a9cf92](https://git.panter.ch/catladder/catladder/commit/7a9cf92edeb66eb71290b845b5462fc3ec2b1b82))

# [1.40.0](https://git.panter.ch/catladder/catladder/compare/v1.39.2...v1.40.0) (2022-09-01)


### Bug Fixes

* improvements for disabling application ([5748659](https://git.panter.ch/catladder/catladder/commit/57486594bdd87df48f6c1f966c73332c699d7232))


### Features

* **kube:** allow to get other services url into an env var ([74bbabc](https://git.panter.ch/catladder/catladder/commit/74bbabc6e3b553ac1772ce4aaf87d735c9b81a37))
* **kube:** remove non used additionalEnv as the only use case is now better implemented ([b6c8e14](https://git.panter.ch/catladder/catladder/commit/b6c8e146f56238787e1b28ef679701ceaa5b9a70))
* **kubernetes:** experimental allow to use secrets from other component ([fb6730c](https://git.panter.ch/catladder/catladder/commit/fb6730c3edb26c590d909794f8b2ae5a33d5fa86))
* **meteor:** make installing scripts optionally to speed build up a little ([b30181a](https://git.panter.ch/catladder/catladder/commit/b30181a1383c7c3703fd37b03b404f4f0b4f06ce))

## [1.39.2](https://git.panter.ch/catladder/catladder/compare/v1.39.1...v1.39.2) (2022-08-29)


### Bug Fixes

* **deploy kube:** if application in values is not set, the deployment fails ([0c035e5](https://git.panter.ch/catladder/catladder/commit/0c035e523d64c927b8d8697d75e81972c698f944))

## [1.39.1](https://git.panter.ch/catladder/catladder/compare/v1.39.0...v1.39.1) (2022-08-27)


### Bug Fixes

* meteor build in sub app ([fb8f66b](https://git.panter.ch/catladder/catladder/commit/fb8f66bb3fa914b97d2dd6dda52572f651f2b468))

# [1.39.0](https://git.panter.ch/catladder/catladder/compare/v1.38.0...v1.39.0) (2022-08-27)


### Features

* improved types ([31e2c65](https://git.panter.ch/catladder/catladder/commit/31e2c65e202721d61608a50c528c0ec15a189a8d))

# [1.38.0](https://git.panter.ch/catladder/catladder/compare/v1.37.5...v1.38.0) (2022-08-22)


### Features

* custom deploy job now detects whether it uses yarn install ([4a7cfbc](https://git.panter.ch/catladder/catladder/commit/4a7cfbc91e9dba8ca9443fa3e90a08f8be40d6cd))

## [1.37.5](https://git.panter.ch/catladder/catladder/compare/v1.37.4...v1.37.5) (2022-08-19)


### Bug Fixes

* build broken with yarn 4 or newer ([3a787db](https://git.panter.ch/catladder/catladder/commit/3a787db2545e6942a9b6399f13094be68c8f892a))

## [1.37.4](https://git.panter.ch/catladder/catladder/compare/v1.37.3...v1.37.4) (2022-08-15)


### Bug Fixes

* **mongodb:** expose persistence.storageClass ([7d31690](https://git.panter.ch/catladder/catladder/commit/7d31690e14335e22461dc1ed2df9aa817538ec70))

## [1.37.3](https://git.panter.ch/catladder/catladder/compare/v1.37.2...v1.37.3) (2022-08-15)


### Bug Fixes

* additional env keys do not respect custom env config ([f9884a5](https://git.panter.ch/catladder/catladder/commit/f9884a5acfc4576d40e1ca51bfbdb009d6bba837))

## [1.37.2](https://git.panter.ch/catladder/catladder/compare/v1.37.1...v1.37.2) (2022-08-15)


### Bug Fixes

* **meteor:** docker build fails if app is in root directory ([6de5290](https://git.panter.ch/catladder/catladder/commit/6de5290165cdcd26eee9ecf4938eb2edd8243411))

## [1.37.1](https://git.panter.ch/catladder/catladder/compare/v1.37.0...v1.37.1) (2022-08-15)


### Bug Fixes

* **mongodb:** add sane default backup schedule ([6174e5f](https://git.panter.ch/catladder/catladder/commit/6174e5fa93419af3ee6f11b6b0dcf62e0f5d7d69))
* **mongodb:** high cpu usage ([2c34d3e](https://git.panter.ch/catladder/catladder/commit/2c34d3e8d087fcd650ddfbff0b950da8188fbd2d))

# [1.37.0](https://git.panter.ch/catladder/catladder/compare/v1.36.2...v1.37.0) (2022-08-15)


### Features

* **kubernetes:** do not wait for deployment ([210e1c3](https://git.panter.ch/catladder/catladder/commit/210e1c3963238c8f4804e4455d8dc6971945c3ed))

## [1.36.2](https://git.panter.ch/catladder/catladder/compare/v1.36.1...v1.36.2) (2022-08-15)


### Bug Fixes

* **cli:** cannot get mongo pods on dev ([0faa096](https://git.panter.ch/catladder/catladder/commit/0faa096fed675d413fcfd1ecdb0886c9c32808df))
* cloudsqlProxyCredentials missing in secrets ([6291df1](https://git.panter.ch/catladder/catladder/commit/6291df12b40fae271ccfb001089840de35bf8b0f))

## [1.36.1](https://git.panter.ch/catladder/catladder/compare/v1.36.0...v1.36.1) (2022-08-12)


### Bug Fixes

* **mongodb:** only enable backup on stage and prod envs ([f99b416](https://git.panter.ch/catladder/catladder/commit/f99b4162915d1758493fd21f1da74e254d5c285c))

# [1.36.0](https://git.panter.ch/catladder/catladder/compare/v1.35.0...v1.36.0) (2022-08-12)


### Features

* new mongodb chart for kube, better secret env var handling ([314a7d8](https://git.panter.ch/catladder/catladder/commit/314a7d8c313f4beb862dd874d2c38403cfa04596))

# [1.35.0](https://git.panter.ch/catladder/catladder/compare/v1.34.1...v1.35.0) (2022-08-11)


### Features

* **kubernetes:** jobs run now before the app deployment ([aaf96a3](https://git.panter.ch/catladder/catladder/commit/aaf96a3fe8ae0808c7b16e7bebdcdf8c4efdda2f))

## [1.34.1](https://git.panter.ch/catladder/catladder/compare/v1.34.0...v1.34.1) (2022-08-10)


### Bug Fixes

* **rollback:** rollback could not be triggered if deployment failed ([f28ddf1](https://git.panter.ch/catladder/catladder/commit/f28ddf1930436212245a29e9211ee009c000d655))

# [1.34.0](https://git.panter.ch/catladder/catladder/compare/v1.33.1...v1.34.0) (2022-08-05)


### Features

* **kubernetes:** allow to specify rolling update strategy params ([5dde06b](https://git.panter.ch/catladder/catladder/commit/5dde06bd0222e4d69e34ec2d541666af58faef86))

## [1.33.1](https://git.panter.ch/catladder/catladder/compare/v1.33.0...v1.33.1) (2022-08-05)

# [1.33.0](https://git.panter.ch/catladder/catladder/compare/v1.32.0...v1.33.0) (2022-08-04)


### Features

* **cli:** mask GL_TOKEN variable ([e0311e9](https://git.panter.ch/catladder/catladder/commit/e0311e9e62c4e20229392f643416305547a57279))
* **pipeline:** switch to runner image with chrome to support headless testing ([f5c594c](https://git.panter.ch/catladder/catladder/commit/f5c594ce2bc3ee521470f52302a2936afdab780f))

# [1.32.0](https://git.panter.ch/catladder/catladder/compare/v1.31.0...v1.32.0) (2022-07-29)


### Features

* **deploy kubernetes:** add rollback job that reverts to the last helm version ([e2d82e9](https://git.panter.ch/catladder/catladder/commit/e2d82e96316af5bad38c161c2fc22f343ca1898e))

# [1.31.0](https://git.panter.ch/catladder/catladder/compare/v1.30.1...v1.31.0) (2022-07-26)


### Features

* add hostAliases to DeployConfigKubernetesValues ([7837db8](https://git.panter.ch/catladder/catladder/commit/7837db84e116d4280a8566ec688cb898c0a1e79d))

## [1.30.1](https://git.panter.ch/catladder/catladder/compare/v1.30.0...v1.30.1) (2022-07-14)

# [1.30.0](https://git.panter.ch/catladder/catladder/compare/v1.29.2...v1.30.0) (2022-06-29)


### Bug Fixes

* **semrel:** ensure fallback patch release when git commit message header contains a slash ([9d32bab](https://git.panter.ch/catladder/catladder/commit/9d32bab0e351d17eead8bed7022c017f3b6fbed9))
* **typescript:** export DeployConfigCustom ([536f32f](https://git.panter.ch/catladder/catladder/commit/536f32f726f9d5a6d58d6bee0dd012bf6ffb452b))


### Features

* allow upper case in cron job name ([adfcd24](https://git.panter.ch/catladder/catladder/commit/adfcd24436ee0c9e27c53c020f2104db495dcc68))
* **custom-deploy:** expose docker variables in deploy job ([6443681](https://git.panter.ch/catladder/catladder/commit/6443681b037e604a58da427d5b808dbdfe38a1b5))
* inject HOST variable which is the ROOT_URL without https ([a653418](https://git.panter.ch/catladder/catladder/commit/a653418c058dc64806cb7ae4ed1bf851b037c035))
* new env var _ALL_ENV_VAR_KEYS, that contains other env vars ([9982ef7](https://git.panter.ch/catladder/catladder/commit/9982ef7a5ae7eaef773abc50e3025fffcaf93319))

## [1.29.2](https://git.panter.ch/catladder/catladder/compare/v1.29.1...v1.29.2) (2022-06-03)


### Bug Fixes

* path-equal problem ([22ea1d7](https://git.panter.ch/catladder/catladder/commit/22ea1d7b0f34556cdf9ef83d99c7febe895777ca))

## [1.29.1](https://git.panter.ch/catladder/catladder/compare/v1.29.0...v1.29.1) (2022-06-03)


### Bug Fixes

* **worker:** add types for worker ([a906a45](https://git.panter.ch/catladder/catladder/commit/a906a458af4c6977525e7962f475a1fb29a27ce8))

# [1.29.0](https://git.panter.ch/catladder/catladder/compare/v1.28.0...v1.29.0) (2022-05-25)


### Features

* deploy jobs can now wait for other deploy jobs to finish first (experimental) ([31ebcf1](https://git.panter.ch/catladder/catladder/commit/31ebcf145dd8b21a7fcd63d5ca0ad4e117a04893))

# [1.28.0](https://git.panter.ch/catladder/catladder/compare/v1.27.0...v1.28.0) (2022-05-25)


### Features

* catenv now supports passing an env if you want to print out env vars for another env ([4ce711c](https://git.panter.ch/catladder/catladder/commit/4ce711cd1839f8cc06b650ae4a266a0445dffbb1))

# [1.27.0](https://git.panter.ch/catladder/catladder/compare/v1.26.0...v1.27.0) (2022-05-14)


### Features

* support node 18 by using node 16 as base for pipeline ([ddfae61](https://git.panter.ch/catladder/catladder/commit/ddfae617fe1a62dccb87430291e42c38132a924a))

# [1.26.0](https://git.panter.ch/catladder/catladder/compare/v1.25.0...v1.26.0) (2022-05-13)


### Features

* respect nvmrc file in the root directory ([ddc1703](https://git.panter.ch/catladder/catladder/commit/ddc17037fbe42a6babefbfef23a45baec4ab0d31))

# [1.25.0](https://git.panter.ch/catladder/catladder/compare/v1.24.2...v1.25.0) (2022-05-09)


### Features

* **kubernetes:** add mongodb oplog url variable ([9e5cd12](https://git.panter.ch/catladder/catladder/commit/9e5cd129b2e88f90b93d7d21fcfd3c055a72b181))

## [1.24.2](https://git.panter.ch/catladder/catladder/compare/v1.24.1...v1.24.2) (2022-05-04)


### Bug Fixes

* typeerror again ([a41aa60](https://git.panter.ch/catladder/catladder/commit/a41aa606734cc76edc8c10643af14fd25eeb1c5c))

## [1.24.1](https://git.panter.ch/catladder/catladder/compare/v1.24.0...v1.24.1) (2022-05-04)


### Bug Fixes

* wrong type ([34c16b5](https://git.panter.ch/catladder/catladder/commit/34c16b590f28a0f7a49762c588f810d23c9d99b2))

# [1.24.0](https://git.panter.ch/catladder/catladder/compare/v1.23.0...v1.24.0) (2022-04-29)


### Features

* **autoscale:** extend type to include AverageValue ([0829a69](https://git.panter.ch/catladder/catladder/commit/0829a69c9123b19324f07e5eb963b876facbde0f))

# [1.23.0](https://git.panter.ch/catladder/catladder/compare/v1.22.1...v1.23.0) (2022-04-26)


### Features

* **kubernetes:** horizontal pod autoscaler ([b4ee7de](https://git.panter.ch/catladder/catladder/commit/b4ee7de90c76bda1459cd2737aed8635c3d1c927))

## [1.22.1](https://git.panter.ch/catladder/catladder/compare/v1.22.0...v1.22.1) (2022-04-25)


### Bug Fixes

* **storybook:** storybook build logs verbosly ([dcf173a](https://git.panter.ch/catladder/catladder/commit/dcf173a6a9bfc88f7ec59496d11b4acbe40b2383))

# [1.22.0](https://git.panter.ch/catladder/catladder/compare/v1.21.1...v1.22.0) (2022-04-22)


### Features

* custom deploy job ([f7d582a](https://git.panter.ch/catladder/catladder/commit/f7d582a5fd66863dbd17d10ab96d45f4f76fc4bf))

## [1.21.1](https://git.panter.ch/catladder/catladder/compare/v1.21.0...v1.21.1) (2022-04-20)


### Bug Fixes

* use merge request id as deployment identifier to support long branches ([533a269](https://git.panter.ch/catladder/catladder/commit/533a26980775418b7f9705f95c98b1548b649c9e))

# [1.21.0](https://git.panter.ch/catladder/catladder/compare/v1.20.3...v1.21.0) (2022-04-20)


### Features

* custom job definition for arbitrary jobs ([20c2372](https://git.panter.ch/catladder/catladder/commit/20c2372b4bcf55e6ff77b893d0ddc12b309a827a))

## [1.20.3](https://git.panter.ch/catladder/catladder/compare/v1.20.2...v1.20.3) (2022-04-14)


### Bug Fixes

* don't block the pipeline on manual deploy jobs ([bdd1f21](https://git.panter.ch/catladder/catladder/commit/bdd1f21f8eda8f6ef3d0117fc4f702daa0481cce))

## [1.20.2](https://git.panter.ch/catladder/catladder/compare/v1.20.1...v1.20.2) (2022-04-14)


### Bug Fixes

* reduce the requests for job cpu defaults ([2039378](https://git.panter.ch/catladder/catladder/commit/20393784c76de089f7f42f2fdff6e9e9632e0d5e))

## [1.20.1](https://git.panter.ch/catladder/catladder/compare/v1.20.0...v1.20.1) (2022-04-12)


### Bug Fixes

* accidential log ([211203a](https://git.panter.ch/catladder/catladder/commit/211203a0f93bc6e8056fc7f68f1697e8f0adaca0))

# [1.20.0](https://git.panter.ch/catladder/catladder/compare/v1.19.1...v1.20.0) (2022-04-12)


### Bug Fixes

* endless loop in resolve references ([7e63586](https://git.panter.ch/catladder/catladder/commit/7e63586a0e47a2bbc505e516efb7e288a5e518c8))


### Features

* allow to force manual/auto deploy per env ([45fcace](https://git.panter.ch/catladder/catladder/commit/45fcace89e85ea74d483f000eb22225fe949d036))

## [1.19.1](https://git.panter.ch/catladder/catladder/compare/v1.19.0...v1.19.1) (2022-04-08)


### Bug Fixes

* catenv hangs ([5866927](https://git.panter.ch/catladder/catladder/commit/5866927de30ffd34221225a122e62f4b407ff943))

# [1.19.0](https://git.panter.ch/catladder/catladder/compare/v1.18.1...v1.19.0) (2022-04-06)


### Bug Fixes

* values.secretsAsFile not working properly ([73f39da](https://git.panter.ch/catladder/catladder/commit/73f39da533a5cc312a74e052619688ccb9bf4652))


### Features

* **cli:** watch config for changes ([80737ac](https://git.panter.ch/catladder/catladder/commit/80737acd517e779ad2176dd161636bd7708cbaaf))

## [1.18.1](https://git.panter.ch/catladder/catladder/compare/v1.18.0...v1.18.1) (2022-04-06)


### Bug Fixes

* try-catch legacy bitwarden t ([9c67745](https://git.panter.ch/catladder/catladder/commit/9c67745ea385309ccb91f37b722be49c52723c0e))

# [1.18.0](https://git.panter.ch/catladder/catladder/compare/v1.17.2...v1.18.0) (2022-04-06)


### Features

* allow to mount secrets as files ([b8b8f30](https://git.panter.ch/catladder/catladder/commit/b8b8f30d1d341c75deae14dae6c428ff4e5200ea))

## [1.17.2](https://git.panter.ch/catladder/catladder/compare/v1.17.1...v1.17.2) (2022-04-04)


### Bug Fixes

* **cli:** cloud sql proxy should not use bitwarden anymore ([c8fa517](https://git.panter.ch/catladder/catladder/commit/c8fa517e83c1948873ac4908baa6cc580e983610))

## [1.17.1](https://git.panter.ch/catladder/catladder/compare/v1.17.0...v1.17.1) (2022-04-01)


### Bug Fixes

* ENV_SHORT missing in local dev ([4a62fdf](https://git.panter.ch/catladder/catladder/commit/4a62fdfb4c47508bee042064d1e1ca0eb9732fcf))

# [1.17.0](https://git.panter.ch/catladder/catladder/compare/v1.16.3...v1.17.0) (2022-04-01)


### Bug Fixes

* setup GL_TOKEN ([5a06e87](https://git.panter.ch/catladder/catladder/commit/5a06e87ad9febf0e0063368d96e480cfef01e3b3))


### Features

* improved variable handling ([07a720d](https://git.panter.ch/catladder/catladder/commit/07a720d07b5d63308739aae20f20400d141b4d7e))

## [1.16.3](https://git.panter.ch/catladder/catladder/compare/v1.16.2...v1.16.3) (2022-03-30)


### Bug Fixes

* **cli:** switch clusters does not work ([632e3d3](https://git.panter.ch/catladder/catladder/commit/632e3d3514731ba22275415a06282481baa47c7e))

## [1.16.2](https://git.panter.ch/catladder/catladder/compare/v1.16.1...v1.16.2) (2022-03-28)


### Bug Fixes

* exit shell scripts immediately if error occurs ([ae9c708](https://git.panter.ch/catladder/catladder/commit/ae9c708f104fe28658500c028a67c28847b895ff))

## [1.16.1](https://git.panter.ch/catladder/catladder/compare/v1.16.0...v1.16.1) (2022-03-21)


### Bug Fixes

* type error ([c0f1318](https://git.panter.ch/catladder/catladder/commit/c0f1318db79c0627af9b48f394f2d58d8d199826))

# [1.16.0](https://git.panter.ch/catladder/catladder/compare/v1.15.1...v1.16.0) (2022-03-16)


### Features

* support yarn audit for yarn 2 ([fc41465](https://git.panter.ch/catladder/catladder/commit/fc41465c93695ce81b0742aefd0e358187aa3d29))

## [1.15.1](https://git.panter.ch/catladder/catladder/compare/v1.15.0...v1.15.1) (2022-03-16)

# [1.15.0](https://git.panter.ch/catladder/catladder/compare/v1.14.0...v1.15.0) (2022-03-15)


### Features

* **cli:** improve ux for setup ([53adcbb](https://git.panter.ch/catladder/catladder/commit/53adcbba69e47b201a0c646482fec89988e2a94e))

# [1.14.0](https://git.panter.ch/catladder/catladder/compare/v1.13.0...v1.14.0) (2022-03-15)


### Features

* **cli:** improve project setup, the command is now named `projec-setup` ([289fd30](https://git.panter.ch/catladder/catladder/commit/289fd303b0fb7d2135986dc2de6cca9a69294e40))

# [1.13.0](https://git.panter.ch/catladder/catladder/compare/v1.12.0...v1.13.0) (2022-03-15)


### Bug Fixes

* higher limit for cpu ([7a0c02c](https://git.panter.ch/catladder/catladder/commit/7a0c02cdfd8eb6efafb586e6f6c6912a4a24e6ec))


### Features

* yaml for gitlab pipeline instead of js ([64b628f](https://git.panter.ch/catladder/catladder/commit/64b628f854b772844e22b56471281b67436161a6))

# [1.12.0](https://git.panter.ch/catladder/catladder/compare/v1.11.0...v1.12.0) (2022-03-15)


### Bug Fixes

* **cli:** migration does not work properly when component name is not defined ([390edd9](https://git.panter.ch/catladder/catladder/commit/390edd9dd6ff33995477c7ed067e54bcf00e4bde))


### Features

* artifactsPaths ([111ada3](https://git.panter.ch/catladder/catladder/commit/111ada30ed95ee282f1b8c9afb58e4cad9def5fb))
* **cli:** give hint that value yaml files are no longer needed ([ffca782](https://git.panter.ch/catladder/catladder/commit/ffca782816b62db3f25b302232dc2ac818ad87b2))
* improved yarn workspaces support ([c92fbc8](https://git.panter.ch/catladder/catladder/commit/c92fbc83f28ca799391cb32dcd4c5d69647c8ae5))

# [1.11.0](https://git.panter.ch/catladder/catladder/compare/v1.10.2...v1.11.0) (2022-03-07)


### Bug Fixes

* increase defaults once more ([5b031be](https://git.panter.ch/catladder/catladder/commit/5b031be5711fcb547d3a945fe9e0abb311a69784))
* yarninfo not working correctly in yarn 2 ([bae3747](https://git.panter.ch/catladder/catladder/commit/bae37475da2bb3fe1720eb6c0b17fe878ad9f725))


### Features

* support yarnrc and npmrc files ([bdbef31](https://git.panter.ch/catladder/catladder/commit/bdbef31fe26d9c99f126f58ac13bc2bfc80cd056))

## [1.10.2](https://git.panter.ch/catladder/catladder/compare/v1.10.1...v1.10.2) (2022-03-02)


### Bug Fixes

* node build job variables overrides extraVars ([9012168](https://git.panter.ch/catladder/catladder/commit/90121680f3e04dc8476d9580abee1d468fbf3fb5))

## [1.10.1](https://git.panter.ch/catladder/catladder/compare/v1.10.0...v1.10.1) (2022-03-02)


### Bug Fixes

* **kubernetes:** deploy crash if hostname contains a dot precicily at 59 position ([3d69f32](https://git.panter.ch/catladder/catladder/commit/3d69f32cc3de37833ee910d2cbbd6e031ca768d7))

# [1.10.0](https://git.panter.ch/catladder/catladder/compare/v1.9.1...v1.10.0) (2022-02-23)


### Features

* make it easier to cusstomize health route ([63a8742](https://git.panter.ch/catladder/catladder/commit/63a87423f7b2dc4007336cd6f6843d30728b9420))

## [1.9.1](https://git.panter.ch/catladder/catladder/compare/v1.9.0...v1.9.1) (2022-02-23)


### Bug Fixes

* increaes default memory requests for build jobs ([65d2082](https://git.panter.ch/catladder/catladder/commit/65d2082d38e20c252f48af1a874f74f222f2fcbd))

# [1.9.0](https://git.panter.ch/catladder/catladder/compare/v1.8.0...v1.9.0) (2022-02-21)


### Features

* readd full gitlab init stuff ([9715c26](https://git.panter.ch/catladder/catladder/commit/9715c26251e2b82f406773b0dc733521ceaf0d8f))

# [1.8.0](https://git.panter.ch/catladder/catladder/compare/v1.7.0...v1.8.0) (2022-02-21)


### Features

* **cli cloudsql:** show postgres connection string for convencience ([e5908da](https://git.panter.ch/catladder/catladder/commit/e5908daa737c1906b92c4dfa2c9be2fa6573cb87))

# [1.7.0](https://git.panter.ch/catladder/catladder/compare/v1.6.0...v1.7.0) (2022-02-16)


### Features

* **cli:** enable to config secrets over all components and envs ([bd68540](https://git.panter.ch/catladder/catladder/commit/bd685403041176d548aa93781cb1836e13696a86))

# [1.6.0](https://git.panter.ch/catladder/catladder/compare/v1.5.8...v1.6.0) (2022-02-16)


### Features

* add ENV_TYPE as predefined env var ([32d07a3](https://git.panter.ch/catladder/catladder/commit/32d07a3908f77cbe1821a29cde8e589ae3c9d407))

## [1.5.8](https://git.panter.ch/catladder/catladder/compare/v1.5.7...v1.5.8) (2022-02-16)


### Bug Fixes

* **mongodb:** default to "standard" storage as "fast" is not available on the new cluster ([ef6328c](https://git.panter.ch/catladder/catladder/commit/ef6328c42139fd4cab10df4c416cc78881158642))

## [1.5.7](https://git.panter.ch/catladder/catladder/compare/v1.5.6...v1.5.7) (2022-02-16)


### Bug Fixes

* **kubernetes:** can't manage statfulsets (required for mongodb) ([13e5bc5](https://git.panter.ch/catladder/catladder/commit/13e5bc50c483ad13ad692d9237dfb9176d2b5aa1))

## [1.5.6](https://git.panter.ch/catladder/catladder/compare/v1.5.5...v1.5.6) (2022-02-11)


### Bug Fixes

* **cli:** migrate string command ([508a469](https://git.panter.ch/catladder/catladder/commit/508a469f4824ab2437fb7b6f7b80954a4cb83fea))

## [1.5.5](https://git.panter.ch/catladder/catladder/compare/v1.5.4...v1.5.5) (2022-02-11)


### Bug Fixes

* **cli:** run yarn non-interactively to avoid hanging due to a prompt ([bd5ec09](https://git.panter.ch/catladder/catladder/commit/bd5ec090b80e1dd7fbf9568cf0928808f3b25557))
* **cli:** upgrade js-yaml so undefined is not serialized to yaml ([0bec73d](https://git.panter.ch/catladder/catladder/commit/0bec73de0d1ffb7d007bb46146d83bcb9b7729cb))

## [1.5.4](https://git.panter.ch/catladder/catladder/compare/v1.5.3...v1.5.4) (2022-02-11)


### Bug Fixes

* **cli:** git stage the right file when choosing yaml config ([e5749c2](https://git.panter.ch/catladder/catladder/commit/e5749c2c52ff27d763d4c0335030a578359f1c43))

## [1.5.3](https://git.panter.ch/catladder/catladder/compare/v1.5.2...v1.5.3) (2022-02-10)

## [1.5.2](https://git.panter.ch/catladder/catladder/compare/v1.5.1...v1.5.2) (2022-02-10)


### Bug Fixes

* **cli:** open dashboard broken link ([6e645d7](https://git.panter.ch/catladder/catladder/commit/6e645d70eaaf958b0edde37e21212dac6f0580c7))

## [1.5.1](https://git.panter.ch/catladder/catladder/compare/v1.5.0...v1.5.1) (2022-02-10)


### Bug Fixes

* **storybook:** wrong default build command ([3893c69](https://git.panter.ch/catladder/catladder/commit/3893c69df6e2f40a6e3b22a395b45cf21dd43fd1))

# [1.5.0](https://git.panter.ch/catladder/catladder/compare/v1.4.5...v1.5.0) (2022-02-09)


### Features

* migration improvements ([fd71509](https://git.panter.ch/catladder/catladder/commit/fd7150999e5c7bf0493e7112c9d95002c923ad54))

## [1.4.5](https://git.panter.ch/catladder/catladder/compare/v1.4.4...v1.4.5) (2022-02-09)


### Bug Fixes

* small fixes ([e236024](https://git.panter.ch/catladder/catladder/commit/e236024db1b273a168b33380186c21896b2a95cb))

## [1.4.4](https://git.panter.ch/catladder/catladder/compare/v1.4.3...v1.4.4) (2022-02-08)


### Bug Fixes

* using host instead of hostname ([d606e3c](https://git.panter.ch/catladder/catladder/commit/d606e3c97ce4d9c178b3a8b7d50e0bb51c46fc81))

## [1.4.3](https://git.panter.ch/catladder/catladder/compare/v1.4.2...v1.4.3) (2022-02-08)


### Bug Fixes

* custom host not wokring ([e5f17f8](https://git.panter.ch/catladder/catladder/commit/e5f17f8d565b000f8273add2e9448e2b5dd75ceb))

## [1.4.2](https://git.panter.ch/catladder/catladder/compare/v1.4.1...v1.4.2) (2022-02-08)


### Bug Fixes

* redirects not working ([9c0053b](https://git.panter.ch/catladder/catladder/commit/9c0053bb17e666eb54ca43d7c3b7680f2493b560))

## [1.4.1](https://git.panter.ch/catladder/catladder/compare/v1.4.0...v1.4.1) (2022-02-08)


### Bug Fixes

* secrets not merged properly ([6ed13de](https://git.panter.ch/catladder/catladder/commit/6ed13de0ea38b56ad1161d0df1087d2e9cddc53e))

# [1.4.0](https://git.panter.ch/catladder/catladder/compare/v1.3.2...v1.4.0) (2022-02-08)


### Bug Fixes

* typo ([f2cfa63](https://git.panter.ch/catladder/catladder/commit/f2cfa631f9b43dddded89fcddf31466e26718089))


### Features

* auto deploy when stage is enabled ([8a02ba3](https://git.panter.ch/catladder/catladder/commit/8a02ba3b7031df7e62160a29049e7d8abcf90861))

## [1.3.2](https://git.panter.ch/catladder/catladder/compare/v1.3.1...v1.3.2) (2022-02-08)


### Bug Fixes

* crash when env var is number and not string ([7f26488](https://git.panter.ch/catladder/catladder/commit/7f26488ea8b195f1b3798698f0350e5cde5d16e2))

## [1.3.1](https://git.panter.ch/catladder/catladder/compare/v1.3.0...v1.3.1) (2022-02-08)


### Bug Fixes

* stop environment not working ([05b6684](https://git.panter.ch/catladder/catladder/commit/05b668481033d270ca6a2e1c34cf844499dc2e6b))

# [1.3.0](https://git.panter.ch/catladder/catladder/compare/v1.2.0...v1.3.0) (2022-02-08)


### Features

* tag namespaces properly ([1a136b6](https://git.panter.ch/catladder/catladder/commit/1a136b6bcaca8dce1cea67f9a63b065cd321ba19))

# [1.2.0](https://git.panter.ch/catladder/catladder/compare/v1.1.2...v1.2.0) (2022-02-08)


### Bug Fixes

* remove non existing pantobot api ([cb1bc1d](https://git.panter.ch/catladder/catladder/commit/cb1bc1d979f1e96bb353776b285ede0cdbbc22e0))


### Features

* debug helm deploy ([3548765](https://git.panter.ch/catladder/catladder/commit/354876553d2e6ef42c4efe8c1155dd44b40458c4))
* FF_USE_FASTZIP ([097f47f](https://git.panter.ch/catladder/catladder/commit/097f47fbf5e4fa5a591ba9f33b46c99a06728e10))
* new canonical domain handling ([7af0546](https://git.panter.ch/catladder/catladder/commit/7af05465dd8079d62f1d6d14cbcecf198de91123))
* new cluster management ([1ee4332](https://git.panter.ch/catladder/catladder/commit/1ee4332aeafaa4463269d8c8e1d0796ed9bf16ab))
* new multi kube support ([9e149f5](https://git.panter.ch/catladder/catladder/commit/9e149f546237500189251551ad01bb4e162edea5))
* review apps have now different name ([3175f5e](https://git.panter.ch/catladder/catladder/commit/3175f5e02280b92400fbc813923b29709465359c))
* use build kit for docker build ([d6ed7ea](https://git.panter.ch/catladder/catladder/commit/d6ed7ead2b4731b9ac0a36eb495be9fc456cf03f))

## [1.1.2](https://git.panter.ch/catladder/catladder/compare/v1.1.1...v1.1.2) (2022-02-04)

## [1.1.1](https://git.panter.ch/catladder/catladder/compare/v1.1.0...v1.1.1) (2022-02-04)


### Bug Fixes

* NODE_RUNNER_BUILD_VARIABLES not applied to build job, only to non-build node jobs ([70129b1](https://git.panter.ch/catladder/catladder/commit/70129b104ea1eee38ab5237cd8710c2dd2eb5a11))

# [1.1.0](https://git.panter.ch/catladder/catladder/compare/v1.0.5...v1.1.0) (2022-02-04)


### Features

* increase memory limit for node ([d7efe3c](https://git.panter.ch/catladder/catladder/commit/d7efe3cb3c12985273d58784de2a0472f1e66de6))

## [1.0.5](https://git.panter.ch/catladder/catladder/compare/v1.0.4...v1.0.5) (2022-02-03)

## [1.0.4](https://git.panter.ch/catladder/catladder/compare/v1.0.3...v1.0.4) (2022-02-03)


### Bug Fixes

* docker image tagging is wrong ([26283f4](https://git.panter.ch/catladder/catladder/commit/26283f46eadf072bd21f35c3916b8af949f4917d))

## [1.0.3](https://git.panter.ch/catladder/catladder/compare/v1.0.2...v1.0.3) (2022-02-01)


### Bug Fixes

* accidental global this ([5ff1b14](https://git.panter.ch/catladder/catladder/commit/5ff1b14d060882a31a6ef74bb05a445a93232097))

## [1.0.2](https://git.panter.ch/catladder/catladder/compare/v1.0.1...v1.0.2) (2022-02-01)

## [1.0.1](https://git.panter.ch/catladder/catladder/compare/v1.0.0...v1.0.1) (2022-02-01)


### Bug Fixes

* migration fails when APP_DIR is not set ([eb4b8c5](https://git.panter.ch/catladder/catladder/commit/eb4b8c5ecf285bcae77d46485ce0a588e9721d3c))

# 1.0.0 (2022-01-28)


### Bug Fixes

* accidential spread ([a600097](https://git.panter.ch/catladder/catladder/commit/a6000978d14cb01c6dc824815ed87bdca7600656))
* audit not using cache ([ac61910](https://git.panter.ch/catladder/catladder/commit/ac61910808a3d361499444c369cd743feeb7f6e7))
* bug ([d74691d](https://git.panter.ch/catladder/catladder/commit/d74691dd0d3616ebaf4ed628e703593ab96a2a8e))
* bugs ([f350403](https://git.panter.ch/catladder/catladder/commit/f350403c1167b37ea23f548f5677a57fb2ecedb6))
* catenv ([e3dd7f0](https://git.panter.ch/catladder/catladder/commit/e3dd7f09eb96ed6909f50a4d2981218569932874))
* config secrets broken if componentName contains dash ([239cb0b](https://git.panter.ch/catladder/catladder/commit/239cb0b8e0bfc2b9824aafd586eb1443d0f0f1a6))
* don't run pipeline after relese ([0631306](https://git.panter.ch/catladder/catladder/commit/06313065118023a0ddf95fe40538f0c53e215e8d))
* force quotes ([9489f68](https://git.panter.ch/catladder/catladder/commit/9489f68e7bbcbae92d6b25863d7524c678e33f42))
* **hopefully:** quotes in secrets ([02cd837](https://git.panter.ch/catladder/catladder/commit/02cd837fd13a49b145cc4d303222f081835f3aea))
* improve cache ([6daa948](https://git.panter.ch/catladder/catladder/commit/6daa94865d4981126590d228e29e5d176d8edc38))
* ingress not using custom hostname ([30343da](https://git.panter.ch/catladder/catladder/commit/30343da445193ff7c291d1732ccb7802dfa62de7))
* make env config partial ([825347d](https://git.panter.ch/catladder/catladder/commit/825347d87b2e4a7006df248ae19122aea7aca3bc))
* migrate secrets in monorepo ([82f6443](https://git.panter.ch/catladder/catladder/commit/82f644373bc022b187882d5790de09e8202df984))
* missing type ([b29ca0c](https://git.panter.ch/catladder/catladder/commit/b29ca0c2ea90abd9f8874023f21c8fd78d5a147b))
* prod deployed automatically instead of manually ([b880599](https://git.panter.ch/catladder/catladder/commit/b88059934db445b5ebf879b11a0f3e52ebb9cd51))
* redirects is not optional ([ecbbbfb](https://git.panter.ch/catladder/catladder/commit/ecbbbfbf97b65a4f43aec7cd6e99ec6c770fc856))
* release name ([777f12d](https://git.panter.ch/catladder/catladder/commit/777f12dab9668232c6051ff2f3f8ac20643e68bc))
* remove log ([74e213c](https://git.panter.ch/catladder/catladder/commit/74e213c52344e2c677680c2e65fc53b37eaa93f8))
* remove unused var ([5f838bc](https://git.panter.ch/catladder/catladder/commit/5f838bc293cf527a675fe3b571ae890a272c2309))
* switch yaml with js-yaml everywhere ([5fa889b](https://git.panter.ch/catladder/catladder/commit/5fa889b37127f58f2ca5698c18deaf617f2eae1c))
* type ([f8243b1](https://git.panter.ch/catladder/catladder/commit/f8243b15c1014ba72f4089571713d6d68692413b))
* type error ([d52f70c](https://git.panter.ch/catladder/catladder/commit/d52f70ca6e49ed846d5dc351515fe88bb663f021))
* type error in meteor build config ([47dcb7b](https://git.panter.ch/catladder/catladder/commit/47dcb7bc4cf432aef2b0a29bea02dd2ed8a386d3))
* typo ([4f942dc](https://git.panter.ch/catladder/catladder/commit/4f942dcd5dede514cc6dd2bd8df55d1c66ed1c52))


### Features

* add meteor build ([2664ec4](https://git.panter.ch/catladder/catladder/commit/2664ec45d4bd206e0c31b46357dfef4e23ae4d58))
* allow to disable lint, test and audit ([cbb5ba4](https://git.panter.ch/catladder/catladder/commit/cbb5ba4bee18c3f684c9d977740d018a51b87415))
* basic migration ([19a00ae](https://git.panter.ch/catladder/catladder/commit/19a00aea6178eea6f50648151d946134c2c20cab))
* better canonical url ([57e22cf](https://git.panter.ch/catladder/catladder/commit/57e22cfd8e925d22ae1561743d9a73d89ba390cf))
* better explanation ([9778e44](https://git.panter.ch/catladder/catladder/commit/9778e4475ad16243e1665d14c9507d8b177c7a62))
* better job name ([4776e35](https://git.panter.ch/catladder/catladder/commit/4776e35aa40121aa24173aa992ea8bb4ee19a812))
* better resources and refactor ([88dd0c2](https://git.panter.ch/catladder/catladder/commit/88dd0c256abc475b69a654f9df9812f42ba9754b))
* build extra vars ([70bd51e](https://git.panter.ch/catladder/catladder/commit/70bd51e43b2b920ea3037b7f41c8e9bfaa211250))
* change structure of env in review apps ([060ae18](https://git.panter.ch/catladder/catladder/commit/060ae1825a546fe4370d6dd412f2d88739ad23c7))
* cli (still broken) and a lot of other improvements ([0f93cc6](https://git.panter.ch/catladder/catladder/commit/0f93cc69950e4c279ee4a5f1fb66446667fb5fd7))
* docker additions ([87a6529](https://git.panter.ch/catladder/catladder/commit/87a6529fd0ace0f5bc30564a4004c6de97da6fb7))
* don't run tests after release ([0413022](https://git.panter.ch/catladder/catladder/commit/04130226c32c16907d56c866d26a647d63c6696c))
* emojis ([93207af](https://git.panter.ch/catladder/catladder/commit/93207af87a859496e4dd234cdb757181e1fd95ed))
* first working base version ([99cf026](https://git.panter.ch/catladder/catladder/commit/99cf0260850d14343e15a74a0b6dafe9b8ff8f2c))
* implement local dev env ([e493181](https://git.panter.ch/catladder/catladder/commit/e49318115181381018a7221c641e27fb7a1ef055))
* migrate monorepo ([5bebb92](https://git.panter.ch/catladder/catladder/commit/5bebb92e535e20a77599a27a3ba79bb232e09828))
* migrate secrets ([1f7b11b](https://git.panter.ch/catladder/catladder/commit/1f7b11b7569539ff7a501ed7551978ee9d653f10))
* optimize yarn cache for workspaces and non-workspaces ([c44328d](https://git.panter.ch/catladder/catladder/commit/c44328d0bae7582a49144bc3056894e0f00a36b3))
* prevent infinit loop ([0d4bc87](https://git.panter.ch/catladder/catladder/commit/0d4bc87fc7b5968d569985fc957de81459a5d817))
* re-implement many cli commands ([98feb6a](https://git.panter.ch/catladder/catladder/commit/98feb6ab57c19e6aa3a9ea9b7e3ce3c2b7ad56ca))
* readd prototype for cloud sql proxy credentials ([afd8622](https://git.panter.ch/catladder/catladder/commit/afd8622a71b91ab9b64d59e0ba597253af4a22c9))
* reload config ([05a96e2](https://git.panter.ch/catladder/catladder/commit/05a96e200464d194f334095a86f148379089796f))
* semantic release ([8e0805f](https://git.panter.ch/catladder/catladder/commit/8e0805ff349ec4ba865797b4f8ef9df0cc40febb))
* show version number ([b6a92a6](https://git.panter.ch/catladder/catladder/commit/b6a92a6b7d4ce294033db91658478152866523cf))
* slight optimize yarn cache ([0ca2ae1](https://git.panter.ch/catladder/catladder/commit/0ca2ae1677a25edde253e2f558184a70c65744b6))
* trigger dev on tagged release ([05222b3](https://git.panter.ch/catladder/catladder/commit/05222b358b2301dcdc4e860df3f3bc824a1c0df2))
* try other yarn cache ([405bf8b](https://git.panter.ch/catladder/catladder/commit/405bf8b1cc111b300ee7ad3b03e8406dbdde0731))
* undo yarn cach change ([470c8b3](https://git.panter.ch/catladder/catladder/commit/470c8b3b63b807ee25d95697e2bb135c69061a09))
