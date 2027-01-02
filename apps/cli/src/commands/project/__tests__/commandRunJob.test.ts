import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Config } from "@catladder/pipeline";
import { createComponentContext } from "@catladder/pipeline";
import { runCommand } from "../../../core/runner";
import { commandRunJob } from "../commandRunJob";
import { getLocalAccessKeyFilePath } from "../../../localAccess/keyFiles";
import { runDeclaredJob } from "../../../gcloud/runJob";
import {
  getProjectConfig,
  getPipelineContextByChoice,
} from "../../../config/getProjectConfig";
vi.mock("../../../config/getProjectConfig", async (orig) => ({
  ...(await orig<object>()),
  getProjectConfig: vi.fn(),
  getPipelineContextByChoice: vi.fn(),
}));
vi.mock("../../../localAccess/keyFiles", () => ({
  getLocalAccessKeyFilePath: vi.fn(),
}));
vi.mock("../../../gcloud/runJob", () => ({ runDeclaredJob: vi.fn() }));
let config: Config;
beforeEach(() => {
  config = {
    customerName: "acme",
    appName: "app",
    store: { gcloudProjects: { p: { projectNumber: "123" } } },
    environments: {
      dev: {
        localAccess: { gcp: { presets: ["logs"], runJobs: { web: ["seed"] } } },
      },
      review: {
        localAccess: { gcp: { presets: ["logs"], runJobs: { web: ["seed"] } } },
      },
    },
    components: {
      web: {
        dir: ".",
        build: { type: "custom", buildCommand: "true" },
        deploy: {
          type: "google-cloudrun",
          projectId: "p",
          region: "r",
          jobs: {
            seed: { image: "x", command: "true" },
            other: { image: "x", command: "true" },
          },
        },
      },
    },
  } as Config;
  vi.mocked(getProjectConfig).mockImplementation(async () => config);
  vi.mocked(getPipelineContextByChoice).mockImplementation(
    (env, componentName) =>
      createComponentContext({
        config,
        env,
        componentName,
        pipelineType: "github",
      }),
  );
  vi.mocked(getLocalAccessKeyFilePath).mockResolvedValue("/key");
  vi.mocked(runDeclaredJob).mockResolvedValue(0);
});
afterEach(() => {
  process.exitCode = 0;
  vi.clearAllMocks();
});
const run = (inputs = {}) =>
  runCommand(commandRunJob, {
    inputs: { envComponent: "dev:web", job: "seed", ...inputs },
  });
describe("run-job command", () => {
  it.each([
    ["dev:web", undefined, "acme-app-dev-web-seed"],
    ["review:web", "pr112", "acme-app-review-pr112-web-seed"],
  ])("resolves %s job", async (envComponent, reviewSlug, expected) => {
    await run({ envComponent, reviewSlug });
    expect(runDeclaredJob).toHaveBeenCalledWith(
      "/key",
      "p",
      "r",
      expected,
      300,
      expect.any(Function),
    );
  });
  it("requires the key and points to setup/catenv", async () => {
    vi.mocked(getLocalAccessKeyFilePath).mockResolvedValue(undefined);
    await expect(run()).rejects.toThrow(/project setup.*catenv/);
  });
  it("refuses undeclared and secret-bearing jobs before authentication", async () => {
    await expect(run({ job: "other" })).rejects.toThrow(/not declared/);
    config.components.web.vars = { secret: ["TOKEN"] };
    await expect(run()).rejects.toThrow(/refused.*secret env/);
    expect(runDeclaredJob).not.toHaveBeenCalled();
  });
  it("requires the review slug and bounds the timeout", async () => {
    await expect(run({ envComponent: "review:web" })).rejects.toThrow(
      /review-slug/,
    );
    await expect(run({ timeout: -1 })).rejects.toThrow(/timeout/);
  });
  it.each([1, 2] as const)("propagates exit code %s", async (code) => {
    vi.mocked(runDeclaredJob).mockResolvedValue(code);
    await run();
    expect(process.exitCode).toBe(code);
  });
  it("offers no overrides", () => {
    expect(Object.keys(commandRunJob.inputs!)).toEqual([
      "envComponent",
      "job",
      "reviewSlug",
      "timeout",
    ]);
  });
});
