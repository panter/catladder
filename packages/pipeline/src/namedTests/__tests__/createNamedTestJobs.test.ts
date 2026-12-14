import { describe, expect, it } from "vitest";
import type { Config } from "../../types/config";
import { getGitlabCompletePipeline } from "../..";
import { GithubBackend } from "../../backends/github/GithubBackend";

const DEPLOY = {
  type: "google-cloudrun",
  projectId: "asdf",
  region: "asia-east1",
} as const;

const BASE = {
  appName: "test-app",
  customerName: "pan",
  store: { gcloudProjects: { asdf: { projectNumber: "123" } } },
};

const jobNames = async (config: Config) =>
  Object.keys(await getGitlabCompletePipeline(config));

describe("postBuildTests", () => {
  it("creates a job per env, but not in tagged-release envs", async () => {
    const names = await jobNames({
      ...BASE,
      components: {
        web: {
          dir: "web",
          build: {
            type: "node",
            postBuildTests: { e2e: { command: "yarn e2e" } },
          },
          deploy: DEPLOY,
        },
      },
    });
    const e2eJobs = names.filter((n) => n.includes("🔬 e2e"));
    expect(e2eJobs.map((n) => n.trim())).toEqual([
      "web 🔬 e2e | dev",
      "web 🔬 e2e | review",
    ]);
  });

  it("uses the jobImage of a custom build by default", async () => {
    const pipeline = await getGitlabCompletePipeline({
      ...BASE,
      components: {
        app: {
          dir: "app",
          build: {
            type: "custom",
            jobImage: "my-toolchain:1",
            buildCommand: "make",
            docker: { type: "custom" },
            postBuildTests: { integration: { command: "make it" } },
          },
          deploy: DEPLOY,
        },
      },
    });
    const job = pipeline["app 🔬 integration | review "] as {
      image: unknown;
      script: string[];
    };
    expect(job.image).toBe("my-toolchain:1");
    // no node install for non-node builds
    expect(job.script.join("\n")).not.toContain("install");
    expect(job.script).toContain("make it");
  });

  it("rejects names that clash with other jobs", async () => {
    await expect(
      jobNames({
        ...BASE,
        components: {
          web: {
            dir: "web",
            build: {
              type: "node",
              postBuildTests: { test: { command: "yarn e2e" } },
            },
            deploy: DEPLOY,
          },
        },
      }),
    ).rejects.toThrow(/post-build test '🔬 test' clashes/);
  });

  it("rejects post-build tests whose job ids clash with each other", async () => {
    await expect(
      jobNames({
        ...BASE,
        components: {
          web: {
            dir: "web",
            build: {
              type: "node",
              postBuildTests: {
                e2e: { command: "yarn e2e" },
                E2E: { command: "yarn e2e" },
              },
            },
            deploy: DEPLOY,
          },
        },
      }),
    ).rejects.toThrow(/post-build test '🔬 E2E' clashes/);
  });

  it("runs after the build when the build has no artifacts (rails)", async () => {
    const pipeline = await getGitlabCompletePipeline({
      ...BASE,
      components: {
        app: {
          dir: "app",
          build: {
            type: "rails",
            postBuildTests: { system: { command: "bin/rails test:system" } },
          },
          deploy: DEPLOY,
        },
      },
    });
    const job = pipeline["app 🔬 system | review "] as {
      needs: Array<{ job: string; artifacts: boolean }>;
    };
    expect(job.needs).toContainEqual({
      job: "app 🔨 docker | review ",
      artifacts: false,
    });
  });

  describe("environments", () => {
    const e2eJobs = async (config: Config) =>
      (await jobNames(config))
        .filter((n) => n.includes("🔬 e2e"))
        .map((n) => n.trim());

    it("limits a component test to the listed envs", async () => {
      expect(
        await e2eJobs({
          ...BASE,
          components: {
            web: {
              dir: "web",
              build: {
                type: "node",
                postBuildTests: {
                  e2e: { command: "yarn e2e", environments: ["dev"] },
                },
              },
              deploy: DEPLOY,
            },
          },
        }),
      ).toEqual(["web 🔬 e2e | dev"]);
    });

    it("limits a workspace test to the listed envs", async () => {
      expect(
        await e2eJobs({
          ...BASE,
          builds: {
            ws: {
              type: "node",
              postBuildTests: {
                e2e: { command: "yarn e2e", environments: ["dev"] },
              },
            },
          },
          components: {
            web: { dir: "web", build: { from: "ws" }, deploy: DEPLOY },
          },
        }),
      ).toEqual(["🔸 ws 🔬 e2e | dev"]);
    });

    it("rejects unknown env names", async () => {
      await expect(
        e2eJobs({
          ...BASE,
          components: {
            web: {
              dir: "web",
              build: {
                type: "node",
                postBuildTests: {
                  e2e: { command: "yarn e2e", environments: ["deev"] },
                },
              },
              deploy: DEPLOY,
            },
          },
        }),
      ).rejects.toThrow(
        "postBuildTests.e2e.environments contains unknown env(s) deev",
      );
    });
  });
});

