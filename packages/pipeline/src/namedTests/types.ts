import type { TestJobCustom } from "../build/types";
import type { Services } from "../types/gitlab-ci-yml";

/**
 * a named test job: an entry of `tests` (test stage, next to lint and
 * test) or of `postBuildTests` (post-build stage, against the build
 * output)
 */
export type NamedTestJobConfig = TestJobCustom & {
  /**
   * command(s) to run, in the build directory (component dir, or the
   * workspace dir for workspace builds). Dependencies are installed for
   * node builds.
   */
  command: string | string[];

  /**
   * services the job needs, e.g. a database:
   *
   * ```ts
   * services: [{
   *   name: "postgres:17",
   *   alias: "postgres",
   *   variables: { POSTGRES_PASSWORD: "postgres" },
   * }]
   * ```
   *
   * The service is reachable by its alias as hostname. On github,
   * `command` and `entrypoint` of a service are not supported.
   */
  services?: Services;

  /**
   * variables for this job, e.g. `DATABASE_URL` pointing to a service
   * or `BASE_URL` for the test runner.
   *
   * The job gets the build vars of the component (like the build and
   * test jobs), but not the runtime vars and secrets of the deployed
   * environment: these jobs run before the deploy, also for
   * merge requests, and should use their own services.
   */
  vars?: Record<string, string>;

  /**
   * the environments (env names) this job runs in, e.g. `["dev"]` to
   * run an expensive suite only on the main branch and not on every
   * merge/pull request push, or `["review"]` for merge/pull requests
   * only. Works for component and workspace builds.
   *
   * Without it, the job runs in every env of a non-tagged-release
   * pipeline. Unknown env names fail the generation.
   *
   * @example ["dev"]
   */
  environments?: string[];

  /**
   * in merge/pull request pipelines, run the job only when the
   * MR/PR carries this label — e.g. an expensive coverage report on
   * demand. No effect in other pipelines (main branch, branch envs).
   *
   * The label is read when the pipeline starts: after adding it, push
   * again (gitlab: or "Run pipeline" on the MR). A re-run of a github
   * workflow still sees the labels of its original event.
   *
   * A job with an opt-in label never blocks a deploy (it only runs
   * sometimes); when it runs and fails, it still fails the pipeline
   * unless `allowFailure` is set.
   *
   * @example "coverage"
   */
  optInLabel?: string;

  /**
   * Whether the job is allowed to fail without blocking the pipeline.
   *
   * A job that may fail is no quality gate: deploys don't wait for it,
   * so e.g. a long coverage run doesn't delay the dev deploy.
   */
  allowFailure?: boolean;
};

/**
 * a test job that runs after the build, against the build output, and
 * blocks the deploy when it fails (e.g. an e2e suite against the
 * production build with a database service).
 *
 * The build artifacts (e.g. `dist`, `.next`) are already in place when
 * the command runs. The command is responsible for starting the app if
 * it needs one, e.g. via playwright's `webServer` option running
 * `next start`.
 */
export type PostBuildTestConfig = NamedTestJobConfig;

/**
 * an additional test job in the `test` stage, next to lint and test
 * (e.g. a typecheck, or a non-gating coverage report)
 */
export type TestConfig = NamedTestJobConfig;

/**
 * named post-build tests: each entry becomes its own job in the
 * `post-build` stage. Set an entry to `false` to disable it (e.g. in an
 * env-specific override).
 */
export type PostBuildTestsConfig = Record<string, PostBuildTestConfig | false>;

/**
 * named additional test jobs: each entry becomes its own job in the
 * `test` stage. Set an entry to `false` to disable it.
 */
export type TestsConfig = Record<string, TestConfig | false>;

export type WithNamedTests = {
  /**
   * tests that run after the build against the build output, in the
   * `post-build` stage between build and deploy. A failing post-build
   * test blocks the deploy.
   *
   * Each entry becomes its own job, e.g. `{ e2e: { command: "pnpm test:e2e" } }`.
   * Post-build tests don't run in tagged-release pipelines (like lint and test).
   * Limit a test to some envs with its `environments` option, or to
   * labelled merge/pull requests with `optInLabel`.
   */
  postBuildTests?: PostBuildTestsConfig;

  /**
   * additional test jobs in the `test` stage, in parallel to the
   * built-in lint / test / audit jobs. They reuse what the built-in
   * test job gets (install, node cache, job image, build vars,
   * runner variables).
   *
   * Each entry becomes its own job `🧪 <name>`, e.g. a non-gating
   * coverage report next to the gating test:
   *
   * ```ts
   * tests: {
   *   coverage: {
   *     command: ["COVERAGE=true pnpm test", "node scripts/coverage-summary.mjs"],
   *     allowFailure: true, // no quality gate: deploys don't wait for it
   *     artifacts: { paths: ["coverage-summary.md"], when: "always" },
   *     environments: ["dev", "review"],
   *     optInLabel: "coverage", // in MRs/PRs only with this label
   *   },
   * }
   * ```
   *
   * The names `lint`, `test` and `audit` are reserved for the built-in
   * jobs (configure those with their own keys). Like lint and test,
   * these jobs don't run in tagged-release pipelines.
   */
  tests?: TestsConfig;
};
