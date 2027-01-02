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
    return { revoke: [], grant: [], declared: false };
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
    // Read and edit the policy as a whole: retain etag, other members and conditions.
    revoke: declared
      ? []
      : [
          'if echo "$exist_job_names" | grep -Fx "$current_job_name" >/dev/null; then',
          `  gcloud run jobs get-iam-policy "$current_job_name" ${args} --format=json > .local-access-job-policy.json || exit 1`,
          `  jq -e 'type == "object" and ((.bindings // []) | type == "array")' .local-access-job-policy.json >/dev/null || exit 1`,
          `  if jq -e --arg member '${member}' '.bindings[]? | select(.role == "${RUN_JOB_ROLE}") | .members[]? | select(. == $member)' .local-access-job-policy.json >/dev/null; then`,
          `    jq --arg member '${member}' '.bindings |= map(if .role == "${RUN_JOB_ROLE}" then .members -= [$member] else . end) | .bindings |= map(select(.members | length > 0))' .local-access-job-policy.json > .local-access-job-policy-new.json || exit 1`,
          `    gcloud run jobs set-iam-policy "$current_job_name" .local-access-job-policy-new.json ${args} --quiet >/dev/null || exit 1`,
          "  fi",
          "fi",
        ],
    grant: !declared
      ? []
      : [
          `if gcloud iam service-accounts describe '${fullIdentifier}' --project='${config.projectId}' --format='value(email)' >/dev/null 2>.local-access-account-error; then`,
          `  gcloud run jobs add-iam-policy-binding "$current_job_name" ${args} --member='${member}' --role='${RUN_JOB_ROLE}' --condition=None >/dev/null || exit 1`,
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
