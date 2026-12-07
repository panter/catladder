import { execFileSync } from "child_process";
import { mkdir, mkdtemp, rm, writeFile } from "fs/promises";
import { tmpdir } from "os";
import { join } from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { changesetsReleaseJob } from "../changesetsReleaseJob";
import type * as ReleaseGit from "../releaseGit";
import { git } from "../releaseGit";

/**
 * linux caps a single argv string at MAX_ARG_STRLEN (32 pages = 128 KiB)
 * — spawning a process with a longer argument fails with E2BIG. macOS
 * has no per-argument cap, so the limit is asserted here instead of
 * relying on the platform to fail.
 */
const MAX_ARG_STRLEN = 128 * 1024;

// real git in a throwaway repo, except for the network: fetch (release
// history) and push are recorded only
vi.mock("../releaseGit", async (importOriginal) => {
  const actual = await importOriginal<typeof ReleaseGit>();
  return {
    ...actual,
    ensureReleaseHistory: vi.fn(async () => undefined),
    git: vi.fn(async (...args: string[]) =>
      args[0] === "push" || args[0] === "fetch" ? "" : actual.git(...args),
    ),
  };
});

const run = (...args: string[]) =>
  execFileSync("git", args, { encoding: "utf-8" }).trim();

let cwd: string;
let workDir: string;

beforeEach(async () => {
  cwd = process.cwd();
  workDir = await mkdtemp(join(tmpdir(), "changesets-release-"));
  process.chdir(workDir);
  run("init", "--quiet", "--initial-branch=main");
  run("config", "user.name", "test");
  run("config", "user.email", "test@example.com");
  run("config", "commit.gpgsign", "false");
  run("config", "tag.gpgsign", "false");
  await writeFile("CHANGELOG.md", "# Changelog\n");
  run("add", "CHANGELOG.md");
  run("commit", "--quiet", "-m", "initial");
  run("tag", "v6.2.3");

  vi.mocked(git).mockClear();
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  // gitlab, without api context: the release entry is skipped
  vi.stubEnv("GITHUB_ACTIONS", undefined as any);
  vi.stubEnv("GITHUB_STEP_SUMMARY", undefined as any);
  vi.stubEnv("CATLADDER_FORCE_RELEASE", undefined as any);
  vi.stubEnv("GL_TOKEN", "glpat-token");
  vi.stubEnv("CI_SERVER_HOST", "git.example.com");
  vi.stubEnv("CI_PROJECT_PATH", "group/project");
  vi.stubEnv("CI_COMMIT_BRANCH", "main");
  vi.stubEnv("CI_API_V4_URL", undefined as any);
  vi.stubEnv("CI_PROJECT_ID", undefined as any);
});

afterEach(async () => {
  process.chdir(cwd);
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  await rm(workDir, { recursive: true, force: true });
});

describe("changesetsReleaseJob", () => {
  it("releases a changelog larger than a single argv string may be (E2BIG on linux)", async () => {
    // ~445 changesets of ~400 chars, like food-2050's v7.0.0
    await mkdir(".changeset");
    const summary = (i: number) =>
      `Change number ${i}: ${"lorem ipsum dolor sit amet ".repeat(15).trim()}`;
    await Promise.all(
      Array.from({ length: 445 }, (_, i) =>
        writeFile(
          join(".changeset", `change-${i}.md`),
          `---\n"food-2050": ${i === 0 ? "major" : "patch"}\n---\n\n${summary(i)}\n`,
        ),
      ),
    );

    await changesetsReleaseJob();

    const calls = vi.mocked(git).mock.calls;
    for (const args of calls) {
      for (const arg of args) {
        expect(arg.length).toBeLessThan(MAX_ARG_STRLEN);
      }
    }
    expect(calls.find((args) => args[0] === "commit")).toEqual([
      "commit",
      "-F",
      expect.any(String),
    ]);

    // the full changelog landed in the commit, markdown headings included
    const message = run("log", "-1", "--format=%B");
    expect(message.length).toBeGreaterThan(MAX_ARG_STRLEN);
    expect(message).toMatch(/^chore\(release\): 7\.0\.0\n\n### Major Changes/);
    expect(message).toContain("### Patch Changes");
    expect(message).toContain(summary(444));
    expect(run("describe", "--tags")).toBe("v7.0.0");
    expect(run("status", "--porcelain")).toBe("");
    expect(calls).toContainEqual([
      "push",
      "--atomic",
      "https://oauth2:glpat-token@git.example.com/group/project.git",
      "HEAD:refs/heads/main",
      "v7.0.0",
    ]);
  });
});
