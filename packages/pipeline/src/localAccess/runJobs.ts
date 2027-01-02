import { getAllEnvs } from "../config/configruedEnvs";
import { getEnvConfig } from "../context/getEnvConfig";
import { getEnvType, getDeclaredEnvType } from "../context/getEnvType";
import { getEnvironmentContext } from "../context/getEnvironmentContext";
import { getBuildInfoVariables } from "../context/getBuildInfoVariables";
import { GCLOUD_DEPLOY_CREDENTIALS_KEY } from "../deploy/cloudRun/constants";
import { isOfDeployType } from "../deploy/types";
import type { ComponentContext, Config } from "../types";
import { getLocalAccessConfig, getLocalAccessGcpRoles } from "./index";

export const RUN_JOB_ROLE = "roles/run.invoker";
export const RUN_JOB_LABEL = "catladder-run-job";
export const RUN_JOB_LABEL_VALUE = "secret-free";
export const RUN_JOB_SECRET_WARNING =
  "Run responses may expose deployed env values (unverified). Jobs with secrets or non-generated shell references are refused; Cloud SQL jobs include DB_PASSWORD.";

export const getLocalAccessRunJobs = (
  config: Config,
  env: string,
  component: string,
): string[] =>
  getLocalAccessConfig(config, env)?.gcp?.runJobs?.[component] ?? [];

/** Validate even declarations outside the pipeline's current trigger. */
export const validateLocalAccessRunJobs = (config: Config): void => {
  if (config.localAccess && config.localAccess.gcp?.runJobs !== undefined) {
    throw new Error(
      "localAccess.gcp.runJobs must be declared in environments.<env>.localAccess, never in the project default",
    );
  }
  for (const [env, entry] of Object.entries(config.environments ?? {})) {
    if (
      !entry ||
      !entry.localAccess ||
      entry.localAccess.gcp?.runJobs === undefined
    )
      continue;
    const actions = entry.localAccess.gcp.runJobs;
    const declaredType = getDeclaredEnvType(config.environments, env);
    if (declaredType && declaredType !== "dev" && declaredType !== "review")
      throw new Error(
        `localAccess (${env}): runJobs is allowed only in dev/review environments`,
      );
    if (env === "local")
      throw new Error(
        "localAccess runJobs is allowed only in dev/review environments",
      );
    if (!getLocalAccessGcpRoles(config, env).includes("roles/logging.viewer")) {
      throw new Error(
        `localAccess (${env}): runJobs requires roles/logging.viewer (presets: ["logs"])`,
      );
    }
    for (const [component, jobs] of Object.entries(actions)) {
      if (!config.components[component])
        throw new Error(
          `localAccess (${env}): unknown component '${component}'`,
        );
      if (!getAllEnvs(config, component).includes(env)) continue;
      const resolved = getEnvConfig(config, component, env);
      const type = getEnvType(env, resolved, config.environments);
      if (type !== "dev" && type !== "review")
        throw new Error(
          `localAccess (${env}:${component}): runJobs is allowed only in dev/review environments`,
        );
      if (!isOfDeployType(resolved.deploy, "google-cloudrun"))
        throw new Error(
          `localAccess (${env}:${component}): runJobs requires google-cloudrun`,
        );
      for (const job of jobs) {
        if (!/^[a-z0-9][a-z0-9-]*$/.test(job) || !resolved.deploy.jobs?.[job]) {
          throw new Error(
            `localAccess (${env}:${component}): unknown or disabled job '${job}'`,
          );
        }
      }
    }
    // An empty mapping is still an action declaration, and must not hide a forbidden env.
    if (
      !Object.keys(actions).length &&
      !["dev", "review"].includes(getEnvType(env, {}, config.environments))
    ) {
      throw new Error(
        `localAccess (${env}): runJobs is allowed only in dev/review environments`,
      );
    }
  }
};

/** Fail closed after cross-component env references have been resolved. */
export const getRunJobRefusal = (
  context: ComponentContext,
  jobName: string,
): string | undefined => {
  const deploy = context.deploy?.config;
  if (!isOfDeployType(deploy, "google-cloudrun") || !deploy.jobs?.[jobName])
    return "unknown Cloud Run job";
  if (
    context.environment.secretEnvVarKeys.some(
      ({ key }) => key !== GCLOUD_DEPLOY_CREDENTIALS_KEY,
    )
  )
    return "component has secret env vars (including DB_PASSWORD)";
  const job = deploy.jobs[jobName];
  if (!job) return "disabled job";
  const envContext = getEnvironmentContext({
    config: context.fullConfig,
    env: context.env,
    componentName: context.name,
    pipelineType: context.pipelineType,
  });
  // Exact generated expressions only. A CL_* prefix is never an allow-list.
  const generated = [
    ...Object.values(getBuildInfoVariables(envContext)).map(String),
    ...(context.environment.reviewSlug
      ? [String(context.environment.reviewSlug)]
      : []),
  ]
    .filter((s) => s.includes("$"))
    .sort((a, b) => b.length - a.length);
  const values = [
    ...Object.entries(context.environment.envVars)
      .filter(([key]) => key !== GCLOUD_DEPLOY_CREDENTIALS_KEY)
      .map(([, value]) => value),
    ...(Array.isArray(job.command) ? job.command : [job.command]),
    ...(job.args ?? []),
  ];
  for (const value of values) {
    let text = String(value ?? "");
    for (const expression of generated) text = text.split(expression).join("");
    // BashExpression.toLowerCase emits this exact transform around review names.
    // Only literal characters remain after the allowed review expression was removed.
    text = text.replace(
      /\$\(printf %s "[A-Za-z0-9_.:/-]*" \| awk '\{print tolower\(\$0\)\}'\)/g,
      "",
    );
    if (/\$|`/.test(text))
      return "job contains a non-generated shell reference";
  }
  return undefined;
};

export const assertLocalAccessRunJob = (
  context: ComponentContext,
  job: string,
): void => {
  validateLocalAccessRunJobs(context.fullConfig);
  if (
    !getLocalAccessRunJobs(
      context.fullConfig,
      context.env,
      context.name,
    ).includes(job)
  )
    throw new Error(
      `job '${job}' is not declared in environments.${context.env}.localAccess.gcp.runJobs.${context.name}`,
    );
  const reason = getRunJobRefusal(context, job);
  if (reason)
    throw new Error(
      `localAccess (${context.env}:${context.name}/${job}): refused: ${reason}. ${RUN_JOB_SECRET_WARNING}`,
    );
};
