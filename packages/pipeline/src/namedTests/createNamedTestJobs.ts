import { createArtifactsConfig } from "../build/base/createArtifactsConfig";
import { getNodeCache } from "../build/node/cache";
import { NODE_RUNNER_BUILD_VARIABLES } from "../build/node/constants";
import {
  ensureNodeVersion,
  getPackageManagerInstall,
} from "../build/node/packageManagerInstall";
import { isOfBuildType } from "../build/types";
import { getAllEnvsInAllComponents } from "../config/configruedEnvs";
import { getRunnerImage } from "../runner";
import type { ComponentContext, WorkspaceContext } from "../types/context";
import type { Requirement } from "../types/jobs";
import { CatladderJob } from "../types/jobs";
import { ensureArray } from "../utils";
import type { NamedTestJobConfig, TestsConfig } from "./types";

export const POST_BUILD_TEST_STAGE = "post-build";

/**
 * the two kinds of named test jobs: `tests` run in the test stage next
 * to lint / test / audit, `postBuildTests` after the build against its
 * output
 */
export type NamedTestKind = "tests" | "postBuildTests";

export const postBuildTestJobName = (name: string) => `🔬 ${name}`;
export const testJobName = (name: string) => `🧪 ${name}`;

/**
 * names of the built-in test-stage jobs, configured with their own keys
 */
const RESERVED_TEST_NAMES = ["lint", "test", "audit"];

const getNamedTestsConfig = (
  context: ComponentContext | WorkspaceContext,
  kind: NamedTestKind,
): TestsConfig | undefined => {
  if (context.type === "workspace") {
    return context.build.config[kind];
  }
  if (context.build.type === "disabled") {
    return undefined;
  }
  return context.build.config[kind];
};

/**
 * whether the build output is a node project, so the job has to install
 * the dependencies before running the tests
 */
const isNodeBuild = (context: ComponentContext | WorkspaceContext) => {
  if (context.type === "workspace") {
    return true; // workspace builds are node builds
  }
  if (context.build.type === "fromWorkspace") {
    return true;
  }
  if (context.build.type === "standalone") {
    return isOfBuildType(
      context.build.config,
      "node",
      "node-static",
      "storybook",
      "meteor",
    );
  }
  return false;
};

const hasBuildCommand = (buildCommand: unknown) =>
  buildCommand !== null && buildCommand !== false;

/**
 * whether the build creates an app build job with artifacts. Rails builds
 * and builds with `buildCommand: false` only build the docker image.
 */
const hasBuildArtifacts = (context: ComponentContext | WorkspaceContext) => {
  if (context.type === "workspace") {
    return hasBuildCommand(context.build.config.buildCommand);
  }
  if (context.build.type === "fromWorkspace") {
    return hasBuildCommand(context.build.workspaceBuildConfig.buildCommand);
  }
  if (context.build.type === "standalone") {
    return (
      !isOfBuildType(context.build.config, "rails") &&
      hasBuildCommand(context.build.config.buildCommand)
    );
  }
  return false;
};

const getDefaultImage = (context: ComponentContext | WorkspaceContext) => {
  if (
    context.type === "component" &&
    context.build.type === "standalone" &&
    isOfBuildType(context.build.config, "custom")
  ) {
    // custom builds bring their own toolchain image
    return context.build.config.jobImage;
  }
  return getRunnerImage("jobs-default");
};

/**
 * whether a post-build test runs in the context's env (its
 * `environments` list, all envs without one)
 */
const runsInEnv = (
  context: ComponentContext | WorkspaceContext,
  kind: NamedTestKind,
  name: string,
  test: NamedTestJobConfig,
) => {
  if (test.environments === undefined) {
    return true;
  }
  if (!Array.isArray(test.environments)) {
    throw new Error(
      `${context.name}: ${kind}.${name}.environments must be a list of env names, got: ${JSON.stringify(test.environments)}`,
    );
  }
  // a typo would silently drop the test everywhere
  const knownEnvs = getAllEnvsInAllComponents(context.fullConfig);
  const unknown = test.environments.filter((env) => !knownEnvs.includes(env));
  if (unknown.length > 0) {
    throw new Error(
      `${context.name}: ${kind}.${name}.environments contains unknown env(s) ${unknown.join(", ")} (known: ${knownEnvs.join(", ")})`,
    );
  }
  return test.environments.includes(context.env);
};

/**
 * jobs for `tests` (test stage, in parallel to lint / test / audit) or
 * `postBuildTests` (post-build stage, after the build, against the build
 * artifacts). Both are quality gates — a failing one blocks the deploy —
 * unless they may fail (`allowFailure`) or only run on demand
 * (`optInLabel`).
 */
