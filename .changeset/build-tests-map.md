---
"catladder": minor
---

Builds accept a named `tests` map: each entry becomes its own job `🧪 <name>` in the test stage, in parallel to lint/test/audit, with the install, node cache and job image of the built-in test job — on workspace and component builds. Restrict an entry with `environments` and, new, `optInLabel` (in merge/pull requests only run when the MR/PR carries the label; gitlab and github), e.g. for a non-gating coverage report next to the gating test. `optInLabel` also works for `postBuildTests`. Named tests (`tests` and `postBuildTests`) with `allowFailure: true` or `optInLabel` are no longer quality gates: deploys don't wait for them.
