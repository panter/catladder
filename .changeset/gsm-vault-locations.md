---
"catladder": patch
---

google-secret-manager vault: new secrets are stored in the regions of your Cloud Run deploys (user-managed replication) instead of globally, or in the regions set with the new optional `secrets.vault.regions` (e.g. `["europe-west6"]`). The vault now works in GCP organizations that restrict resource locations; writes previously failed with `constraints/gcp.resourceLocations violated … in [global]`. Without any Cloud Run deploy, secrets keep automatic (global) replication. gcloud errors now keep gcloud's own message and name the actual cause (expired login, missing permission, disabled Secret Manager API, location policy, gcloud not installed) instead of always suggesting `gcloud auth login`.
