import { inspectLocalAccessJobs } from "../../../../../gcloud/localAccessJobs";
import type { ComponentContext, Config } from "@catladder/pipeline";
import {
  diffRoleBindings,
  getLocalAccessGcpCredentialsEnvVars,
  getLocalAccessGcpRoles,
  isOfDeployType,
  validateLocalAccessRunJobs,
  getLocalAccessRunJobs,
  getRunJobRefusal,
  RUN_JOB_ROLE,
} from "@catladder/pipeline";
import {
  getLocalAccessServiceAccountNames,
  listUserManagedKeyIds,
} from "../../../../../gcloud/localAccess";
import { accountExists } from "../../../../../gcloud/serviceAccounts";
import { getLocalAccessVaultIncompatibility } from "../../../../../vault/localAccessCompat";
import { mapWithConcurrency } from "../../../../../utils/concurrency";
import type { DoctorReport } from "./DoctorReport";
import type { GcloudProjectInspector } from "./GcloudProjectInspector";

/**
 * compares the read-only local access service accounts (`localAccess`
 * in catladder.ts) with their declaration: missing account, missing and
 * extra bindings, and an account that exists although nothing is
 * declared any more. Expects an authenticated inspector.
 */
export const checkLocalAccess = async (
  report: DoctorReport,
  config: Config,
  contexts: ComponentContext[],
  inspector: GcloudProjectInspector,
) => {
  const results = await mapWithConcurrency(contexts, 5, async (context) => {
    const deployConfig = context.deploy?.config;
    if (!isOfDeployType(deployConfig, "google-cloudrun")) return null;
    const label = `${context.env}:${context.name}`;
    let declared: string[];
    try {
      validateLocalAccessRunJobs(config);
      for (const job of getLocalAccessRunJobs(
        config,
        context.env,
        context.name,
      )) {
        const refusal = getRunJobRefusal(context, job);
        if (refusal) throw new Error(`refused ${job}: ${refusal}`);
      }
      declared = getLocalAccessGcpRoles(config, context.env);
      getLocalAccessGcpCredentialsEnvVars(config, context.name);
    } catch (e) {
      return { label, invalid: e.message as string };
    }
    const { fullIdentifier } = getLocalAccessServiceAccountNames(
      context,
      deployConfig.projectId,
    );
    const exists = await accountExists(fullIdentifier);
    const member = `serviceAccount:${fullIdentifier}`;
    const bound = exists
      ? await inspector.getUnconditionalRolesOfMember(
          deployConfig.projectId,
          member,
        )
      : [];
    const conditional = exists
      ? await inspector.getConditionalRolesOfMember(
          deployConfig.projectId,
          member,
        )
      : [];
    const jobs = exists
      ? await inspectLocalAccessJobs(context, deployConfig.projectId)
      : [];
    const keyCount = exists
      ? (await listUserManagedKeyIds(fullIdentifier)).length
      : 0;
    return {
      label,
      env: context.env,
      review: context.environment?.envType === "review",
      componentName: context.name,
      declared,
      fullIdentifier,
      exists,
      bound,
      conditional,
      keyCount,
      jobs,
    };
  });

  const relevant = results.filter(
    (r) => r && ("invalid" in r || r.declared.length > 0 || r.exists),
  );
  if (relevant.length === 0) return;

  report.section("local access (read-only service accounts)");
  for (const result of relevant) {
    if (!result) continue;
    if ("invalid" in result) {
      report.fail(`${result.label}: ${result.invalid}`);
      continue;
    }
    const {
      label,
      declared,
      fullIdentifier,
      exists,
      bound,
      conditional,
      keyCount,
    } = result;
    const incompatible =
      declared.length > 0 ? getLocalAccessVaultIncompatibility(config) : null;
    if (incompatible) {
      report.fail(
        `${label}: localAccess cannot use the configured vault: ${incompatible}`,
      );
      continue;
    }
    const heal = `run: catladder project setup`;
    if (declared.length === 0) {
      report.warn(
        `${label}: ${fullIdentifier} exists although no local access is declared`,
        heal,
      );
    } else if (!exists) {
      report.fail(`${label}: ${fullIdentifier} does not exist`, heal);
    } else {
      for (const declaredJob of getLocalAccessRunJobs(
        config,
        result.env,
        result.componentName,
      )) {
        if (
          !result.review &&
          !result.jobs.some((job) => job.jobName === declaredJob)
        )
          report.fail(
            `${label}: declared job ${declaredJob} needs a deploy`,
            heal,
          );
      }
      for (const job of result.jobs) {
        const bindings = job.bindings.filter((b) =>
          b.members?.includes(`serviceAccount:${fullIdentifier}`),
        );
        if (job.declared && !job.labeled)
          report.fail(
            `${label}: ${job.name} needs a deploy (missing secret-free label)`,
            heal,
          );
        if (
          job.declared &&
          job.labeled &&
          !bindings.some((b) => b.role === RUN_JOB_ROLE && !b.condition)
        )
          report.fail(`${label}: ${job.name} missing run binding`, heal);
        if (
          bindings.some(
            (b) => !job.declared || b.condition || b.role !== RUN_JOB_ROLE,
          )
        )
          report.fail(
            `${label}: ${job.name} has undeclared or conditional job bindings`,
            heal,
          );
      }
      const { missing, extra } = diffRoleBindings(declared, bound);
      if (missing.length > 0) {
        report.fail(
          `${label}: local access account is missing roles: ${missing.join(", ")}`,
          heal,
        );
      }
      if (extra.length > 0) {
        report.fail(
          `${label}: local access account has undeclared roles: ${extra.join(", ")}`,
          heal,
        );
      }
      if (conditional.length > 0) {
        report.fail(
          `${label}: local access account has conditional roles (${conditional.join(", ")}) that setup does not remove`,
          "remove them by hand",
        );
      }
      if (keyCount !== 1) {
        report.fail(
          `${label}: local access account has ${keyCount} user-managed keys, expected exactly 1`,
          heal,
        );
      }
      if (
        missing.length === 0 &&
        extra.length === 0 &&
        conditional.length === 0 &&
        keyCount === 1
      ) {
        report.ok(
          `${label}: local access account has exactly the declared roles`,
        );
      }
    }
  }
};
