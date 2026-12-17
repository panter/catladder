---
sidebar_position: 3
---

# Build

Builds define how components are tested and built for deployment.
If the deployment demands a container, the build will also create a docker image.

There are two modes of building: workspace builds and standalone builds.

Standalone builds run for each component, whereas workspace builds can be shared by multiple components.

## Standalone Builds

There are currently those standalone build-types:

- [node](#node)
- [node-static](#node-static)
- [rails](#rails)
- [meteor](#meteor)
- [Custom (experimental)](#custom-experimental)

### node

The node build type is meant for node apps that manage dependencies and scripts with `yarn` (classic and berry) or `pnpm`.

The package manager is autodetected: the `packageManager` field in package.json wins, then the lockfile present (`pnpm-lock.yaml` → pnpm, `yarn.lock` → yarn). You can override the detection with `packageManager: "pnpm" | "yarn"` at the top level of `catladder.ts`. All generated install commands, caches and default commands follow the detected package manager (the examples below use `yarn`; in a pnpm project they become `pnpm ...`).

It supports any node-version by checking for a `.nvmrc` file in the root of the repository or in the component directory.

It will create a docker-image (if the deployment requires a container) based on the alpine version of that node-version.

#### predefined jobs

- lint: will run `<package manager> lint` in your component
- audit: audits the production dependencies of every workspace and fails on
  critical advisories. Lower the threshold with `audit: { level: "high" }`
  (`info` | `low` | `moderate` | `high` | `critical`)
- test: will run `<package manager> test`

### node-static

The `node-static` type is the same as node, but will create a static Nginx Docker image without any node runtime.
This is useful to host static apps (Angular, React, Next.js static exports) on a container hosting.

### rails

The `rails` build type is for Ruby on Rails apps. See the example in `packages/pipeline/examples/rails-k8s-with-worker.ts`.

It creates some very basic test, lint, and audit jobs that most likely need to be customized.

If no `Dockerfile` is present it will build a container with the [Heroku Cloud Native Buildpack Builder](https://github.com/heroku/cnb-builder-images). This has the following implications:

- No variables are available during build unless explicitly provided with `build.cnbBuilder.buildVars`.
- The [buildpacks application contract](https://github.com/heroku/buildpacks-ruby#application-contract) specifies by which rules the container is built
- By default it creates the default launch process `bin/rails server` according to the above application contract. This can be costumized by providing a Heroku-Style `Procfile` in the component directory.
- All commands have to be prefixed with `launcher` to run with the correct environment, e.g. `launcher bin/rails console`.

### meteor

For (legacy) meteor apps. Yarn-only — a pnpm project cannot use this build type.

### Custom (experimental)

Use the custom build type for anything that is not yet built-in to catladder:
you provide the Dockerfile and the commands, catladder wires up the jobs,
caching and variables around them.

See the [build reference](./4_agents/skills/catladder-builds/references/build-types.md)
for the full set of options.

## Additional test jobs (`tests`)

`lint`, `test` and `audit` are fixed slots. Declare further jobs in the `test` stage — in parallel to them, against the sources — as named `tests` in the build config, e.g. a typecheck, or a **non-gating coverage report next to the gating test** in a turbo monorepo (where the coverage run can't use the turbo cache and would otherwise make every merge request wait):

```ts
builds: {
  base: {
    type: "node",
    test: { command: "pnpm test" }, // the gate, fast thanks to the turbo cache
    tests: {
      coverage: {
        command: [
          "COVERAGE=true pnpm exec turbo run test --only --force --continue",
          "node scripts/coverage-summary.mjs",
        ],
        allowFailure: true,
        artifacts: { paths: ["coverage-summary.md"], when: "always" },
        environments: ["dev", "review"], // main branch + merge requests ...
        optInLabel: "coverage", // ... but merge requests only with this label
      },
      typecheck: { command: "pnpm typecheck" },
    },
  },
},
```

- each entry becomes its own job `🧪 <name>` and gets what the built-in test job gets: for node builds the node version, the dependency install and the node cache; the default job image (custom builds: their `jobImage`); the build vars of the component; `runnerVariables`. `command` runs in the build directory
- works on [workspace builds](#workspace-builds) (`builds.<name>.tests`) and on component builds of any type
- options: `command` (string or list, required), `jobImage`, `services`, `vars`, `runnerVariables`, `timeout`, `artifacts`, `artifactsReports`, `allowFailure`, `environments`, `optInLabel` — the same as for [post-build tests](#post-build-tests); `false` disables an entry
- it is a **quality gate** like lint and test (the deploy waits for it) — unless it may fail (`allowFailure: true`) or only runs on demand (`optInLabel`): then deploys don't wait for it, so a long coverage run doesn't delay the dev deploy
- `environments` limits it to some envs: `["dev"]` main branch only, `["review"]` merge/pull requests only. Unknown env names fail the generation
- Label matching is case-sensitive on gitlab and case-insensitive on github.
- `optInLabel`: in merge/pull request pipelines the job only runs when the MR/PR carries the label (gitlab: a `when: never` rule on `$CI_MERGE_REQUEST_LABELS`; github: a job `if` on the pull request labels, and its skip doesn't fail the `catladder ✅` check). Other pipelines are not affected. The label is read when the pipeline starts: after adding it, push again (gitlab: or "Run pipeline" on the merge request) — a re-run of a github workflow still sees the old labels
- not in tagged-release pipelines (like lint and test)
- the names `lint`, `test` and `audit` are reserved for the built-in jobs even when excluded by `environments`; disabled (`false`) entries are allowed

Prefer `tests` over `customJobs` for such jobs: `customJobs` are raw job specs without the install, cache and image defaults, and their gitlab-shaped `rules` don't work on github.

## Post-build tests

Lint and test jobs run in parallel with the build, against the sources. Some tests need the **built app** instead, for example an e2e suite against the production build (`next build` + `next start`) with a database. Declare them as `postBuildTests` in the build config:

```ts
components: {
  web: {
    dir: "apps/web",
    build: {
      type: "node",
      postBuildTests: {
        e2e: {
          command: "pnpm test:e2e",
          jobImage: "mcr.microsoft.com/playwright:v1.56.0-noble",
          services: [
            {
              name: "postgres:17",
              alias: "postgres",
              variables: { POSTGRES_PASSWORD: "postgres" },
            },
          ],
          vars: {
            DATABASE_URL: "postgres://postgres:postgres@postgres:5432/postgres",
            BASE_URL: "http://localhost:3000",
          },
          artifacts: {
            paths: ["apps/web/playwright-report", "apps/web/test-results"],
          },
        },
      },
    },
    deploy: { /* ... */ },
  },
}
```

Each entry becomes its own job (`🔬 e2e`) in the `post-build` stage between build and deploy:

- it gets the **build artifacts** of the build job (e.g. `.next`, `dist` and your `artifactsPaths`) and, for node builds, installs the dependencies (from the cache) before running `command` in the build directory
- builds without build artifacts (`rails`, or `buildCommand: false`) run the post-build tests after the build without artifacts
- `command` starts the app itself if it needs one, e.g. with playwright's [`webServer`](https://playwright.dev/docs/test-webserver) option running `next start`
- it is a **quality gate**: the deploy of the env waits for it, so a failing post-build test blocks the deploy. On github, it is part of the `catladder ✅` check of pull requests; on gitlab, it fails the merge request pipeline. Set `allowFailure: true` for checks that should only report: a test that may fail is no quality gate, so the deploy doesn't wait for it
- `services` (gitlab shape) are reachable by their alias as hostname. On github, `command` and `entrypoint` of a service are not supported
- the job gets the build vars of the component (like the build and test jobs) plus `vars`, but **not** the runtime vars and secrets of the deployed env: post-build tests run before the deploy, also for merge requests, and should use their own services
- `artifacts` (paths relative to the repository root) are uploaded also when the tests fail, so reports and screenshots are available for failed runs
- post-build tests run in merge request and main branch pipelines, not in tagged releases (like lint and test). Limit a test to some envs with `environments`, e.g. run the full e2e suite only on the main branch and not on every merge request push: `e2e: { command: "yarn e2e", environments: ["dev"] }`. This works for component and workspace builds; unknown env names fail the generation. Components can also disable a single test in an env with `env: { dev: { build: { postBuildTests: { e2e: false } } } }`
- run a test in merge requests only on demand with `optInLabel` (see [additional test jobs](#additional-test-jobs-tests))

All options of `test` (`jobImage`, `runnerVariables`, `artifacts`, `artifactsReports`, `allowFailure`) work for post-build tests too.

Post-build tests also work for [workspace builds](#workspace-builds):

- on the workspace (`builds.<name>.postBuildTests`) they test the workspace build output and block the deploys of **all** components built in the workspace
- on a component built in a workspace (`build: { from: "<name>", postBuildTests: {...} }`) they get the workspace build artifacts and block only that component's deploy

### Post-build tests vs. verify

`postBuildTests` test the build output before the deploy and block it. To test the **deployed** env (e.g. a smoke test against a review app or `dev`), use `verify` on the component instead: it runs in the `verify` stage after the deploy, with the env's runtime vars, and cannot block the deploy it verifies. Both can run the same suite, e.g. with `BASE_URL` as the only switch:

```ts
web: {
  build: { type: "node", postBuildTests: { e2e: { command: "pnpm test:e2e" } } },
  verify: { command: "pnpm test:e2e --grep @smoke" },
}
```

## Reusing the main branch image in releases

By default every env builds its own docker image, so a release builds the image of `stage` and `prod` again, although the main branch pipeline already built one for the same code.

If your image does not depend on the env (no env-specific build vars or build args baked in — e.g. a Rails app built with Cloud Native Buildpacks), set `build.reuseMainBranchImage`:

```ts
build: {
  type: "rails",
  reuseMainBranchImage: true,
},
```

In tagged-release pipelines, the `🔨 docker` job of every release env (`stage`, `prod`) then copies the image of the main branch env (`dev/<component>:<sha>`) to its own image name instead of building it. The copy happens in the registry (`docker buildx imagetools create --prefer-index=false`), takes seconds and keeps the digest, so stage and prod run exactly the image that ran on dev. It reuses the image of

- the tagged commit itself, or
- its parent, when the tagged commit only changes `releaseFiles` — the typical `chore(release)` commit of semantic-release that only updates `CHANGELOG.md`.

When there is no such image (e.g. the main branch pipeline was canceled before the image was pushed, or the release commit also bumps a file that ends up in the image), the job builds the image as before.

`true` is short for `{ releaseFiles: ["CHANGELOG.md"] }`. List additional files (relative to the repository root) if your release commit changes more files that do not affect the image:

```ts
reuseMainBranchImage: { releaseFiles: ["CHANGELOG.md", "docs/CHANGELOG.md"] },
```

This is not supported for `google-cloudrun` deploys and requires an env that builds on the main branch (`dev`).

## Project Images

When your build or test jobs need a specific Docker image (e.g. Java + Maven, Playwright, a custom toolchain), you can declare it under `images` and catladder builds it automatically in your pipeline — on GitLab and GitHub alike.

### How it works

1. You provide a `Dockerfile` — either a directory in your repo (e.g. `docker/java-build/Dockerfile`) or written inline in the config
2. You declare it in your catladder config under `images`
3. You reference it in any `jobImage` field using `{ image: "<name>" }`

Catladder will:

- **Hash** all files in the image directory (plus `hashExtraPaths` and `buildArgs`) at generation time and use the hash as the image tag
- **Generate a build job** (`🐳 image <name>`) in the `setup` stage. On GitLab it only runs when the image inputs change (via `rules:changes`); on GitHub it always runs, but a registry existence check skips the build when the tag already exists
- **Set `needs: optional: true`** on consumer jobs so they don't wait for the build job when it doesn't run

This means: **zero pipeline overhead** when the image hasn't changed, and automatic rebuilds when it does.

### Configuration

An image is declared either with a **directory** or with an **inline Dockerfile**:

```ts title="catladder.ts"
const config = {
  images: {
    // (a) a directory in the repository
    "java-build": {
      // directory containing a Dockerfile (also the default build context)
      dir: "docker/java-build",
      // optional: Docker build arguments (part of the content hash)
      buildArgs: { MAVEN_VERSION: "3.9.9" },
      // optional: extra files to include in hash + change detection
      hashExtraPaths: ["shared/settings.xml"],
    },
    // (b) an inline Dockerfile — as lines or as one string
    "db-tools": {
      dockerfile: [
        "FROM alpine:3.21",
        "RUN apk add --no-cache postgresql17-client",
      ],
    },
  },
  components: {
    api: {
      dir: "api",
      build: {
        type: "custom",
        jobImage: { image: "java-build" },
        docker: { type: "custom" },
      },
      deploy: {
        /* ... */
      },
    },
  },
} satisfies Config;
```

With `dir`, the directory must contain a `Dockerfile`. All files in it are part of the content hash and watched for changes — nothing is copied into `.catladder-generated`, the directory is used in place.

With `dockerfile`, the content is written to `.catladder-generated/images/project/<name>/Dockerfile` (generated, never edit it) so the pipeline builds from a committed, reviewable file. Use it for small images that only need `FROM` + a few `RUN`s.

### Build context

`context` sets the docker build context, relative to the repository root:

| declaration  | default context           |
| ------------ | ------------------------- |
| `dir`        | the `dir` itself          |
| `dockerfile` | the repository root (`.`) |

Set it explicitly when the image needs to `COPY` files from elsewhere, e.g. `{ dir: "docker/java-build", context: "." }` to build a Dockerfile that copies from the repository root.

:::warning
The build context is **not** part of the content hash — it can be the whole repository. Only the Dockerfile (or `dir`), `buildArgs` and `hashExtraPaths` are hashed. If your image `COPY`s a file and changing that file should rebuild the image, list it in `hashExtraPaths`.
:::

`{ image: "<name>" }` works in every `jobImage` field: build jobs, test jobs (`build.test.jobImage`), post-build tests, custom and pages deploys, and post-deploy verify jobs:

```ts title="catladder.ts"
build: {
  type: "node",
  test: {
    jobImage: { image: "playwright" },
  },
},
```

### How images are stored

Images are pushed to your project's own container registry:

- GitLab: `$CI_REGISTRY_IMAGE/job-images/<name>:<content-hash>`
- GitHub: `ghcr.io/<owner>/<repo>/job-images/<name>:<content-hash>`

GHCR image paths must be lowercase, so for a mixed-case GitHub owner or
repository name catladder writes the lowercased path
(`ghcr.io/acmecorp/nautilus/...`) into the generated workflows instead of
GitHub's `${{ github.repository }}` context, which interpolates the
display casing. It resolves the repository from the git remote; set
`pipelines.github.repository` if generation cannot see the remote.

The `job-images/` prefix keeps them apart from your deployable component images and build caches. Catladder's own built-in job images live under `catladder/` in the same registry. Old images remain in the registry and can be cleaned up via registry retention policies.

### Errors at generation time

`yarn catenv` fails fast (no pipeline files are written) when:

- a `jobImage` references a name that isn't declared in `images` — the error lists the declared names
- the declared `dir` doesn't exist
- the declared `dir` has no `Dockerfile`

(`dir` and `dockerfile` are mutually exclusive — declaring both is a type error.)

### Edge cases

- **First pipeline run**: the image doesn't exist yet, the build job runs and builds it, consumer jobs wait
- **Image deleted from registry**: consumer jobs will fail (the image can't be pulled). Re-run the pipeline after touching the Dockerfile to trigger a rebuild.
- **Config-only changes**: `buildArgs` / `hashExtraPaths` changes alter the image tag without touching the image directory — the build job also watches `catladder.ts`, so it still runs
- **Tagged releases**: GitLab's `rules:changes` may always evaluate to true for tags. The build job handles this gracefully by checking the registry first and skipping the build if the image already exists.

## Artifact retention (GitHub)

On GitHub, jobs hand their build output to later jobs as workflow artifacts. Catladder uploads these hand-off artifacts with a short retention of **3 days**, instead of the repository default (often 90 days), so they don't pile up in your storage quota. Report and project-configured artifacts keep the repository default.

Override it with `pipelines.github.artifactRetentionDays` (integer from 1 to 90):

```ts
const config = {
  pipelines: { github: { artifactRetentionDays: 7 } },
  // ...
};
```

When set, the value applies to **all** artifact uploads, not only the build hand-offs. An invalid value fails at generation time.

- It only affects uploads from newly generated workflows. Existing artifacts are not cleaned up or changed; deleting them is a decision per repository.
- Re-running a single job (or "Re-run failed jobs") after its inputs expired fails at the "Download artifacts" step. Re-run the whole workflow instead.
- GitLab output is unchanged (its build artifacts expire after 1 day).

## Main workflow concurrency (GitHub)

By default, the generated GitHub main workflow has no concurrency block, so successive pushes can run concurrently. Opt in with `pipelines.github.concurrency.main`:

```ts
const config = {
  pipelines: {
    github: {
      concurrency: {
        main: { group: "catladder-main", cancelInProgress: false },
      },
    },
  },
  // ...
};
```

When `main` is set (including `main: {}`), `group` defaults to `catladder-main` and `cancelInProgress` defaults to `false`. Runs in the group execute one at a time; GitHub can replace an older pending run with a newer one, so this does not guarantee every push runs.

Set `cancelInProgress: true` to cancel the running main pipeline when a new push arrives. Cloud Run jobs and service updates already started still finish; the next run deploys the newer state. **This can also cancel an in-flight auto release job in the main workflow. Queueing (`false`) is the safe choice for projects with automatic releases.**

This option affects only the GitHub main workflow. Review, release, stop and branch-trigger workflows keep their existing concurrency behavior, and GitLab output is unchanged.

## Runners (GitHub)

Every generated GitHub job runs on github's hosted `ubuntu-latest` by default. `pipelines.github.runner` changes the `runs-on` of the generated jobs — to a larger github runner, a self-hosted label, or a third-party runner provider that is much cheaper per minute:

```ts
const config = {
  pipelines: {
    github: {
      runner: {
        // build, test, lint, docker, deploy, … of all components
        default: { provider: "celesto", size: "memory" },
        // per job (name without emoji), optionally "<component>/<job>"
        jobs: { test: { provider: "celesto", size: "large" } },
        // per environment, wins over jobs and default
        environments: { prod: "ubuntu-latest" },
        // catladder's housekeeping jobs (image check, ✅ checks, triggers)
        light: { provider: "celesto", size: "standard" },
        // the release jobs (create release, release on green)
        release: "ubuntu-latest",
      },
    },
  },
  // ...
};
```

A plain value is the shorthand for `default`: `runner: { provider: "blacksmith" }` or `runner: "my-self-hosted-label"`.

| value                               | `runs-on`                                                            |
| ----------------------------------- | -------------------------------------------------------------------- |
| string                              | as is                                                                |
| `{ provider: "blacksmith", vcpu? }` | `blacksmith-<vcpu>vcpu-ubuntu-2404` (2 default, 4, 8, 16, 32)        |
| `{ provider: "celesto", size? }`    | `celesto-<size>` (micro, small, standard, memory default, large, xl) |

`light` defaults to the provider's small size (blacksmith 2 vCPU, celesto `standard`), or to `default` when that is a literal label. `release` defaults to `light`. GitHub bills every job as at least one minute, so many short housekeeping jobs add up; a provider's smallest size for `light` (celesto `micro`) avoids that at the cost of the provider's pickup time.

**Runners see every secret of the jobs they run.** GitHub delivers secrets and env vars decrypted to the runner machine, so choosing a provider is a data-protection decision (region, subprocessors, the customer's DPA). Keep the environments whose secrets matter on github's runners with `environments`, and set `release` (the release jobs push with the release deploy key) to `ubuntu-latest` as well. The provider's GitHub App must be installed on the repository. The `catladder-github-runners` agent skill has the full setup, cost estimation and checklist.

GitLab output is unchanged.

## Workspace Builds

Workspace builds are shared builds that are used by multiple components. There will be only one build job for all components that use the workspace build, but each component still will have its own docker build job.

This may speed up the build process if multiple components share the same build artifacts and greatly reduces the amount of build jobs in the pipeline (which can save money on CI/CD costs).

### Preconditions

- there should be a command in the root package.json that builds all artifacts for all components. This is usually a `yarn build` command.
- similarly there should be a `yarn test` and `yarn lint` command in the root package.json.
- the build command should create the artifacts in a `dist` directory in each component's directory (identical to standalone builds)
- if a component requires env vars during build, you have to set `dotEnv: true` (not `local`!) on that component

### Configuration

To configure a workspace build, you need to define a build in the `builds` section of the config:

```ts title="catladder.ts"
const config = {

  builds: {
    myWorkspace: {
      type: "node", // currently only node is supported
      // those are some default properties:
      dir: "."
      buildCommand: "yarn build"
      test: {
        command: "yarn test"
      },
      lint: {
        command: "yarn lint"
      },
      audit: {
        // the default command audits production dependencies and fails on
        // critical advisories; `level` moves that threshold
        level: "critical"
      },
    }
  },
  components: {
    api: {
       build: {
          from: "myWorkspace",
          // you can customize the docker config here;
          docker: {
            // ...
          }
       }

    }
  }
} satisfies Config;
```

Components that use those shared builds set the build property to ` from: "<workspace-name>"` like in the example above.

### Remarks

- you can still have components with standalone builds in the same project
- you can have multiple workspace builds in the same pipeline (if you really want...)
- if a component requires env var during build, you have to use `dotEnv: true` as mentioned above. The workspace build job will create a .env in each component that has `dotEnv: true` set before running the build command.

### Turbo Repo

You can use Turbo repo in workspace builds. You can install and configure it as usual.

for caching you can either:

- use remote cache (recommended)
- use gitlab cache:

```ts title="catladder.ts"
const config = {
  builds: {
    myWorkspace: {
      type: "node",
      cache: {
        paths: [".turbo"],
      },
    },
  },
  //...
} satisfies Config;
```

If your build relies on **.env** make sure to include .env in the cache settings:

```json
{
  "$schema": "https://turbo.build/schema.json",
  "tasks": {
    "dev": {
      "cache": false,
      "persistent": true
    },

    "build": {
      "dependsOn": ["^build"],
      "outputs": [".next/**", "dist/**"],
      "inputs": ["$TURBO_DEFAULT$", ".env"]
    },
    "lint": {},
    "test": {}
  }
}
```

See also: [Turbo docs on Handling .env files](https://turbo.build/repo/docs/crafting-your-repository/using-environment-variables#handling-env-files)

### Forcing a turbo build and bypassing the cache

If you want to force a turbo build and bypass the cache on gitlab CI, you can do so by running a pipeline manually in gitlab and setting the `TURBO_FORCE` environment variable to `true`.
