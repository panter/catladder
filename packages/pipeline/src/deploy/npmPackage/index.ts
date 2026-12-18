import type { DeployConfigNpmPackage, DeployTypeDefinition } from "..";
import { isNpmCanaryArtifact } from "./canary";
import { createNpmPackageDeployJobs } from "./deployJob";

export { isNpmCanaryArtifact };

export const NPM_TOKEN_SECRET_KEY = "NPM_TOKEN";

export const NPM_PACKAGE_DEPLOY_TYPE: DeployTypeDefinition<DeployConfigNpmPackage> =
  {
    jobs: createNpmPackageDeployJobs,
    defaults: () => ({}),
    additionalSecretKeys: (ctx) =>
      // publish credentials don't exist for the local env. Not hidden:
      // the user sets the token via `catladder project secrets-set`
      // (hidden is for machine-provisioned credentials). Canaries that
      // are only packed never talk to the registry.
      ctx.envType !== "local" &&
      !(
        ctx.deployConfigRaw &&
        isNpmCanaryArtifact(ctx.deployConfigRaw, ctx.envType)
      )
        ? [{ key: NPM_TOKEN_SECRET_KEY }]
        : [],
    getAdditionalEnvVars: () => ({}),
  };
