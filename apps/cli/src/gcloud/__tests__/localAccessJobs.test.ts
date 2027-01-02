import { getCloudRunDeployRoles } from "../../apps/cli/commands/project/setup/setupCloudRun";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ComponentContext } from "@catladder/pipeline";
import { createComponentContext } from "@catladder/pipeline";
import { readFile } from "fs/promises";
const state = vi.hoisted(() => ({
  calls: [] as string[][],
  rows: [] as any[],
  policies: {} as Record<string, any>,
  writes: [] as any[],
}));
vi.mock("child_process", async (orig) => {
  const { promisify } = await import("util");
  const execFile = Object.assign(() => {}, {
    [promisify.custom]: async (_file: string, args: string[]) => {
      state.calls.push(args);
      let result = "";
      if (args[2] === "list") result = JSON.stringify(state.rows);
      if (args[2] === "get-iam-policy")
        result = JSON.stringify(state.policies[args[3]] ?? {});
      if (args[2] === "set-iam-policy")
        state.writes.push(JSON.parse(await readFile(args[4], "utf8")));
      return { stdout: result };
    },
  });
  return { ...(await orig<object>()), execFile };
});
import {
  inspectLocalAccessJobs,
  syncLocalAccessJobs,
} from "../localAccessJobs";
import { getLocalAccessServiceAccountNames } from "../localAccess";
let context: ComponentContext;
let member: string;
const name = "acme-app-dev-web-seed";
beforeEach(async () => {
  state.calls = [];
  state.rows = [
    {
      metadata: {
        name,
        labels: { "component-name": "web", "catladder-run-job": "secret-free" },
      },
    },
  ];
  state.policies = {};
  state.writes = [];
  context = await createComponentContext({
    env: "dev",
    componentName: "web",
    config: {
      appName: "app",
      customerName: "acme",
      store: { gcloudProjects: { p: { projectNumber: "123" } } },
      environments: {
        dev: {
          localAccess: {
            gcp: { presets: ["logs"], runJobs: { web: ["seed"] } },
          },
        },
      },
      components: {
        web: {
          dir: ".",
          build: { type: "custom", buildCommand: "true" },
          deploy: {
            type: "google-cloudrun",
            region: "r",
            projectId: "p",
            jobs: { seed: { command: "true" } },
          },
        },
      },
    },
  });
  member = `serviceAccount:${getLocalAccessServiceAccountNames(context, "p").fullIdentifier}`;
});
describe("local access job reconciliation", () => {
  it("adds only the exact unconditional job-level role", async () => {
    await syncLocalAccessJobs(context, "p", true, vi.fn());
    expect(state.calls.at(-1)).toEqual([
      "run",
      "jobs",
      "add-iam-policy-binding",
      name,
      "--project=p",
      "--region=r",
      `--member=${member}`,
      "--role=roles/run.invoker",
    ]);
  });
  it("never grants to an unlabelled job", async () => {
    delete state.rows[0].metadata.labels["catladder-run-job"];
    const log = vi.fn();
    await syncLocalAccessJobs(context, "p", true, log);
    expect(state.calls.some((a) => a.includes("add-iam-policy-binding"))).toBe(
      false,
    );
    expect(log).toHaveBeenCalledWith(
      expect.stringContaining("deploy before granting"),
    );
  });
  it("removes bindings on declaration removal or before account deletion, preserving others and etag", async () => {
    state.policies[name] = {
      etag: "v1",
      bindings: [
        { role: "roles/run.invoker", members: [member, "user:other"] },
        { role: "roles/run.admin", members: [member] },
      ],
    };
    await syncLocalAccessJobs(context, "p", false, vi.fn());
    expect(state.writes).toEqual([
      {
        etag: "v1",
        bindings: [{ role: "roles/run.invoker", members: ["user:other"] }],
      },
    ]);
    expect(state.calls.some((a) => a.includes("add-iam-policy-binding"))).toBe(
      false,
    );
  });
  it("revokes before failing a refused declaration", async () => {
    context.environment.secretEnvVarKeys.push({ key: "TOKEN" });
    state.policies[name] = {
      bindings: [{ role: "roles/run.invoker", members: [member] }],
    };
    await expect(
      syncLocalAccessJobs(context, "p", true, vi.fn()),
    ).rejects.toThrow(/refused/);
    expect(state.writes[0].bindings).toEqual([]);
    expect(state.calls.at(-1)).toEqual([
      "run",
      "jobs",
      "update",
      name,
      "--project=p",
      "--region=r",
      "--remove-labels=catladder-run-job",
    ]);
  });
  it("revokes and removes the safety label after a mixed-case project's declaration is removed", async () => {
    context.fullConfig.customerName = "Acme";
    context.fullConfig.appName = "App";
    member = `serviceAccount:${getLocalAccessServiceAccountNames(context, "p").fullIdentifier}`;
    delete (context.fullConfig.environments!.dev as any).localAccess.gcp
      .runJobs;
    state.policies[name] = {
      bindings: [{ role: "roles/run.invoker", members: [member] }],
    };
    await syncLocalAccessJobs(context, "p", true, vi.fn());
    expect(state.writes[0].bindings).toEqual([]);
    expect(state.calls.at(-1)).toContain("--remove-labels=catladder-run-job");
    expect(
      state.calls.some((args) => args.includes("add-iam-policy-binding")),
    ).toBe(false);
  });
  it("keeps sibling jobs out of setup reconciliation and doctor inspection", async () => {
    context.name = "api";
    context.fullConfig.components.api = context.fullConfig.components.web;
    (context.fullConfig.environments!.dev as any).localAccess.gcp.runJobs = {
      api: ["seed"],
    };
    const own = "acme-app-dev-api-seed";
    const sibling = "acme-app-dev-api-worker-migrate";
    state.rows = [
      {
        metadata: {
          name: own,
          labels: {
            "component-name": "api",
            "catladder-run-job": "secret-free",
          },
        },
      },
      {
        metadata: {
          name: sibling,
          labels: {
            "component-name": "api-worker",
            "catladder-run-job": "secret-free",
          },
        },
      },
    ];
    // Doctor uses this same inspection; it must not report the sibling as undeclared.
    expect(
      (await inspectLocalAccessJobs(context, "p")).map((j) => j.name),
    ).toEqual([own]);
    await syncLocalAccessJobs(context, "p", true, vi.fn());
    expect(state.calls.some((args) => args.includes(sibling))).toBe(false);
    expect(
      state.calls.some(
        (args) => args[2] === "add-iam-policy-binding" && args[3] === own,
      ),
    ).toBe(true);
  });
  it("keeps hyphenated own job names and matches the deployed component label override", async () => {
    context.fullConfig.meta = { labels: { "component-name": "custom-owner" } };
    const own = "acme-app-dev-web-admin-seed";
    state.rows = [
      { metadata: { name: own, labels: { "component-name": "custom-owner" } } },
    ];
    expect(
      (await inspectLocalAccessJobs(context, "p")).map((j) => j.jobName),
    ).toEqual(["admin-seed"]);
    state.rows[0].metadata.labels["component-name"] = "web";
    expect(await inspectLocalAccessJobs(context, "p")).toEqual([]);
  });
  it("uses the same sanitized component label as deploy", async () => {
    context.name = "Web";
    state.rows = [{ metadata: { name, labels: { "component-name": "web" } } }];
    expect(
      (await inspectLocalAccessJobs(context, "p")).map((j) => j.name),
    ).toEqual([name]);
  });
  it("recognizes review instances and ignores other components", async () => {
    context.env = "review";
    context.environment.envType = "review";
    context.environment.instance = { type: "review", reviewSlug: "unused" };
    state.rows = [
      "acme-app-review-pr112-web-seed",
      "acme-app-review-mr2-web-old",
      "acme-app-review-pr112-other-seed",
    ].map((name) => ({
      metadata: {
        name,
        labels: {
          "component-name": name.includes("-other-") ? "other" : "web",
        },
      },
    }));
    expect(
      (await inspectLocalAccessJobs(context, "p")).map((j) => j.name),
    ).toEqual([
      "acme-app-review-pr112-web-seed",
      "acme-app-review-mr2-web-old",
    ]);
  });
});

it("retains an existing desired binding and removes conditional drift", async () => {
  state.policies[name] = {
    bindings: [
      { role: "roles/run.invoker", members: [member] },
      {
        role: "roles/run.invoker",
        condition: { title: "old", expression: "true" },
        members: [member],
      },
    ],
  };
  await syncLocalAccessJobs(context, "p", true, vi.fn());
  expect(state.writes[0].bindings).toEqual([
    { role: "roles/run.invoker", members: [member] },
  ]);
  expect(state.calls.some((a) => a.includes("add-iam-policy-binding"))).toBe(
    false,
  );
});
it("revokes before rejecting invalid declarations", async () => {
  (context.fullConfig.environments!.dev as any).localAccess.gcp.runJobs.web = [
    "missing",
  ];
  state.policies[name] = {
    bindings: [{ role: "roles/run.invoker", members: [member] }],
  };
  await expect(
    syncLocalAccessJobs(context, "p", true, vi.fn()),
  ).rejects.toThrow(/unknown or disabled/);
  expect(state.writes[0].bindings).toEqual([]);
});

it("preserves deploy-account permission to set job IAM policies", () => {
  expect(getCloudRunDeployRoles({})).toContain("roles/run.admin");
});
