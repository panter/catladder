import type { ComponentContext } from "../../../types";
import {
  assertLocalAccessRunJob,
  getLocalAccessGcpRoles,
  getLocalAccessRunJobs,
  LOCAL_ACCESS_GCP_SA_NAME,
  RUN_JOB_ROLE,
} from "../../../localAccess";
import { getGcloudServiceAccountNames } from "../utils/serviceAccountNames";
import { getFullJobName } from "../utils/jobName";
import { getCloudRunDeployConfig } from "./common";

export const getLocalRunJobScripts = (
  context: ComponentContext,
  jobName: string,
) => {
  if (
    !["dev", "review"].includes(context.environment.envType) ||
    !getLocalAccessGcpRoles(context.fullConfig, context.env).length
  )
    return { revoke: [], grant: [], declared: false, removeLabel: false };
  const config = getCloudRunDeployConfig(context);
  const { fullIdentifier } = getGcloudServiceAccountNames(context, {
    name: LOCAL_ACCESS_GCP_SA_NAME,
    projectId: config.projectId,
  });
  const member = `serviceAccount:${fullIdentifier}`;
  const args = `--project='${config.projectId}' --region='${config.region}'`;
  const declared = getLocalAccessRunJobs(
    context.fullConfig,
    context.env,
    context.name,
  ).includes(jobName);
  if (declared) assertLocalAccessRunJob(context, jobName);
  return {
    declared,
    removeLabel: !declared,
    // Use gcloud's policy projection: the deploy image does not include jq.
    revoke: declared
      ? []
      : [
          'if echo "$exist_job_names" | grep -Fx "$current_job_name" >/dev/null; then',
          `  local_run_roles="$(gcloud run jobs get-iam-policy "$current_job_name" ${args} --flatten='bindings[].members[]' --filter='bindings.role=${RUN_JOB_ROLE} AND bindings.members=${member}' --format='value(bindings.role)')" || exit 1`,
          '  if [ -n "$local_run_roles" ]; then',
          `    gcloud run jobs remove-iam-policy-binding "$current_job_name" ${args} --member='${member}' --role='${RUN_JOB_ROLE}' --quiet >/dev/null || exit 1`,
          "  fi",
          "fi",
        ],
    grant: !declared
      ? []
      : [
          `if gcloud iam service-accounts describe '${fullIdentifier}' --project='${config.projectId}' --format='value(email)' >/dev/null 2>.local-access-account-error; then`,
          `  gcloud run jobs add-iam-policy-binding "$current_job_name" ${args} --member='${member}' --role='${RUN_JOB_ROLE}' >/dev/null || exit 1`,
          "elif grep -q 'NOT_FOUND:' .local-access-account-error; then",
          '  echo "Warning: local access account missing; run catladder project setup" >&2',
          "else",
          '  echo "Cannot check local access account" >&2; exit 1',
          "fi",
        ],
  };
};

/** Revoke orphaned jobs too, including jobs removed entirely from catladder.ts. */
export const getLocalRunRevokeScripts = (
  context: ComponentContext,
): string[] => {
  const revoke = getLocalRunJobScripts(context, "__undeclared").revoke;
  if (!revoke.length) return [];
  const declared = getLocalAccessRunJobs(
    context.fullConfig,
    context.env,
    context.name,
  );
  return [
    "for current_job_name in $exist_job_names; do",
    `  case "$current_job_name" in "${context.environment.fullName.toLowerCase()}-"*) ;; *) continue ;; esac`,
    ...declared.map(
      (job) =>
        `  if [ "$current_job_name" = "${getFullJobName(context, job)}" ]; then continue; fi`,
    ),
    ...revoke.map((line) => "  " + line),
    "done",
  ];
};
