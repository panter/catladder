import { execFile } from "child_process";
import { promisify } from "util";
import { mkdtemp, writeFile, rm } from "fs/promises";
import { tmpdir } from "os";
import { join } from "path";
import type { ComponentContext } from "@catladder/pipeline";
import {
  getLabels,
  getLocalAccessRunJobs,
  getRunJobRefusal,
  RUN_JOB_LABEL,
  RUN_JOB_LABEL_VALUE,
  RUN_JOB_ROLE,
  validateLocalAccessRunJobs,
} from "@catladder/pipeline";
import { getLocalAccessServiceAccountNames } from "./localAccess";

const execFileAsync = promisify(execFile);
const run = async (args: string[]) =>
  (await execFileAsync("gcloud", args)).stdout;
export type JobBinding = {
  role: string;
  members?: string[];
  condition?: unknown;
};
export type LocalAccessJob = {
  name: string;
  jobName?: string;
  declared: boolean;
  labeled: boolean;
  refusal?: string;
  bindings: JobBinding[];
  policy: Record<string, unknown>;
};
const escapeRegex = (text: string) =>
  text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Only names and labels are read, never job env values. */
export const inspectLocalAccessJobs = async (
  context: ComponentContext,
  projectId: string,
): Promise<LocalAccessJob[]> => {
  const config = context.deploy?.config;
  if (config?.type !== "google-cloudrun") return [];
  const args = [`--project=${projectId}`, `--region=${config.region}`];
  const rows: {
    metadata: { name: string; labels?: Record<string, string> };
  }[] = JSON.parse(
    await run([
      "run",
      "jobs",
      "list",
      ...args,
      "--format=json(metadata.name,metadata.labels)",
    ]),
  );
  const prefix =
    [context.fullConfig.customerName, context.fullConfig.appName, context.env]
      .map(escapeRegex)
      .join("-") +
    (context.environment.instance.type === "review" ? "-(?:mr|pr)[0-9]+" : "") +
    "-" +
    escapeRegex(context.name) +
    "-";
  const pattern = new RegExp(`^${prefix.toLowerCase()}([a-z0-9][a-z0-9-]*)$`);
  const declared = getLocalAccessRunJobs(
    context.fullConfig,
    context.env,
    context.name,
  );
  const componentLabel = getLabels(context)["component-name"];
  return Promise.all(
    rows.flatMap((row) => {
      const name = row.metadata?.name?.split("/").pop() ?? "";
      const match = name.match(pattern);
      if (!match || row.metadata.labels?.["component-name"] !== componentLabel)
        return [];
      return [
        (async () => {
          const policy = JSON.parse(
            await run([
              "run",
              "jobs",
              "get-iam-policy",
              name,
              ...args,
              "--format=json",
            ]),
          );
          return {
            name,
            jobName: match[1],
            declared: declared.includes(match[1]),
            labeled:
              row.metadata.labels?.[RUN_JOB_LABEL] === RUN_JOB_LABEL_VALUE,
            refusal: declared.includes(match[1])
              ? getRunJobRefusal(context, match[1])
              : undefined,
            bindings: policy.bindings ?? [],
            policy,
          };
        })(),
      ];
    }),
  );
};

/** Revoke before reporting invalid/refused declarations; never grant old unlabelled jobs. */
export const syncLocalAccessJobs = async (
  context: ComponentContext,
  projectId: string,
  enabled: boolean,
  log: (message: string) => void,
): Promise<void> => {
  let invalid: Error | undefined;
  try {
    validateLocalAccessRunJobs(context.fullConfig);
  } catch (e) {
    invalid = e as Error;
  }
  const config = context.deploy?.config;
  if (config?.type !== "google-cloudrun") return;
  const member = `serviceAccount:${getLocalAccessServiceAccountNames(context, projectId).fullIdentifier}`;
  const args = [`--project=${projectId}`, `--region=${config.region}`];
  const jobs = await inspectLocalAccessJobs(context, projectId);
  for (const job of jobs) {
    const desired =
      enabled && !invalid && job.declared && !job.refusal && job.labeled;
    const bindings = job.bindings
      .map((binding) => ({
        ...binding,
        members: binding.members?.filter(
          (m) =>
            m !== member ||
            (desired && binding.role === RUN_JOB_ROLE && !binding.condition),
        ),
      }))
      .filter((b) => b.members?.length);
    if (JSON.stringify(bindings) !== JSON.stringify(job.bindings)) {
      const folder = await mkdtemp(join(tmpdir(), "catladder-job-policy-"));
      try {
        const file = join(folder, "policy.json");
        await writeFile(file, JSON.stringify({ ...job.policy, bindings }), {
          mode: 0o600,
        });
        await run([
          "run",
          "jobs",
          "set-iam-policy",
          job.name,
          file,
          ...args,
          "--quiet",
        ]);
      } finally {
        await rm(folder, { recursive: true, force: true });
      }
    }
    if (
      desired &&
      !job.bindings.some(
        (b) =>
          b.role === RUN_JOB_ROLE &&
          !b.condition &&
          b.members?.includes(member),
      )
    ) {
      await run([
        "run",
        "jobs",
        "add-iam-policy-binding",
        job.name,
        ...args,
        `--member=${member}`,
        `--role=${RUN_JOB_ROLE}`,
      ]);
    }
    if (job.labeled && (!job.declared || job.refusal || invalid)) {
      await run([
        "run",
        "jobs",
        "update",
        job.name,
        ...args,
        `--remove-labels=${RUN_JOB_LABEL}`,
      ]);
    }
    if (enabled && job.declared && !job.labeled)
      log(
        `${job.name}: deploy before granting local run access (missing secret-free label)`,
      );
  }
  if (invalid) throw invalid;
  // Also refuse declarations for jobs that have not been deployed yet.
  for (const name of getLocalAccessRunJobs(
    context.fullConfig,
    context.env,
    context.name,
  )) {
    const reason = getRunJobRefusal(context, name);
    if (reason) throw new Error(`localAccess: refused ${name}: ${reason}`);
  }
};
