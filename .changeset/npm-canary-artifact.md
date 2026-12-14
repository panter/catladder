---
"catladder": minor
---

`npmPackage` deploys accept `canary: "artifact"`. With it, the main branch and merge requests no longer publish their `0.0.0-<branch-slug>-<sha>` canary. They pack it (`npm pack`) and keep the tarball as a job artifact: linked from the merge request on GitLab (`expose_as`), and uploaded as `npm-package-<job>` on GitHub. Those environments need no `NPM_TOKEN`, so a package published via trusted publishing needs no npm token at all. Tagged releases still publish as before.
