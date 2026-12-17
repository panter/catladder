import type { ComponentContext } from "@catladder/pipeline";
import {
  getLocalAccessDb,
  getLocalAccessGcpCredentialsEnvVars,
  getLocalAccessGcpRoles,
  isOfDeployType,
} from "@catladder/pipeline";
import { getProjectConfig } from "../../../../../config/getProjectConfig";
import type { IO } from "../../../../../core/types";
import { syncLocalAccessServiceAccount } from "../../../../../gcloud/localAccess";
import { syncLocalAccessDb } from "../../../../../gcloud/localAccessDb";
import { getLocalAccessVaultIncompatibility } from "../../../../../vault/localAccessCompat";

/**
 * provisions the local access (`localAccess` in catladder.ts)
 * of a google cloud run component/env: a dedicated service account with
 * exactly the declared bindings and its key in the secret store, and for
 * `db: "readonly"` a select-only postgres role. Also removes what is no
 * longer declared.
 */
export const setupLocalAccess = async (
  instance: IO,
  context: ComponentContext,
) => {
  const config = context.deploy?.config;
  if (!isOfDeployType(config, "google-cloudrun")) return;
  const projectConfig = await getProjectConfig();
  const roles = getLocalAccessGcpRoles(
    projectConfig,
    context.env,
    context.name,
  );
  // validates `credentialsEnvVar` (catenv silently skips invalid ones)
  getLocalAccessGcpCredentialsEnvVars(projectConfig, context.name);

  const dbDeclared = !!getLocalAccessDb(projectConfig, context.env);
  const incompatible =
    roles.length > 0 ? getLocalAccessVaultIncompatibility(projectConfig) : null;
  if (incompatible) {
    throw new Error(
      `localAccess (${context.env}:${context.name}) cannot use the configured vault: ${incompatible}. Configure another \`vault\` (e.g. bitwarden) or remove the localAccess declaration.`,
    );
  }

  instance.log("sync local access service account...");
  await syncLocalAccessServiceAccount(
    instance,
    context,
    config.projectId,
    roles,
  );

  if (config.cloudSql) {
    await syncLocalAccessDb(
      instance,
      context,
      config.cloudSql.instanceConnectionName,
      dbDeclared,
    );
  }
};
