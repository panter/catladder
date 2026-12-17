import type { Config } from "@catladder/pipeline";
import { getSecretVarName } from "@catladder/pipeline";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readSecretsCache, writeSecretsCache } from "../cache";
import { VaultManager } from "../VaultManager";

vi.mock("../cache", () => ({
  readSecretsCache: vi.fn(),
  writeSecretsCache: vi.fn(),
  updateSecretsCache: vi.fn(),
}));

const config = {
  customerName: "pan",
  appName: "app",
  components: {},
  secrets: { vault: { type: "google-secret-manager", project: "proj" } },
} as unknown as Config;

const NAME = getSecretVarName("local", "web", "API_KEY");

const managerWithVault = (mode?: "auto" | "offline") => {
  const manager = new VaultManager(config, { mode });
  const readAllSecrets = vi.fn().mockResolvedValue({ [NAME]: "from-vault" });
  Object.assign(manager, {
    vault: { id: manager.vault.id, readAllSecrets, writeSecrets: vi.fn() },
  });
  return { manager, readAllSecrets };
};

describe("VaultManager.readSecrets fresh", () => {
  beforeEach(() => {
    vi.mocked(writeSecretsCache).mockResolvedValue(undefined);
    vi.mocked(readSecretsCache).mockImplementation(async () => ({
      vaultId: "gsm:proj:catladder",
      secrets: { local: { web: { API_KEY: "stale-cached" } } },
    }));
  });

  it("serves a complete cache without fresh", async () => {
    const { manager, readAllSecrets } = managerWithVault();
    expect(await manager.readSecrets([NAME])).toEqual({
      [NAME]: "stale-cached",
    });
    expect(readAllSecrets).not.toHaveBeenCalled();
  });

  it("reads the vault with fresh, even when the cache is complete", async () => {
    const { manager, readAllSecrets } = managerWithVault();
    expect(await manager.readSecrets([NAME], null, { fresh: true })).toEqual({
      [NAME]: "from-vault",
    });
    expect(readAllSecrets).toHaveBeenCalledTimes(1);
  });

  it("stays offline with fresh in offline mode", async () => {
    const { manager, readAllSecrets } = managerWithVault("offline");
    expect(await manager.readSecrets([NAME], null, { fresh: true })).toEqual({
      [NAME]: "stale-cached",
    });
    expect(readAllSecrets).not.toHaveBeenCalled();
  });
});

describe("VaultManager.readSecrets scope", () => {
  beforeEach(() => {
    vi.mocked(writeSecretsCache).mockResolvedValue(undefined);
    vi.mocked(readSecretsCache).mockResolvedValue(null as never);
  });

  it("asks the vault only for the required (and cacheable) names", async () => {
    const { manager, readAllSecrets } = managerWithVault();
    await manager.readSecrets([NAME]);
    expect(readAllSecrets).toHaveBeenCalledWith(null, { names: [NAME] });
  });
});
