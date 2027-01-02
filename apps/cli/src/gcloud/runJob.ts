import { buildLogFilter } from "./logs/logQuery";
import { withIsolatedGcloud } from "./logs/readLogs";

/** Only the platform's terminal execution event is accepted, never application text. */
export const getJobCompletion = (
  entries: Record<string, any>[],
  execution: string,
): "succeeded" | "failed" | undefined => {
  for (const entry of entries) {
    if (
      entry.protoPayload?.methodName !== "/Jobs.RunJob" ||
      (entry.protoPayload?.response?.metadata?.name ??
        entry.protoPayload?.resourceName?.split("/").pop()) !== execution
    )
      continue;
    const condition = entry.protoPayload?.response?.status?.conditions?.find(
      (c: any) => c.type === "Completed",
    );
    if (condition?.status === "True") return "succeeded";
    if (condition?.status === "False") return "failed";
  }
  return undefined;
};

/** No gcloud error, response body or token is allowed across this boundary. */
export const runDeclaredJob = async (
  keyFile: string,
  project: string,
  region: string,
  name: string,
  timeoutSeconds: number,
  log: (message: string) => void,
): Promise<0 | 1 | 2> => {
  try {
    return await withIsolatedGcloud(keyFile, project, async (run) => {
      let execution: string;
      try {
        const token = (await run(["auth", "print-access-token"], 30000)).trim();
        if (!token) throw new Error("missing token");
        const response = await fetch(
          `https://run.googleapis.com/v2/projects/${encodeURIComponent(project)}/locations/${encodeURIComponent(region)}/jobs/${encodeURIComponent(name)}:run`,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${token}`,
              "Content-Type": "application/json",
            },
            body: "{}",
            signal: AbortSignal.timeout(Math.min(timeoutSeconds * 1000, 30000)),
          },
        );
        if (!response.ok) throw new Error("start failed");
        const operation = (await response.json()) as {
          metadata?: { name?: unknown };
          response?: { name?: unknown };
        };
        const full = operation.metadata?.name ?? operation.response?.name;
        const prefix = `projects/${project}/locations/${region}/jobs/${name}/executions/`;
        if (typeof full !== "string" || !full.startsWith(prefix))
          throw new Error("missing execution");
        execution = full.slice(prefix.length);
        if (!new RegExp(`^${name}-[a-z0-9-]+$`).test(execution))
          throw new Error("invalid execution");
      } catch {
        log("Job did not start or its execution could not be identified.");
        return 1;
      }
      log(execution);
      log(
        `Read logs: catladder logs <env:component> --job <name> --execution ${execution}`,
      );
      const deadline = Date.now() + timeoutSeconds * 1000;
      const filter =
        buildLogFilter({ kind: "job", name }) +
        ' AND logName="projects/' +
        project +
        '/logs/cloudaudit.googleapis.com%2Fsystem_event"' +
        ' AND protoPayload.methodName="/Jobs.RunJob"';
      while (Date.now() < deadline) {
        try {
          const entries = JSON.parse(
            await run(
              [
                "logging",
                "read",
                filter,
                "--format=json",
                "--limit=100",
                "--order=desc",
                "--freshness=1d",
              ],
              Math.max(1, deadline - Date.now()),
            ),
          );
          const status = getJobCompletion(entries, execution);
          if (status) {
            log(status);
            return status === "succeeded" ? 0 : 1;
          }
        } catch {
          /* An unavailable/unrecognised event gives unknown, never success. */
        }
        await new Promise((resolve) =>
          setTimeout(
            resolve,
            Math.min(2000, Math.max(0, deadline - Date.now())),
          ),
        );
      }
      log("Result unknown (timeout). Read the execution logs.");
      return 2;
    });
  } catch {
    log("Could not authenticate the local access account or start the job.");
    return 1;
  }
};
