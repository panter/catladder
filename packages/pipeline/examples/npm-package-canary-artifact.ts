import type { Config } from "../src";

/**
 * an npm package whose canaries stay off the registry: the main branch
 * and merge requests only pack `0.0.0-<branch>-<sha>` (`npm pack`) and
 * keep the tarball as a job artifact (gitlab: linked from the merge
 * request, github: listed on the run). Only tagged releases publish,
 * so no `NPM_TOKEN` is needed there when the release workflow
 * publishes via trusted publishing.
 */
const config = {
  appName: "test-app",
  customerName: "pan",
  releases: {
    when: "auto",
  },
  components: {
    lib: {
      dir: "lib",
      env: {
        stage: false,
      },
      build: {
        type: "node",
      },
      deploy: {
        type: "npmPackage",
        canary: "artifact",
      },
    },
  },
} satisfies Config;

export default config;

export const information = {
  title: "npm package with canaries as job artifacts",
};
