import { spawn } from "child_process";

/**
 * gRPC status codes gcloud prints in its errors, e.g.
 * `ERROR: (gcloud.secrets.describe) NOT_FOUND: Secret [...] not found`
 */
const STATUS_CODES = [
  "NOT_FOUND",
  "ALREADY_EXISTS",
  "FAILED_PRECONDITION",
  "PERMISSION_DENIED",
  "UNAUTHENTICATED",
  "INVALID_ARGUMENT",
  "RESOURCE_EXHAUSTED",
  "UNAVAILABLE",
] as const;

export type GcloudStatusCode = (typeof STATUS_CODES)[number];

const parseStatusCode = (stderr: string): GcloudStatusCode | undefined =>
  STATUS_CODES.find((code) => new RegExp(`\\b${code}\\b`).test(stderr));

/**
 * a failed gcloud call. The message carries a hint for the likely cause
 * plus gcloud's own error output, so the real reason is never hidden.
 */
export class GcloudError extends Error {
  constructor(
    readonly command: string,
    readonly stderr: string,
    readonly code: GcloudStatusCode | undefined,
    readonly hint?: string,
  ) {
    super(
      [`gcloud ${command} failed${hint ? `: ${hint}` : ""}`, stderr.trim()]
        .filter(Boolean)
        .join("\n"),
    );
    this.name = new.target.name;
  }
}

/** no (valid) gcloud login: missing, expired or needs reauthentication */
export class GcloudAuthError extends GcloudError {}

/** logged in, but the account lacks a permission */
export class GcloudPermissionError extends GcloudError {}

/** the API (Secret Manager) is not enabled in the project */
export class GcloudApiDisabledError extends GcloudError {}

/** an organization policy restricts where resources may be created */
export class GcloudLocationPolicyError extends GcloudError {}

const AUTH_PATTERNS = [
  /gcloud auth login/i,
  /reauthentication/i,
  /does not have credentials/i,
  /you do not currently have an active account/i,
  /UNAUTHENTICATED/,
];

const API_DISABLED_PATTERNS = [
  /SERVICE_DISABLED/,
  /has not been used in project/i,
  /API .*is disabled/i,
];

/** classifies a failed call by gcloud's stderr */
export const toGcloudError = (command: string, stderr: string): GcloudError => {
  const code = parseStatusCode(stderr);
  // order matters: a disabled API and a location policy also come with
  // PERMISSION_DENIED / FAILED_PRECONDITION
  if (API_DISABLED_PATTERNS.some((re) => re.test(stderr))) {
    return new GcloudApiDisabledError(
      command,
      stderr,
      code,
      "the Secret Manager API is not enabled in the project — run `catladder project setup` (enabling takes a few minutes to propagate)",
    );
  }
  if (/constraints\/gcp\.resourceLocations/.test(stderr)) {
    return new GcloudLocationPolicyError(
      command,
      stderr,
      code,
      'an organization policy restricts resource locations — set `secrets.vault.locations` in catladder.ts to allowed regions, e.g. ["europe-west6"]',
    );
  }
  if (AUTH_PATTERNS.some((re) => re.test(stderr))) {
    return new GcloudAuthError(
      command,
      stderr,
      code,
      "your gcloud login is missing or expired — run `gcloud auth login`",
    );
  }
  if (code === "PERMISSION_DENIED") {
    return new GcloudPermissionError(
      command,
      stderr,
      code,
      "your gcloud account lacks a permission in the project (reading needs roles/secretmanager.secretAccessor, writing roles/secretmanager.admin)",
    );
  }
  return new GcloudError(command, stderr, code);
};

/**
 * runs gcloud without a shell, never prompting.
 *
 * `input` goes to stdin (use it with `--data-file=-`): secret values
 * must not show up in `ps`. Errors only contain gcloud's stderr, never
 * the input or the arguments' values beyond the subcommand.
 */
export const runGcloud = (args: string[], input?: string): Promise<string> =>
  new Promise((resolve, reject) => {
    const command = args.slice(0, 3).join(" ");
    const child = spawn("gcloud", [...args, "--quiet"], {
      env: { ...process.env, CLOUDSDK_CORE_DISABLE_PROMPTS: "1" },
      stdio: ["pipe", "pipe", "pipe"],
    });
    // collect bytes and decode once: a multi-byte character can be split
    // across chunks
    const stdout: Buffer[] = [];
    const stderr: Buffer[] = [];
    child.stdout.on("data", (d: Buffer) => stdout.push(d));
    child.stderr.on("data", (d: Buffer) => stderr.push(d));
    child.on("error", (error: NodeJS.ErrnoException) =>
      reject(
        error.code === "ENOENT"
          ? new Error(
              "gcloud is not installed or not on PATH — install the Google Cloud CLI (https://cloud.google.com/sdk/docs/install) and run `gcloud auth login`",
            )
          : error,
      ),
    );
    child.on("close", (code) => {
      if (code === 0) return resolve(Buffer.concat(stdout).toString("utf-8"));
      reject(toGcloudError(command, Buffer.concat(stderr).toString("utf-8")));
    });
    child.stdin.on("error", () => {
      // gcloud exiting early closes the pipe, the close handler reports why
    });
    child.stdin.end(input ?? "");
  });

export const runGcloudJson = async <T>(args: string[]): Promise<T> =>
  JSON.parse(await runGcloud([...args, "--format=json"]));
