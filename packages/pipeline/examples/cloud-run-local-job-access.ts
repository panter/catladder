import type { Config } from "../src";

export default {
  customerName: "pan",
  appName: "jobs",
  store: { gcloudProjects: { p: { projectNumber: "123456789" } } },
  environments: {
    dev: {
      localAccess: { gcp: { presets: ["logs"], runJobs: { demo: ["seed"] } } },
    },
    review: {
      localAccess: { gcp: { presets: ["logs"], runJobs: { demo: ["seed"] } } },
    },
  },
  components: {
    demo: {
      dir: "app",
      build: false,
      deploy: {
        type: "google-cloudrun",
        projectId: "p",
        region: "europe-west6",
        service: false,
        execute: { seed: { type: "job", job: "seed", when: "preDeploy" } },
        jobs: {
          seed: { image: "gcr.io/p/demo", command: ["node", "seed-demo.js"] },
          cleanup: {
            image: "gcr.io/p/demo",
            command: ["node", "cleanup-demo.js"],
          },
        },
      },
    },
  },
} satisfies Config;

export const information = {
  title: "Cloud Run: Opt-in local dev/review job reruns",
};
