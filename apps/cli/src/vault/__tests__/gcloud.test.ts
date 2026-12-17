import { EventEmitter } from "events";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { spawn } = vi.hoisted(() => ({ spawn: vi.fn() }));
vi.mock("child_process", () => ({ spawn }));

import {
  GcloudApiDisabledError,
  GcloudAuthError,
  GcloudError,
  GcloudLocationPolicyError,
  GcloudPermissionError,
  runGcloud,
} from "../gcloud";

type FakeChild = EventEmitter & {
  stdout: EventEmitter;
  stderr: EventEmitter;
  stdin: EventEmitter & { end: ReturnType<typeof vi.fn> };
};

const fakeChild = (opts: {
  code: number;
  stdout?: string;
  stderr?: string;
}) => {
  const child = new EventEmitter() as FakeChild;
  child.stdout = new EventEmitter();
  child.stderr = new EventEmitter();
  child.stdin = Object.assign(new EventEmitter(), {
    end: vi.fn(() => {
      setImmediate(() => {
        if (opts.stdout) child.stdout.emit("data", Buffer.from(opts.stdout));
        if (opts.stderr) child.stderr.emit("data", Buffer.from(opts.stderr));
        child.emit("close", opts.code);
      });
    }),
  });
  spawn.mockReturnValue(child);
  return child;
};

beforeEach(() => {
  spawn.mockReset();
});

describe("runGcloud", () => {
  it("does not use a shell, is non-interactive and sends input via stdin", async () => {
    const child = fakeChild({ code: 0, stdout: "ok" });
    const result = await runGcloud(
      ["secrets", "versions", "add", "id", "--data-file=-"],
      "s3cret",
    );

    expect(result).toBe("ok");
    const [cmd, args, options] = spawn.mock.calls[0];
    expect(cmd).toBe("gcloud");
    expect(options.shell).toBeUndefined();
    expect(args).toContain("--quiet");
    expect(options.env.CLOUDSDK_CORE_DISABLE_PROMPTS).toBe("1");
    expect(args.join(" ")).not.toContain("s3cret");
    expect(child.stdin.end).toHaveBeenCalledWith("s3cret");
  });

  it("never leaks the secret value in a failure message", async () => {
    fakeChild({ code: 1, stderr: "ERROR: something broke" });
    const err = await runGcloud(["secrets", "create", "id"], "s3cret").catch(
      (e) => e,
    );
    expect(err).toBeInstanceOf(Error);
    expect(err.message).toContain("something broke");
    expect(err.message).not.toContain("s3cret");
  });

  it("maps PERMISSION_DENIED to GcloudPermissionError and keeps gcloud's reason", async () => {
    fakeChild({
      code: 1,
      stderr:
        "ERROR: (gcloud.secrets.list) PERMISSION_DENIED: Permission 'secretmanager.secrets.list' denied",
    });
    const err = await runGcloud(["secrets", "list"]).catch((e) => e);
    expect(err).toBeInstanceOf(GcloudPermissionError);
    expect(err.code).toBe("PERMISSION_DENIED");
    expect(err.message).toContain("secretmanager.secrets.list");
    expect(err.message).not.toContain("auth login");
  });

  it("reports a disabled API instead of an auth problem", async () => {
    fakeChild({
      code: 1,
      stderr:
        "ERROR: (gcloud.secrets.list) PERMISSION_DENIED: Secret Manager API has not been used in project 123 before or it is disabled. reason: SERVICE_DISABLED",
    });
    const err = await runGcloud(["secrets", "list"]).catch((e) => e);
    expect(err).toBeInstanceOf(GcloudApiDisabledError);
    expect(err.message).toContain("catladder project setup");
    expect(err.message).toContain("SERVICE_DISABLED");
    expect(err.message).not.toContain("auth login");
  });

  it("reports an org location policy with the locations hint", async () => {
    fakeChild({
      code: 1,
      stderr:
        "ERROR: (gcloud.secrets.create) FAILED_PRECONDITION: Constraint constraints/gcp.resourceLocations violated for [orgpolicy:projects/1] attempting to create a secret in [global]",
    });
    const err = await runGcloud(["secrets", "create", "id"]).catch((e) => e);
    expect(err).toBeInstanceOf(GcloudLocationPolicyError);
    expect(err.code).toBe("FAILED_PRECONDITION");
    expect(err.message).toContain("secrets.vault.locations");
    expect(err.message).toContain("constraints/gcp.resourceLocations");
  });

  it("parses the status code of other failures", async () => {
    fakeChild({
      code: 1,
      stderr:
        "ERROR: (gcloud.secrets.describe) NOT_FOUND: Secret [x] not found.",
    });
    const err = await runGcloud(["secrets", "describe", "x"]).catch((e) => e);
    expect(err).toBeInstanceOf(GcloudError);
    expect(err).not.toBeInstanceOf(GcloudAuthError);
    expect(err.code).toBe("NOT_FOUND");
  });

  it("explains a missing gcloud binary", async () => {
    const child = fakeChild({ code: 0 });
    child.stdin.end.mockImplementation(() =>
      setImmediate(() =>
        child.emit(
          "error",
          Object.assign(new Error("spawn gcloud ENOENT"), { code: "ENOENT" }),
        ),
      ),
    );
    await expect(runGcloud(["secrets", "list"])).rejects.toThrow(
      /not installed or not on PATH/,
    );
  });

  it("decodes multi-byte characters split across chunks", async () => {
    const child = fakeChild({ code: 0 });
    const bytes = Buffer.from("grüezi", "utf-8");
    child.stdin.end.mockImplementation(() =>
      setImmediate(() => {
        child.stdout.emit("data", bytes.subarray(0, 3));
        child.stdout.emit("data", bytes.subarray(3));
        child.emit("close", 0);
      }),
    );
    expect(await runGcloud(["secrets", "versions", "access"])).toBe("grüezi");
  });

  it("maps a missing login to GcloudAuthError", async () => {
    fakeChild({ code: 1, stderr: "Please run: gcloud auth login" });
    await expect(runGcloud(["secrets", "list"])).rejects.toBeInstanceOf(
      GcloudAuthError,
    );
  });

  it("maps an expired reauthentication to GcloudAuthError", async () => {
    fakeChild({
      code: 1,
      stderr:
        "ERROR: (gcloud.secrets.list) There was a problem refreshing your current auth tokens: Reauthentication failed. cannot prompt during non-interactive execution.",
    });
    const err = await runGcloud(["secrets", "list"]).catch((e) => e);
    expect(err).toBeInstanceOf(GcloudAuthError);
    expect(err.message).toContain("gcloud auth login");
    expect(err.message).toContain("Reauthentication failed");
  });
});
