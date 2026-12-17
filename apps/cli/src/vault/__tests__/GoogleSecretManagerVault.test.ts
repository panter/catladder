import type { Config } from "@catladder/pipeline";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { IO } from "../../core/types";
import type * as GcloudModule from "../gcloud";
import { toGcloudError } from "../gcloud";
import {
  GoogleSecretManagerVault,
  resolveGsmProject,
  resolveGsmRegions,
} from "../GoogleSecretManagerVault";

const { runGcloud, runGcloudJson } = vi.hoisted(() => ({
  runGcloud: vi.fn(),
  runGcloudJson: vi.fn(),
}));
vi.mock("../gcloud", async (importOriginal) => ({
  ...(await importOriginal<typeof GcloudModule>()),
  runGcloud,
  runGcloudJson,
}));

/** what runGcloud rejects with for the given gcloud stderr */
const gcloudFails = (stderr: string) => toGcloudError("secrets x y", stderr);

const io = { log: vi.fn() } as unknown as IO;
const config = {
  customerName: "pan",
  appName: "app",
  components: {},
} as unknown as Config;

const cloudRun = (projectId: string, region = "europe-west6") => ({
  deploy: { type: "google-cloudrun", projectId, region },
});
const configWithProjects = (...ids: string[]): Config =>
  ({
    customerName: "pan",
    appName: "app",
    components: Object.fromEntries(
      ids.map((id, i) => [
        `c${i}`,
        { build: { type: "node" }, ...cloudRun(id) },
      ]),
    ),
  }) as unknown as Config;
const configWithRegions = (...regions: string[]): Config =>
  ({
    customerName: "pan",
    appName: "app",
    components: Object.fromEntries(
      regions.map((region, i) => [
        `c${i}`,
        { build: { type: "node" }, ...cloudRun("p", region) },
      ]),
    ),
  }) as unknown as Config;

const vault = () => new GoogleSecretManagerVault(config, { project: "proj" });

beforeEach(() => {
  vi.resetAllMocks();
});

describe("project resolution", () => {
  it("prefers the explicit project", () => {
    expect(resolveGsmProject(configWithProjects("a"), { project: "x" })).toBe(
      "x",
    );
  });
  it("uses the single cloudrun project", () => {
    expect(resolveGsmProject(configWithProjects("a", "a"), {})).toBe("a");
  });
  it("fails without cloudrun deploys", () => {
    expect(() => resolveGsmProject(config, {})).toThrow(
      /secrets\.vault\.project/,
    );
  });
  it("fails when ambiguous", () => {
    expect(() => resolveGsmProject(configWithProjects("a", "b"), {})).toThrow(
      /several GCP projects/,
    );
  });
});

describe("regions", () => {
  it("prefers the explicit regions (deduplicated)", () => {
    expect(
      resolveGsmRegions(configWithRegions("europe-west3"), {
        regions: ["europe-west6", "europe-west6", "europe-west1"],
      }),
    ).toEqual(["europe-west6", "europe-west1"]);
  });

  it("defaults to the regions of the cloudrun deploys", () => {
    expect(
      resolveGsmRegions(
        configWithRegions("europe-west6", "europe-west3", "europe-west6"),
        {},
      ),
    ).toEqual(["europe-west3", "europe-west6"]);
  });

  it("falls back to automatic replication without cloudrun deploys", () => {
    expect(resolveGsmRegions(config, {})).toBeUndefined();
  });

  it.each([[[]], [["Europe West6"]], ["europe-west6"]])(
    "rejects invalid regions %j",
    (regions) => {
      expect(
        () =>
          new GoogleSecretManagerVault(config, {
            project: "p",
            regions: regions as never,
          }),
      ).toThrow(/regions/);
    },
  );

  it("does not change the vault id (cache identity)", () => {
    expect(
      new GoogleSecretManagerVault(config, {
        project: "p",
        regions: ["europe-west6"],
      }).id,
    ).toBe("gsm:p:catladder");
  });
});

describe("id", () => {
  it("changes with project and prefix", () => {
    const id = (o: object) => new GoogleSecretManagerVault(config, o).id;
    expect(id({ project: "p" })).toBe("gsm:p:catladder");
    expect(id({ project: "q" })).not.toBe(id({ project: "p" }));
    expect(id({ project: "p", prefix: "x" })).toBe("gsm:p:x");
  });
});

