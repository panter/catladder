import {
  getLocalRunJobScripts,
  getLocalRunRevokeScripts,
} from "./localAccessRunJobs";
import { RUN_JOB_LABEL, RUN_JOB_LABEL_VALUE } from "../../../localAccess";
import type { ComponentContext } from "../../../types/context";

import { getLabels } from "../../../context/getLabels";
import { notNil } from "../../../utils";
import type { DeployConfigCloudRunJob } from "../../types/googleCloudRun";
import { createArgsString } from "../utils/createArgsString";
import { getFullJobName } from "../utils/jobName";
import {
  gcloudRunCmd,
  getCloudRunDeployConfig,
  getCommonCloudRunArgs,
  getCommonDeployArgs,
  makeLabelString,
} from "./common";
import { ENV_VARS_FILENAME } from "./constants";
import { createVolumeConfig } from "./volumes";
import { getCloudRunServiceOrJobArgsArg } from "../utils/getJobOrServiceArgs";

export const getDeleteJobsScripts = (context: ComponentContext) => {
  const commonArgs = getCommonCloudRunArgs(context);
  const commonArgsString = createArgsString(commonArgs);
  const jobsWithNames = getCloudRunJobsWithNames(context);

  return jobsWithNames.flatMap(({ fullJobName }) => [
    // first delete all job executions. Otherwise delete might fail if one of those is still running
    `${gcloudRunCmd()} jobs executions list ${commonArgsString} --job ${fullJobName} --format="value(name)" | xargs -I {} ${gcloudRunCmd()} jobs executions delete {}  --quiet ${commonArgsString}`,
    `${gcloudRunCmd()} jobs delete ${fullJobName} ${commonArgsString}`,
  ]);
};

export const getJobCreateScripts = (context: ComponentContext): string[] => {
  const jobs = getCloudRunJobsWithNames(context);
  if (!jobs.length) {
    const revoke = getLocalRunRevokeScripts(context);
    if (!revoke.length) return [];
    const { projectId, region } = getCloudRunDeployConfig(context);
    return [
      `exist_job_names="$(gcloud run jobs list --filter='metadata.name ~ ${context.env.toLowerCase()}.*${context.name.toLowerCase()}' --format='value(name)' --limit=999 --project='${projectId}' --region='${region}')"`,
      revoke.join("\n"),
    ];
  }
  return jobs.map(({ job, fullJobName, jobName }, jobIndex): string => {
    const localRun = getLocalRunJobScripts(context, jobName);
    const commandArray = Array.isArray(job.command)
      ? job.command
      : job.command.split(" ");

    const {
      image: commonImage,
      project,
      region,
      ...deployArgs
    } = getCommonDeployArgs(context, job.runtimeServiceAccount);
    const commonDeployArgsString = createArgsString(
      {
        command: `"${commandArray.join(",")}"`,
        args: getCloudRunServiceOrJobArgsArg(job.args),
        labels: `"${makeLabelString({ ...getLabels(context), ...(localRun.declared ? { [RUN_JOB_LABEL]: RUN_JOB_LABEL_VALUE } : {}) })},cloud-run-job-name=$current_job_name"`,
        image: `"${job.image ?? commonImage}"`,
        project,
        region,
        cpu: job.cpu,
        memory: job.memory ?? "512Mi",
        parallelism: job.parallelism ?? 1,

        "task-timeout": job.timeout ?? "10m",
        "env-vars-file": ENV_VARS_FILENAME,
        "max-retries": job.maxRetries ?? 0,

        ...deployArgs,

        // network
        "vpc-connector": job?.vpcConnector,
        "vpc-egress": job?.vpcEgress,
        network: job?.network,
        subnet: job?.subnet,
      },
      ...createVolumeConfig(job.volumes, "job"),
    );

    return [
      jobIndex === 0
        ? `exist_job_names="$(\n  ${gcloudRunCmd()} jobs list --filter='metadata.name ~ ${context.env.toLowerCase()}.*${context.name.toLowerCase()}' --format='value(name)' --limit=999 --project='${project}' --region='${region}'\n)"`
        : null,
      ...(jobIndex === 0 ? getLocalRunRevokeScripts(context) : []),
      `current_job_name="${fullJobName}"`,
      'if echo "$exist_job_names" | grep -Fx "$current_job_name" >/dev/null; then',
      `  ${gcloudRunCmd()} jobs update "$current_job_name" ${commonDeployArgsString}${localRun.removeLabel ? ` --remove-labels=${RUN_JOB_LABEL}` : ""}`,
      "else",
      `  ${gcloudRunCmd()} jobs create "$current_job_name" ${commonDeployArgsString}`,
      "fi",
      ...localRun.grant,
    ]
      .filter(notNil)
      .join("\n");
  });
};

export const getCloudRunJobsWithNames = (context: ComponentContext) => {
  const deployConfig = getCloudRunDeployConfig(context);

  const jobsWithNames = Object.entries(deployConfig.jobs ?? {})
    // filter out disabled jobs
    .filter((entry): entry is [string, DeployConfigCloudRunJob] =>
      Boolean(entry[1]),
    )
    .map(([jobName, job]) => ({
      fullJobName: getFullJobName(context, jobName),
      job,
      jobName,
    }));
  return jobsWithNames;
};
