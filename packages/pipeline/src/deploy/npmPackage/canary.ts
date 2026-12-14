import type { DeployConfigNpmPackage } from "../types/npmPackage";

/**
 * whether the env only packs the canary into a job artifact instead of
 * publishing it (`canary: "artifact"`; tagged releases always publish)
 */
export const isNpmCanaryArtifact = (
  deployConfig: Pick<DeployConfigNpmPackage, "canary">,
  envType: string,
) => deployConfig.canary === "artifact" && !["prod", "stage"].includes(envType);
