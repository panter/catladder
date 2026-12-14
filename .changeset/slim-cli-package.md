---
"catladder": patch
---

The published `@catladder/cli` package now ships only what runs: the bundled `catladder`, `catenv` and `catci` binaries, the runner images, the agent skills and the config type declarations (`import type { Config } from "@catladder/cli"`). The TypeScript sources, tests, source maps and the unbundled build output are no longer included, down from about 1500 to about 280 files.

`catladder project cloudsql proxy` and `catladder project mongo port-forward` no longer copy the connection strings to the clipboard. They still print them as before. This drops the `clipboardy` dependency and the Windows and Linux clipboard executables it bundled into the package.
