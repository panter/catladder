import { execFileSync } from "child_process";
import { mkdtempSync, rmSync, symlinkSync } from "fs";
import { join } from "path";
import { tmpdir } from "os";
import { describe, expect, it } from "vitest";
import type { Config } from "../../types";
import { createComponentContext } from "../../context/createComponentContext";
import { getRunJobRefusal, validateLocalAccessRunJobs } from "../runJobs";
import {
  getJobCreateScripts,
  getDeleteJobsScripts,
} from "../../deploy/cloudRun/createJobs/cloudRunJobs";
import { getLocalAccessGcpRoles } from "..";
import { createAllJobs } from "../../pipeline/createAllJobs";

export const runJobConfig = (): Config =>
  ({
    appName: "app",
    customerName: "acme",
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
          region: "europe-west6",
          jobs: {
            seed: { image: "x", command: "true" },
            other: { image: "x", command: "true" },
          },
        },
      },
    },
  }) as Config;
const context = (config: Config, env = "dev") =>
  createComponentContext({ config, env, componentName: "web" });

describe("runJobs validation and refusal", () => {
  it("rejects prod runJobs during pipeline generation even for a dev trigger", async () => {
    const config = runJobConfig();
    for (const environment of Object.values(config.environments!)) {
      if (environment && environment.localAccess?.gcp)
        delete environment.localAccess.gcp.runJobs;
    }
    config.environments!.prod = {
      localAccess: { gcp: { presets: ["logs"], runJobs: { web: ["seed"] } } },
    };
    await expect(
      createAllJobs({ config, trigger: "mainBranch", pipelineType: "gitlab" }),
    ).rejects.toThrow(/dev\/review/);
  });
  it.each(["stage", "prod", "local", "custom"])(
    "rejects %s declarations",
    (env) => {
      const config = runJobConfig();
      config.environments = {
        [env]: {
          type: env === "custom" ? "prod" : (env as any),
          localAccess: {
            gcp: { presets: ["logs"], runJobs: { web: ["seed"] } },
          },
        },
      };
      expect(() => validateLocalAccessRunJobs(config)).toThrow(/dev\/review/);
    },
  );
  it("rejects the project default, missing logs, unknown jobs and components", () => {
    const config = runJobConfig();
    config.localAccess = { gcp: { runJobs: {} } };
    expect(() => validateLocalAccessRunJobs(config)).toThrow(/project default/);
    delete config.localAccess;
    const gcp = (config.environments!.dev as any).localAccess.gcp;
    gcp.presets = [];
    expect(() => validateLocalAccessRunJobs(config)).toThrow(/logging.viewer/);
    gcp.presets = ["logs"];
    gcp.runJobs.web = ["missing"];
    expect(() => validateLocalAccessRunJobs(config)).toThrow(
      /unknown or disabled job/,
    );
    gcp.runJobs = { unknown: ["seed"] };
    expect(() => validateLocalAccessRunJobs(config)).toThrow(
      /unknown component/,
    );
  });
  it("checks per-component type overrides and skips disabled components", () => {
    const config = runJobConfig();
    config.components.web.env = { dev: { type: "prod" } };
    expect(() => validateLocalAccessRunJobs(config)).toThrow(/dev\/review/);
    config.components.web.env.dev = false;
    expect(() => validateLocalAccessRunJobs(config)).not.toThrow();
  });
  it.each(["dev", "review"])("accepts generated %s references", async (env) => {
    const ctx = await context(runJobConfig(), env);
    expect(getRunJobRefusal(ctx, "seed")).toBeUndefined();
  });
  it.each(["github", "gitlab"] as const)(
    "accepts generated review references for %s",
    async (pipelineType) => {
      const ctx = await createComponentContext({
        config: runJobConfig(),
        env: "review",
        componentName: "web",
        pipelineType,
      });
      expect(getRunJobRefusal(ctx, "seed")).toBeUndefined();
    },
  );
  it.each([
    "$TOKEN",
    "${TOKEN}",
    "$(cat secret)",
    "`cat secret`",
    "$CI_JOB_TOKEN",
  ])("refuses public shell expansion %s", async (value) => {
    const config = runJobConfig();
    config.components.web.vars = { public: { X: value } };
    expect(getRunJobRefusal(await context(config), "seed")).toMatch(
      /shell reference/,
    );
  });
  it("refuses secrets, Cloud SQL, job args/command and cross-component secrets", async () => {
    const config = runJobConfig();
    config.components.web.vars = { secret: ["TOKEN"] };
    expect(getRunJobRefusal(await context(config), "seed")).toMatch(
      /secret env/,
    );
    config.components.web.vars = {};
    (config.components.web.deploy as any).cloudSql = {
      instanceConnectionName: "p:r:i",
    };
    expect(getRunJobRefusal(await context(config), "seed")).toMatch(
      /DB_PASSWORD/,
    );
    delete (config.components.web.deploy as any).cloudSql;
    (config.components.web.deploy as any).jobs.seed.args = ["$JOBVAR"];
    expect(getRunJobRefusal(await context(config), "seed")).toMatch(
      /shell reference/,
    );
    (config.components.web.deploy as any).jobs.seed.args = [];
    (config.components.web.deploy as any).jobs.seed.command = [
      "sh",
      "$(cat secret)",
    ];
    expect(getRunJobRefusal(await context(config), "seed")).toMatch(
      /shell reference/,
    );
    (config.components.web.deploy as any).jobs.seed.command = "true";
    config.components.other = {
      ...config.components.web,
      vars: { secret: ["TOKEN"] },
    };
    config.components.web.vars = { public: { X: "${other:TOKEN}" } };
    expect(getRunJobRefusal(await context(config), "seed")).toMatch(
      /shell reference/,
    );
  });
  it("grants only the job resource after update, revokes before undeclared update, preserves deletion", async () => {
    const ctx = await context(runJobConfig());
    const scripts = getJobCreateScripts(ctx);
    expect(scripts[0]).toContain("catladder-run-job=secret-free");
    expect(scripts[0].indexOf("add-iam-policy-binding")).toBeGreaterThan(
      scripts[0].indexOf("jobs update"),
    );
    expect(scripts[0]).toContain("--role='roles/run.invoker'");
    expect(scripts[0]).not.toContain("--condition");
    expect(scripts[0]).not.toMatch(
      /gcloud projects .*iam-policy-binding|roles\/cloudsql|roles\/iam/,
    );
    expect(scripts[0].indexOf("remove-iam-policy-binding")).toBeLessThan(
      scripts[0].indexOf("jobs update"),
    );
    expect(scripts[1]).not.toContain("catladder-run-job=secret-free");
    expect(scripts[1]).toMatch(
      /jobs update .*--remove-labels=catladder-run-job/,
    );
    expect(scripts[1]).not.toMatch(/jobs create .*--remove-labels/);
    expect(scripts[0]).not.toContain("--remove-labels");
    expect(getDeleteJobsScripts(ctx).join("\n")).toContain("jobs delete");
    expect(getLocalAccessGcpRoles(ctx.fullConfig, "dev")).toEqual([
      "roles/logging.viewer",
    ]);
  });
  it("adds only revocation to logs-only deployments and changes nothing without localAccess", async () => {
    const config = runJobConfig();
    delete (config.environments!.dev as any).localAccess.gcp.runJobs;
    const script = getJobCreateScripts(await context(config)).join("\n");
    expect(script).toContain("remove-iam-policy-binding");
    expect(script).not.toContain("add-iam-policy-binding");
    delete config.environments;
    const plain = getJobCreateScripts(await context(config)).join("\n");
    expect(plain).not.toMatch(/local-access|iam-policy|catladder-run-job/);
  });
  it("clears the label when a previously declared job gains secrets", async () => {
    const config = runJobConfig();
    expect(getJobCreateScripts(await context(config))[0]).toContain(
      "catladder-run-job=secret-free",
    );
    delete (config.environments!.dev as any).localAccess.gcp.runJobs;
    config.components.web.vars = { secret: ["TOKEN"] };
    const script = getJobCreateScripts(await context(config))[0];
    expect(script).toMatch(/jobs update .*--remove-labels=catladder-run-job/);
    expect(script).not.toContain("add-iam-policy-binding");
  });
  it("uses lowercase discovery for orphan revocation after all jobs for a mixed-case customer are removed", async () => {
    const config = runJobConfig();
    config.customerName = "Acme";
    (config.components.web.deploy as any).jobs = {};
    delete (config.environments!.dev as any).localAccess.gcp.runJobs;
    const ctx = await createComponentContext({
      config,
      env: "dev",
      componentName: "web",
    });
    const script = getJobCreateScripts(ctx).join("\n");
    expect(script).toContain("metadata.name ~ dev.*web");
    expect(script).toContain('"acme-app-dev-web-"*');
  });
});

