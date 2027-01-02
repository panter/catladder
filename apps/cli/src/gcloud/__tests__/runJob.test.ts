import { afterEach, describe, expect, it, vi } from "vitest";
import { runDeclaredJob, getJobCompletion } from "../runJob";
import { withIsolatedGcloud } from "../logs/readLogs";
vi.mock("../logs/readLogs", () => ({ withIsolatedGcloud: vi.fn() }));
const name = "acme-app-dev-web-seed";
const execution = `${name}-abc12`;
const event = (status: string) => ({
  protoPayload: {
    methodName: "/Jobs.RunJob",
    resourceName: `namespaces/p/executions/${execution}`,
    response: { status: { conditions: [{ type: "Completed", status }] } },
  },
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
const setup = (status = "True") => {
  const run = vi.fn(async (args: string[]) =>
    args[0] === "auth" ? "PRIVATE_TOKEN" : JSON.stringify([event(status)]),
  );
  vi.mocked(withIsolatedGcloud).mockImplementation(async (_key, _project, fn) =>
    fn(run),
  );
  const fetch = vi.fn(async () => ({
    ok: true,
    json: async () => ({
      metadata: {
        name: `projects/p/locations/r/jobs/${name}/executions/${execution}`,
        env: "PRIVATE_RESPONSE",
      },
    }),
  }));
  vi.stubGlobal("fetch", fetch);
  return { run, fetch, log: vi.fn() };
};
describe("run declared job transport", () => {
  it.each([
    ["True", 0],
    ["False", 1],
  ] as const)(
    "reports %s as exit %s without reading job/execution resources",
    async (status, code) => {
      const { run, fetch, log } = setup(status);
      expect(await runDeclaredJob("/key", "p", "r", name, 1, log)).toBe(code);
      expect(fetch).toHaveBeenCalledWith(
        `https://run.googleapis.com/v2/projects/p/locations/r/jobs/${name}:run`,
        expect.objectContaining({ method: "POST", body: "{}" }),
      );
      expect(run.mock.calls.map(([a]) => a.slice(0, 2))).toEqual([
        ["auth", "print-access-token"],
        ["logging", "read"],
      ]);
      expect(run.mock.calls[1][0][2]).toBe(
        `resource.type="cloud_run_job" AND resource.labels.job_name="${name}" AND logName="projects/p/logs/cloudaudit.googleapis.com%2Fsystem_event" AND protoPayload.methodName="/Jobs.RunJob"`,
      );
      expect(JSON.stringify(log.mock.calls)).not.toMatch(
        /PRIVATE_TOKEN|PRIVATE_RESPONSE/,
      );
      expect(log).toHaveBeenCalledWith(execution);
      expect(JSON.stringify(fetch.mock.calls)).not.toContain("overrides");
    },
  );
  it("sanitizes failed starts including network errors carrying credentials", async () => {
    const { fetch, log } = setup();
    fetch.mockRejectedValue(new Error("PRIVATE_TOKEN"));
    expect(await runDeclaredJob("/key", "p", "r", name, 1, log)).toBe(1);
    expect(JSON.stringify(log.mock.calls)).not.toContain("PRIVATE_TOKEN");
  });
  it("rejects a 403 even when its body contains an execution name", async () => {
    const { fetch, run, log } = setup();
    const json = vi.fn(async () => ({
      metadata: {
        name: `projects/p/locations/r/jobs/${name}/executions/${execution}`,
        env: "PRIVATE_RESPONSE",
      },
    }));
    fetch.mockResolvedValue({ ok: false, json });
    expect(await runDeclaredJob("/key", "p", "r", name, 1, log)).toBe(1);
    expect(json).not.toHaveBeenCalled();
    expect(run).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(log.mock.calls)).not.toMatch(
      /PRIVATE_RESPONSE|abc12/,
    );
  });
  it("returns unknown at timeout on unrecognized events", async () => {
    vi.useFakeTimers();
    const { log } = setup("Unknown");
    const pending = runDeclaredJob("/key", "p", "r", name, 1, log);
    await vi.advanceTimersByTimeAsync(1001);
    expect(await pending).toBe(2);
  });
  it("ignores application output and another execution", () => {
    expect(
      getJobCompletion(
        [{ textPayload: "success" }, event("Unknown")],
        execution,
      ),
    ).toBeUndefined();
    expect(getJobCompletion([event("True")], "other")).toBeUndefined();
  });
});
