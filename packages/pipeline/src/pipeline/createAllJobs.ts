import { validateLocalAccessRunJobs } from "../localAccess";
import type { CreateAllComponentsContextProps } from "../context/createAllComponentsContext";
import { createAllComponentsContext } from "../context/createAllComponentsContext";
import { createWorkspaceContext } from "../context/createWorkspaceContext";
import type {
  AgentContext,
  ComponentContext,
  WorkspaceContext,
} from "../types";
import { componentContextHasWorkspaceBuild } from "../types";
import type { CatladderJob } from "../types/jobs";
import { createJobsForComponentContext } from "./createJobsForComponent";
import { createJobsForWorkspace } from "./createJobsForWorkspace";
import { createJobsForAgentContext } from "./agent/createJobsForAgentContext";
import { createAgentContext } from "./agent/createAgentContext";
import { resolveRequirements } from "./resolveRequirements";

export type AllCatladderJobs = {
  workspaces: Array<{
    context: WorkspaceContext;
    jobs: Array<CatladderJob>;
  }>;
  components: Array<{
    context: ComponentContext;
    jobs: Array<CatladderJob>;
  }>;
  agents: Array<{
    context: AgentContext;
    jobs: Array<CatladderJob>;
  }>;
};

export const createAllJobs = async ({
  config,
  trigger,
  pipelineType,
}: CreateAllComponentsContextProps): Promise<AllCatladderJobs> => {
  validateLocalAccessRunJobs(config);
  const allComponentsContext = await createAllComponentsContext({
    config,
    trigger,
    pipelineType,
  });

  return resolveRequirements({
    workspaces: await Promise.all(
      Object.keys(config.builds ?? {}).map(async (workspaceName) => {
        const componentsInAllEnvs = allComponentsContext.filter(
          (context) =>
            componentContextHasWorkspaceBuild(context) &&
            context.build.workspaceName === workspaceName,
        );

        const allEnvs = [...new Set(componentsInAllEnvs.map(({ env }) => env))];

        return await Promise.all(
          allEnvs.map(async (env) => {
            const workspaceContext = await createWorkspaceContext({
              components: componentsInAllEnvs.filter(
                ({ env: componentEnv }) => componentEnv === env,
              ),
              workspaceName,
              config,
              trigger,
              pipelineType,
              env,
            });

            return {
              context: workspaceContext,
              jobs: await createJobsForWorkspace(workspaceContext),
            };
          }),
        );
      }),
    ).then((f) => f.flat()),

    components: await Promise.all(
      allComponentsContext.map(async (context) => {
        return {
          context,
          jobs: await createJobsForComponentContext(context),
        };
      }),
    ),
    agents: await Promise.all(
      Object.keys(config.agents ?? {}).map(async (agentName) => {
        const context = await createAgentContext({ agentName, config });
        return {
          context,
          jobs: createJobsForAgentContext(context),
        };
      }),
    ).then((f) => f.flat()),
  });
};