it.each([
  "roles/run.jobsExecutor",
  "roles/run.jobsExecutorWithOverrides",
  "roles/run.invoker",
])("never grants %s via allowAnyRole", (role) => {
  const config = runJobConfig();
  config.localAccess = { gcp: { roles: [role], allowAnyRole: true } };
  delete config.environments;
  expect(() => getLocalAccessGcpRoles(config, "dev")).toThrow();
});

it("restores the deployment target after revoking orphaned jobs, even after the last job is removed", async () => {
  const ctx = await context(runJobConfig());
  const script = getJobCreateScripts(ctx)[0];
  expect(
    script.indexOf('current_job_name="acme-app-dev-web-seed"'),
  ).toBeGreaterThan(script.indexOf("done"));
  (ctx.deploy!.config as any).jobs = {};
  delete (ctx.fullConfig.environments!.dev as any).localAccess.gcp.runJobs;
  const removed = getJobCreateScripts(ctx).join("\n");
  expect(removed).toContain("remove-iam-policy-binding");
  expect(removed).not.toMatch(/jobs (create|update)/);
});

it("executes generated deploy commands against the intended jobs and fails closed on policy read errors", async () => {
  const ctx = await context(runJobConfig());
  const commands = getJobCreateScripts(ctx).join("\n");
  const fake = `gcloud() {
    case "$3" in
      list) printf '%s\\n' acme-app-dev-web-seed acme-app-dev-web-other acme-app-dev-web-orphan ;;
      get-iam-policy) [ "$FAIL_POLICY" = yes ] && return 1; echo 'roles/run.invoker' ;;
      remove-iam-policy-binding) echo "revoked:$4" >&2 ;;
      update) echo "updated:$4" ;;
    esac
    return 0
  }
  `;
  const dir = mkdtempSync(join(tmpdir(), "run-job-script-test-"));
  try {
    // Only grep is available: jq must not be a hidden deploy dependency.
    symlinkSync("/usr/bin/grep", join(dir, "grep"));
    const output = execFileSync("/bin/bash", ["-c", fake + commands], {
      cwd: dir,
      encoding: "utf8",
      env: { ...process.env, PATH: dir },
    });
    expect(output.trim().split("\n")).toEqual([
      "updated:acme-app-dev-web-seed",
      "updated:acme-app-dev-web-other",
    ]);
    expect(() =>
      execFileSync("/bin/bash", ["-c", fake + commands], {
        cwd: dir,
        env: { ...process.env, PATH: dir, FAIL_POLICY: "yes" },
        stdio: "pipe",
      }),
    ).toThrow();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