describe("tests", () => {
  const WORKSPACE_CONFIG = (coverage: Record<string, unknown>): Config => ({
    ...BASE,
    builds: {
      ws: {
        type: "node",
        tests: {
          coverage: { command: "pnpm coverage", ...coverage },
        },
      },
    },
    components: {
      web: { dir: "web", build: { from: "ws" }, deploy: DEPLOY },
    },
  });

  type GitlabJob = {
    stage: string;
    script: string[];
    needs?: Array<{ job: string }>;
    rules?: Array<{ if?: string; when?: string }>;
    allow_failure?: boolean;
  };

  it("creates a test-stage job per env on workspace builds, with install", async () => {
    const pipeline = await getGitlabCompletePipeline(WORKSPACE_CONFIG({}));
    const job = pipeline["🔸 ws 🧪 coverage | review "] as GitlabJob;
    expect(job.stage).toBe("test");
    expect(job.script.join("\n")).toContain("install");
    expect(job.script).toContain("pnpm coverage");
    expect(pipeline["🔸 ws 🧪 coverage | dev "]).toBeDefined();
  });

  it("creates jobs on standalone component builds", async () => {
    const names = await jobNames({
      ...BASE,
      components: {
        web: {
          dir: "web",
          build: { type: "node", tests: { typecheck: { command: "tsc" } } },
          deploy: DEPLOY,
        },
      },
    });
    expect(names.filter((n) => n.includes("🧪 typecheck"))).toHaveLength(2);
  });

  it("gates the deploy unless it may fail", async () => {
    const deployNeeds = async (coverage: Record<string, unknown>) => {
      const pipeline = await getGitlabCompletePipeline(
        WORKSPACE_CONFIG(coverage),
      );
      const deploy = pipeline["🔹 web 🚀 Deploy | dev "] as GitlabJob;
      return (deploy.needs ?? []).map((n) => n.job);
    };
    expect(await deployNeeds({})).toContain("🔸 ws 🧪 coverage | dev ");
    expect(await deployNeeds({ allowFailure: true })).not.toContain(
      "🔸 ws 🧪 coverage | dev ",
    );
    expect(await deployNeeds({ optInLabel: "coverage" })).not.toContain(
      "🔸 ws 🧪 coverage | dev ",
    );
  });

  it("gitlab: skips merge requests without the opt-in label", async () => {
    const pipeline = await getGitlabCompletePipeline(
      WORKSPACE_CONFIG({ optInLabel: "coverage" }),
    );
    const review = pipeline["🔸 ws 🧪 coverage | review "] as GitlabJob;
    expect(review.rules?.[0]).toEqual({
      if: "$CI_MERGE_REQUEST_ID && $CI_MERGE_REQUEST_LABELS !~ /(^|,)coverage(,|$)/",
      when: "never",
    });
    expect(review.rules!.length).toBeGreaterThan(1);
    // the main branch is not affected
    const dev = pipeline["🔸 ws 🧪 coverage | dev "] as GitlabJob;
    expect(JSON.stringify(dev.rules ?? [])).not.toContain("LABELS");
  });

  it("github: conditions the job on the label and tolerates its skip", async () => {
    const workflows = await new GithubBackend().createWorkflows({
      ...WORKSPACE_CONFIG({ optInLabel: "coverage" }),
      pipelines: { github: true },
    } as Config);
    const review = workflows["catladder-review.yml"];
    const [id, job] = Object.entries(review.jobs).find(([, j]) =>
      j.name?.includes("🧪 coverage"),
    )!;
    expect(job.if).toBe(
      "${{ contains(github.event.pull_request.labels.*.name, 'coverage') }}",
    );
    expect(review.jobs["catladder-ok"].steps?.[0].run).toContain(` ${id} `);
    const main = workflows["catladder-main.yml"];
    const mainJob = Object.values(main.jobs).find((j) =>
      j.name?.includes("🧪 coverage"),
    )!;
    expect(mainJob.if).toBeUndefined();
  });

  it("rejects the names of the built-in jobs", async () => {
    await expect(
      jobNames({
        ...BASE,
        components: {
          web: {
            dir: "web",
            build: { type: "node", tests: { lint: { command: "eslint" } } },
            deploy: DEPLOY,
          },
        },
      }),
    ).rejects.toThrow(/tests.lint is reserved for the built-in lint job/);
  });

  it.each(["lint", "test", "audit"])(
    "rejects reserved name %s even when excluded from the current env",
    async (name) => {
      await expect(
        jobNames({
          ...BASE,
          components: {
            web: {
              dir: "web",
              build: {
                type: "node",
                tests: { [name]: { command: "echo test", environments: [] } },
              },
              deploy: DEPLOY,
            },
          },
        }),
      ).rejects.toThrow(`tests.${name} is reserved`);
    },
  );

  it("allows disabled entries with reserved names", async () => {
    await expect(
      jobNames({
        ...BASE,
        components: {
          web: {
            dir: "web",
            build: {
              type: "node",
              tests: { lint: false, test: false, audit: false },
            },
            deploy: DEPLOY,
          },
        },
      }),
    ).resolves.toBeDefined();
  });

  it("rejects unknown env names", async () => {
    await expect(
      jobNames(WORKSPACE_CONFIG({ environments: ["deev"] })),
    ).rejects.toThrow("tests.coverage.environments contains unknown env(s)");
  });
});
