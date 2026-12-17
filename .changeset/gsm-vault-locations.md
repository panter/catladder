---
"catladder": patch
---

google-secret-manager vault: new optional `locations` setting (e.g. `["europe-west6"]`) creates secrets with user-managed replication in those regions, so the vault works in GCP organizations that restrict resource locations (writes previously failed with `constraints/gcp.resourceLocations violated … in [global]`). gcloud errors now keep gcloud's own message and name the actual cause (expired login, missing permission, disabled Secret Manager API, location policy, gcloud not installed) instead of always suggesting `gcloud auth login`.
