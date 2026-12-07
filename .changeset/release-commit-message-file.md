---
"catladder": patch
---

changesets release: the release commit message (the whole changelog of the release) is now passed to git as a file instead of a command-line argument. Releases with a few hundred pending changesets no longer fail on linux runners with `spawn E2BIG` before the commit and tag.
