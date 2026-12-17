import type { Config, DeployConfig } from "../src";

const DEPLOY_CONFIG: DeployConfig = {
  type: "google-cloudrun",
  projectId: "google-project-id",
  region: "europe-west6",
};
const config = {
  appName: "test-app",
  customerName: "pan",
  packageManager: "pnpm",
  builds: {
    base: {
      type: "node",
      // the gate stays fast: turbo's cache skips unchanged packages
      test: { command: "pnpm test" },
      tests: {
        // a non-gating coverage report in parallel to the gating test
        coverage: {
          command: [
            "COVERAGE=true pnpm exec turbo run test --only --force --continue",
            "node scripts/coverage-summary.mjs",
          ],
          allowFailure: true,
          artifacts: { paths: ["coverage-summary.md"], when: "always" },
          // main branch always, merge/pull requests only with the label
          environments: ["dev", "review"],
          optInLabel: "coverage",
        },
        typecheck: {
          command: "pnpm typecheck",
        },
      },
    },
  },
  components: {
    api: {
      dir: "api",
      build: {
        from: "base",
      },
      deploy: DEPLOY_CONFIG,
    },
    docs: {
      dir: "docs",
      build: {
        type: "node",
        tests: {
          links: {
            command: "pnpm check-links",
            environments: ["review"],
          },
        },
      },
      deploy: DEPLOY_CONFIG,
    },
  },
} satisfies Config;

export default config;

export const information = {
  title: "Additional test jobs (tests)",
  description:
    "Declares extra jobs in the test stage next to lint/test/audit: a non-gating coverage report on the workspace build that runs on the main branch and in merge/pull requests labelled `coverage` (deploys don't wait for it), a gating typecheck, and a link check on a standalone component that only runs in merge/pull requests.",
};