describe("readAllSecrets", () => {
  it("reads values and round-trips '-' in env and component", async () => {
    runGcloudJson.mockResolvedValue([
      {
        name: "projects/1/secrets/catladder-pan-app-review-pr-my-www-API_KEY",
        labels: {
          "catladder-env": "review-pr",
          "catladder-component": "my-www",
          "catladder-app": "app",
        },
      },
      {
        name: "projects/1/secrets/other-thing",
        labels: { "catladder-app": "app" },
      },
    ]);
    runGcloud.mockResolvedValue("sesame");

    expect(await vault().readAllSecrets(io)).toEqual({
      // raw names sanitize '-' to '_', the secret id keeps it
      CL_review_pr_my_www_API_KEY: "sesame",
    });
    expect(runGcloud.mock.calls[0][0]).toContain(
      "--secret=catladder-pan-app-review-pr-my-www-API_KEY",
    );
  });

  it("skips secrets without an enabled version", async () => {
    runGcloudJson.mockResolvedValue([
      {
        name: "projects/1/secrets/catladder-pan-app-dev-www-A",
        labels: { "catladder-env": "dev", "catladder-component": "www" },
      },
    ]);
    runGcloud.mockRejectedValue(
      gcloudFails(
        "ERROR: (gcloud.secrets.versions.access) FAILED_PRECONDITION: disabled",
      ),
    );
    expect(await vault().readAllSecrets(io)).toEqual({});
  });

  it("skips (does not throw) secrets whose labels do not round-trip", async () => {
    // a 70-char env name gets its label truncated to 63 chars
    const longEnv = "e".repeat(70);
    runGcloudJson.mockResolvedValue([
      {
        name: `projects/1/secrets/catladder-pan-app-${longEnv}-www-A`,
        labels: {
          "catladder-env": longEnv.slice(0, 63),
          "catladder-component": "www",
        },
      },
      {
        name: "projects/1/secrets/catladder-pan-app-dev-www-B",
        labels: { "catladder-env": "dev", "catladder-component": "www" },
      },
    ]);
    runGcloud.mockResolvedValue("v");
    const result = await vault().readAllSecrets(io);
    expect(Object.keys(result)).toEqual(["CL_dev_www_B"]);
  });

  it("surfaces auth failures", async () => {
    runGcloudJson.mockRejectedValue(
      gcloudFails("Please run: gcloud auth login"),
    );
    await expect(vault().readAllSecrets(io)).rejects.toThrow(/auth login/);
  });

  describe("partial access (e.g. developers allowed to read only local)", () => {
    const listed = ["local", "dev", "prod"].map((env) => ({
      name: `projects/1/secrets/catladder-pan-app-${env}-www-A`,
      labels: { "catladder-env": env, "catladder-component": "www" },
    }));
    const denied = gcloudFails(
      "ERROR: (gcloud.secrets.versions.access) PERMISSION_DENIED: Permission 'secretmanager.versions.access' denied",
    );
    const accessOnlyLocal = () =>
      runGcloud.mockImplementation(async (args: string[]) => {
        if (args.includes("--secret=catladder-pan-app-local-www-A")) {
          return "local-value";
        }
        throw denied;
      });

    it("accesses only the requested names", async () => {
      runGcloudJson.mockResolvedValue(listed);
      accessOnlyLocal();
      expect(
        await vault().readAllSecrets(io, { names: ["CL_local_www_A"] }),
      ).toEqual({ CL_local_www_A: "local-value" });
      expect(runGcloud).toHaveBeenCalledTimes(1);
      expect(io.log).not.toHaveBeenCalled();
    });

    it("skips denied secrets with one summarising warning", async () => {
      runGcloudJson.mockResolvedValue(listed);
      accessOnlyLocal();
      expect(await vault().readAllSecrets(io)).toEqual({
        CL_local_www_A: "local-value",
      });
      expect(io.log).toHaveBeenCalledTimes(1);
      expect(io.log).toHaveBeenCalledWith(
        expect.stringMatching(/2 secrets not readable .*\(dev, prod\)/),
      );
    });

    it("fails when nothing at all is readable", async () => {
      runGcloudJson.mockResolvedValue(listed);
      runGcloud.mockRejectedValue(denied);
      await expect(vault().readAllSecrets(io)).rejects.toThrow(
        /PERMISSION_DENIED/,
      );
    });

    it("fails when the listing is denied", async () => {
      runGcloudJson.mockRejectedValue(
        gcloudFails(
          "ERROR: (gcloud.secrets.list) PERMISSION_DENIED: Permission 'secretmanager.secrets.list' denied",
        ),
      );
      await expect(vault().readAllSecrets(io)).rejects.toThrow(
        /PERMISSION_DENIED/,
      );
    });
  });
});

