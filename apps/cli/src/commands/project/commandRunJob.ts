import {
  assertLocalAccessRunJob,
  getAllEnvs,
  isOfDeployType,
  validateLocalAccessRunJobs,
} from "@catladder/pipeline";
import { defineCommand } from "../../core/defineCommand";
import {
  getPipelineContextByChoice,
  getProjectConfig,
  parseChoice,
} from "../../config/getProjectConfig";
import { envAndComponents } from "../../apps/cli/commands/project/utils/autocompletions";
import { resolveLogTarget } from "../../gcloud/logs/logQuery";
import { runDeclaredJob } from "../../gcloud/runJob";
import { getLocalAccessKeyFilePath } from "../../localAccess/keyFiles";
import { hasDeployType } from "../availability";

export const commandRunJob = defineCommand({
  name: "run-job",
  description:
    "rerun an explicitly declared dev/review Cloud Run job as deployed, using the local access key (no overrides)",
  group: "project",
  isAvailable: hasDeployType("google-cloudrun"),
  inputs: {
    envComponent: {
      type: "string",
      message: "environment:component",
      positional: true,
      choices: async () => envAndComponents(),
    },
    job: { type: "string", message: "declared Cloud Run job name" },
    reviewSlug: {
      type: "string",
      message: "review app, e.g. pr112 or mr12",
      required: false,
    },
    timeout: {
      type: "number",
      message: "seconds to wait for the execution result",
      default: 300,
    },
  },
  execute: async (ctx) => {
    const { env, componentName } = parseChoice(await ctx.get("envComponent"));
    const config = await getProjectConfig();
    if (!componentName || !config.components[componentName])
      throw new Error("need a known env:component, e.g. dev:web");
    if (!getAllEnvs(config, componentName).includes(env))
      throw new Error(`unknown environment '${env}' for ${componentName}`);
    validateLocalAccessRunJobs(config);
    const context = await getPipelineContextByChoice(env, componentName);
    const job = await ctx.get("job");
    assertLocalAccessRunJob(context, job);
    const deploy = context.deploy?.config;
    if (!isOfDeployType(deploy, "google-cloudrun"))
      throw new Error("run-job needs google-cloudrun");
    const target = resolveLogTarget(context, {
      job,
      reviewSlug: await ctx.get("reviewSlug"),
    });
    const timeout = await ctx.get("timeout");
    if (!Number.isFinite(timeout) || timeout <= 0 || timeout > 86400)
      throw new Error(
        "--timeout must be between 0 and 86400 seconds (exclusive of 0)",
      );
    const key = await getLocalAccessKeyFilePath(env, componentName);
    if (!key)
      throw new Error(
        "no local access key: run catladder project setup, then catenv (catenv --vault-mode refresh on another machine)",
      );
    process.exitCode = await runDeclaredJob(
      key,
      deploy.projectId,
      deploy.region,
      target.name,
      timeout,
      (line) => process.stdout.write(line + "\n"),
    );
  },
});
