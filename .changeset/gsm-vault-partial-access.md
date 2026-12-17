---
"@catladder/cli": patch
---

google-secret-manager vault: read only the secrets a command needs (catenv: the local env's), and skip secrets the account may not read with one warning instead of failing. Developers granted access to the local secrets only can now run catenv.