export const createNamedTestJobs = async (
  context: ComponentContext | WorkspaceContext,
  kind: NamedTestKind,
): Promise<CatladderJob[]> => {
  // like lint and test: tagged releases deploy what was already tested
  if (context.trigger === "taggedRelease") {
    return [];
  }
  const enabledTests = Object.entries(
    getNamedTestsConfig(context, kind) ?? {},
  ).filter(
    (entry): entry is [string, NamedTestJobConfig] => entry[1] !== false,
  );
  if (kind === "tests") {
    const reserved = enabledTests.find(([name]) =>
      RESERVED_TEST_NAMES.includes(name.toLowerCase()),
    );
    if (reserved) {
      throw new Error(
        `${context.name}: tests.${reserved[0]} is reserved for the built-in ${reserved[0]} job, configure it with the \`${reserved[0].toLowerCase()}\` key of the build instead`,
      );
    }
  }

  const tests = enabledTests.filter(([name, test]) =>
    runsInEnv(context, kind, name, test),
  );
  if (tests.length === 0) {
    return [];
  }

  const nodeBuild = isNodeBuild(context);
  const [packageManagerInstall, nodeCache] = nodeBuild
    ? await Promise.all([
        getPackageManagerInstall(context),
        // pull-only: the build job is the designated cache writer
        getNodeCache(context, "pull"),
      ])
    : [null, null];

  const postBuild = kind === "postBuildTests";
  // components built in a workspace test the workspace build output
  const from =
    context.type === "component" && context.build.type === "fromWorkspace"
      ? { workspace: context.build.workspaceName }
      : undefined;
  const buildRequirement: Requirement = hasBuildArtifacts(context)
    ? { capability: "buildArtifacts", artifacts: true, strict: true, from }
    : // no build artifacts (e.g. rails): run after the build (docker image)
      { capability: "build", artifacts: false, from };

  return tests.map(([name, test]) => {
    const artifactsConfig = createArtifactsConfig(
      context.build.dir,
      test.artifactsReports,
      test.artifacts,
    );
    // the label only restricts merge/pull request pipelines
    const optInLabel = context.trigger === "mr" ? test.optInLabel : undefined;
    // a job that may fail, or that only runs on demand, gates nothing:
    // deploys must neither wait for it nor depend on it existing
    const isQualityGate = !test.allowFailure && !test.optInLabel;
    return new CatladderJob({
      name: postBuild ? postBuildTestJobName(name) : testJobName(name),
      stage: postBuild ? POST_BUILD_TEST_STAGE : "test",
      ...(postBuild ? { envMode: "stagePerEnv" as const } : {}),
      provides: isQualityGate ? ["qualityGate"] : [],
      needs: [],
      requires: postBuild ? [buildRequirement] : undefined,
      onlyWithMrLabel: optInLabel,
      image: test.jobImage ?? getDefaultImage(context),
      services: test.services,
      // neutral cache declarations, lowered by each backend
      caches: nodeCache ?? undefined,
      variables: {
        APP_PATH: context.build.dir,
        ...(context.type === "component"
          ? context.environment.jobOnlyVars.build.envVars
          : {}),
        ...(test.vars ?? {}),
      },
      runnerVariables: {
        ...(nodeBuild ? NODE_RUNNER_BUILD_VARIABLES : {}),
        ...(test.runnerVariables ?? {}),
      },
      script: [
        ...(nodeBuild ? ensureNodeVersion(context) : []),
        `cd ${context.build.dir}`,
        ...(packageManagerInstall ?? []),
        ...ensureArray(test.command),
      ],
      allow_failure: test.allowFailure,
      timeout: test.timeout,
      // post-build reports and screenshots are most needed when the
      // tests fail
      ...(artifactsConfig
        ? postBuild
          ? {
              artifacts: {
                when: "always",
                ...artifactsConfig.artifacts,
              },
            }
          : artifactsConfig
        : {}),
    });
  });
};

export const createPostBuildTestJobs = (
  context: ComponentContext | WorkspaceContext,
) => createNamedTestJobs(context, "postBuildTests");

export const createTestsJobs = (context: ComponentContext | WorkspaceContext) =>
  createNamedTestJobs(context, "tests");

const jobIdOf = (jobName: string) =>
  jobName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

/**
 * named test names are chosen by the user. Github job ids drop the
 * emoji of the job name, so e.g. a post-build test named `test` would
 * clash with the `🧪 test` job.
 */
export const assertUniqueNamedTestNames = (
  context: ComponentContext | WorkspaceContext,
  namedTestJobs: CatladderJob[],
  otherJobs: CatladderJob[],
) => {
  const seenIds = new Set(otherJobs.map((job) => jobIdOf(job.name)));
  // also catches two named tests that only differ in case or
  // punctuation (e.g. `e2e` and `E2E`)
  const clash = namedTestJobs.find((job) => {
    const id = jobIdOf(job.name);
    const isClash = seenIds.has(id);
    seenIds.add(id);
    return isClash;
  });
  if (clash) {
    throw new Error(
      clash.stage === POST_BUILD_TEST_STAGE
        ? `${context.name}: post-build test '${clash.name}' clashes with another job of the same name, please rename it in postBuildTests`
        : `${context.name}: test '${clash.name}' clashes with another job of the same name, please rename it in tests`,
    );
  }
};
