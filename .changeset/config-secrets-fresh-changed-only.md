---
"catladder": patch
---

`project config-secrets` and `project secrets-pull` now always load the current values from the vault instead of the local cache, and `config-secrets` writes back only the values you changed. Saving no longer overwrites a value someone else changed meanwhile with a stale one, and untouched secrets are not rewritten (and not re-mirrored to CI).
