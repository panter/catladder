import type { ComponentContext } from "../../types/context";
import type { CatladderJob } from "../../types/jobs";
import { getRunnerImage } from "../../runner";
import { GENERATED_CATCI_FOLDER } from "../../catci/shippedCatci";
import { createDeployementJobs } from "../base";
import { isOfDeployType } from "../types";
import { isNpmCanaryArtifact } from "./canary";

/**
 * where artifact canaries are packed to (relative to the repository
 * root, where deploy jobs run). Not hidden: github's upload-artifact
 * skips hidden files.
 */
export const NPM_PACK_ARTIFACT_DIR = "catladder-npm-package";

export const createNpmPackageDeployJobs = (
  context: ComponentContext,
): CatladderJob[] => {
  const deployConfig = context.deploy?.config;
  if (!isOfDeployType(deployConfig, "npmPackage")) {
    // should not happen
    throw new Error("deploy config is not npmPackage");
  }

  // only tagged releases have a release to attach the tarball to
  const releaseAsset =
    !!deployConfig.releaseAsset &&
    ["prod", "stage"].includes(context.environment.envType);

  if (isNpmCanaryArtifact(deployConfig, context.environment.envType)) {
    return createDeployementJobs(context, {
      deploy: {
        // npm pack needs no credentials, jobs-default's npm will do;
        // the npm-publish image keeps pack and publish on one npm
        image: getRunnerImage("npm-publish"),
        script: [
          // same version stamping as a canary publish, then `npm pack`
          `node ${GENERATED_CATCI_FOLDER}/index.js publish npm ${[
            `--dir ${context.build.dir}`,
            `--env-type ${context.environment.envType}`,
            `--pack-destination ${NPM_PACK_ARTIFACT_DIR}`,
          ].join(" ")}`,
        ],
        variables: {},
        artifacts: {
          // gitlab: linked from the merge request widget; github: a
          // directly uploaded artifact named after it (no hand-off tar)
          expose_as: "npm package",
          paths: [`${NPM_PACK_ARTIFACT_DIR}/`],
        },
      },
    });
  }

  const args = [
    `--dir ${context.build.dir}`,
    `--env-type ${context.environment.envType}`,
    ...(deployConfig.access ? [`--access ${deployConfig.access}`] : []),
    ...(deployConfig.registry ? [`--registry ${deployConfig.registry}`] : []),
    ...(deployConfig.distTag ? [`--dist-tag ${deployConfig.distTag}`] : []),
    ...(releaseAsset ? ["--release-asset true"] : []),
  ];

  return createDeployementJobs(context, {
    deploy: {
      // dedicated image: publishing needs npm >= 11.5.1 for trusted
      // publishing (OIDC), which jobs-default's node does not carry
      image: getRunnerImage("npm-publish"),
      // github: lowered to `id-token: write` so npm can exchange the
      // workflow's OIDC token for short-lived publish credentials
      idToken: true,
      // github: `contents: write`, to attach the tarball to the release
      ...(releaseAsset ? { releaseAssets: true } : {}),
      script: [
        // catci derives version + dist-tag from the pipeline trigger,
        // sets the version in package.json and runs npm publish
        `node ${GENERATED_CATCI_FOLDER}/index.js publish npm ${args.join(" ")}`,
      ],
      variables: {},
    },
  });
};
