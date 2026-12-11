import { WORKSPACE_BUILD_TYPES } from "../build";
import {
  assertUniqueNamedTestNames,
  createPostBuildTestJobs,
  createTestsJobs,
} from "../namedTests/createNamedTestJobs";
import type { WorkspaceContext } from "../types/context";
import type { CatladderJob } from "../types/jobs";

export const createJobsForWorkspace = async (
  context: WorkspaceContext,
): Promise<CatladderJob[]> => {
  const [buildJobs, testsJobs, postBuildTestJobs] = await Promise.all([
    WORKSPACE_BUILD_TYPES[context.build.buildType].jobs(context),
    createTestsJobs(context),
    createPostBuildTestJobs(context),
  ]);
  assertUniqueNamedTestNames(
    context,
    [...testsJobs, ...postBuildTestJobs],
    buildJobs,
  );

  return [...buildJobs, ...testsJobs, ...postBuildTestJobs];
};
