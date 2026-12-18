import type { DeployConfigBase } from "./base";

export type DeployConfigNpmPackage = {
  /**
   * publishes the component as an npm package. "Deploying" means
   * `npm publish`, with the version and dist-tag derived from the
   * pipeline trigger:
   *
   * - tagged release (`prod`): version `X.Y.Z` from the `vX.Y.Z` git
   *   tag, dist-tag `latest`
   * - main branch (`dev`) and merge requests (`review`): canary version
   *   `0.0.0-<branch-slug>-<sha>`; dist-tag is the branch slug for
   *   `next`/`beta` branches, `canary` otherwise
   *
   * npm packages have no staging: disable the stage environment on the
   * component (`env: { stage: false }`) so tagged releases publish
   * `latest` directly (prod then auto-deploys).
   *
   * The publish authenticates with the `NPM_TOKEN` secret (managed
   * like any other catladder secret), or with trusted publishing (OIDC)
   * on github when no token is set. See {@link canary} to keep
   * canaries off the registry.
   */
  type: "npmPackage";

  /**
   * npm access level of the published package
   * @default "public"
   */
  access?: "public" | "restricted";

  /**
   * npm registry to publish to
   * @default "https://registry.npmjs.org/"
   */
  registry?: string;

  /**
   * overrides the derived dist-tag for this environment (see the
   * derivation rules on {@link DeployConfigNpmPackage})
   */
  distTag?: string;

  /**
   * github only: tagged releases also attach the packed tarball
   * (`npm pack`) to the github release of the tag. The version then
   * stays installable straight from github
   * (`<pm> add https://github.com/<owner>/<repo>/releases/download/vX.Y.Z/<name>-X.Y.Z.tgz`),
   * independently of the registry — the tarball is attached before the
   * publish and survives a failing one.
   *
   * Grants the tagged-release publish job `contents: write`. Ignored on
   * gitlab and for canary publishes.
   * @default false
   */
  releaseAsset?: boolean;

  /**
   * what the main branch (`dev`) and merge requests (`review`) do with
   * their canary version `0.0.0-<branch-slug>-<sha>`:
   *
   * - `"publish"`: publish it to the registry (see the dist-tag rules
   *   above). Needs the `NPM_TOKEN` secret in these envs, because npm
   *   accepts only one trusted publisher per package (the release
   *   workflow).
   * - `"artifact"`: only pack it (`npm pack`) and keep the tarball as a
   *   job artifact, linked from the merge request on gitlab
   *   (`expose_as`) and listed under the run's artifacts on github
   *   (zipped). Nothing reaches the registry and no credentials are
   *   needed. Install it with `<pm> add ./<name>-0.0.0-<slug>-<sha>.tgz`.
   *
   * Tagged releases always publish.
   * @default "publish"
   */
  canary?: "publish" | "artifact";
} & DeployConfigBase;
