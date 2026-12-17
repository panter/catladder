---
"catladder": minor
---

New `google-secret-manager` secrets vault (`secrets.vault: { type: "google-secret-manager", project }`): secrets are stored in Google Cloud Secret Manager and read/written with each developer's own gcloud login, so projects without GitLab or Bitwarden can manage their secrets themselves. `project setup` enables the Secret Manager API and `project doctor` checks access.