describe("writeSecrets", () => {
  it("creates missing secrets with labels and adds a version via stdin", async () => {
    runGcloud.mockImplementation(async (args: string[]) => {
      if (args[1] === "describe")
        throw gcloudFails(
          "ERROR: (gcloud.secrets.describe) NOT_FOUND: not found",
        );
      return "";
    });
    await vault().writeSecrets(io, "dev", "www", { A: "v", B: { x: 1 } });

    const calls = runGcloud.mock.calls;
    const create = calls.find((c) => c[0][1] === "create")![0];
    expect(create).toContain(
      "--labels=catladder-env=dev,catladder-component=www,catladder-app=app",
    );
    const adds = calls.filter((c) => c[0][1] === "versions");
    expect(adds.map((c) => c[1])).toEqual(["v", '{"x":1}']);
    for (const [args] of adds) expect(args).toContain("--data-file=-");
    expect(calls.some((c) => c[0].includes("destroy"))).toBe(false);
    // default: automatic (global) replication
    expect(create).toContain("--replication-policy=automatic");
    expect(create.some((a: string) => a.startsWith("--locations"))).toBe(false);
  });

  it("creates secrets with user-managed replication in the configured regions", async () => {
    runGcloud.mockImplementation(async (args: string[]) => {
      if (args[1] === "describe")
        throw gcloudFails(
          "ERROR: (gcloud.secrets.describe) NOT_FOUND: not found",
        );
      return "";
    });
    await new GoogleSecretManagerVault(config, {
      project: "proj",
      regions: ["europe-west6", "europe-west3"],
    }).writeSecrets(io, "dev", "www", { A: "v" });

    const create = runGcloud.mock.calls.find((c) => c[0][1] === "create")![0];
    expect(create).toContain("--replication-policy=user-managed");
    expect(create).toContain("--locations=europe-west6,europe-west3");
    expect(create).not.toContain("--replication-policy=automatic");
  });

  it("does not treat a denied describe as a missing secret", async () => {
    runGcloud.mockRejectedValue(
      gcloudFails(
        "ERROR: (gcloud.secrets.describe) PERMISSION_DENIED: Permission 'secretmanager.secrets.get' denied (or it may not exist)",
      ),
    );
    await expect(
      vault().writeSecrets(io, "dev", "www", { A: "v" }),
    ).rejects.toThrow(/lacks a permission/);
    expect(runGcloud.mock.calls.some((c) => c[0][1] === "create")).toBe(false);
  });

  it("defaults to the cloudrun deploy region", async () => {
    runGcloud.mockImplementation(async (args: string[]) => {
      if (args[1] === "describe")
        throw gcloudFails(
          "ERROR: (gcloud.secrets.describe) NOT_FOUND: not found",
        );
      return "";
    });
    await new GoogleSecretManagerVault(configWithRegions("europe-west6"), {
      project: "proj",
    }).writeSecrets(io, "dev", "c0", { A: "v" });
    const create = runGcloud.mock.calls.find((c) => c[0][1] === "create")![0];
    expect(create).toContain("--replication-policy=user-managed");
    expect(create).toContain("--locations=europe-west6");
  });

  it("surfaces an org location policy with the regions hint", async () => {
    runGcloud.mockImplementation(async (args: string[]) => {
      if (args[1] === "describe")
        throw gcloudFails(
          "ERROR: (gcloud.secrets.describe) NOT_FOUND: not found",
        );
      throw gcloudFails(
        "ERROR: (gcloud.secrets.create) FAILED_PRECONDITION: Constraint constraints/gcp.resourceLocations violated for [orgpolicy:projects/1] attempting to create a secret in [global]",
      );
    });
    const err = await vault()
      .writeSecrets(io, "dev", "www", { A: "v" })
      .catch((e) => e);
    expect(err.message).toMatch(/secrets\.vault\.regions/);
    expect(err.message).toMatch(/constraints\/gcp\.resourceLocations/);
  });

  it("does not recreate existing secrets", async () => {
    runGcloud.mockResolvedValue("");
    await vault().writeSecrets(io, "dev", "www", { A: "v" }, { backup: false });
    expect(runGcloud.mock.calls.some((c) => c[0][1] === "create")).toBe(false);
  });

  it.each([true, false])(
    "never destroys or disables versions (backup: %s)",
    async (backup) => {
      runGcloud.mockResolvedValue("");
      await vault().writeSecrets(io, "dev", "www", { A: "v" }, { backup });
      const subcommands = runGcloud.mock.calls.map((c) => c[0].join(" "));
      expect(subcommands.some((s) => /destroy|disable|delete/.test(s))).toBe(
        false,
      );
      expect(subcommands.some((s) => s.includes("versions add"))).toBe(true);
    },
  );

  it("JSON-stringifies non-string values", async () => {
    runGcloud.mockResolvedValue("");
    await vault().writeSecrets(io, "dev", "www", { A: [1, 2], B: null });
    const payloads = runGcloud.mock.calls
      .filter((c) => c[0][1] === "versions")
      .map((c) => c[1]);
    expect(payloads).toEqual(["[1,2]", "null"]);
  });

  it("rejects invalid ids before calling gcloud", async () => {
    await expect(
      vault().writeSecrets(io, "dev", "www", { "bad key": "v" }),
    ).rejects.toThrow(/not a valid Secret Manager id/);
    expect(runGcloud).not.toHaveBeenCalled();
  });

  it("rejects payloads over 64 KiB", async () => {
    await expect(
      vault().writeSecrets(io, "dev", "www", { A: "x".repeat(65537) }),
    ).rejects.toThrow(/64 KiB/);
    expect(runGcloud).not.toHaveBeenCalled();
  });

  it("surfaces auth failures", async () => {
    runGcloud.mockRejectedValue(
      gcloudFails("Reauthentication failed. cannot prompt"),
    );
    await expect(
      vault().writeSecrets(io, "dev", "www", { A: "v" }),
    ).rejects.toThrow(/auth login/);
  });
});
