---
name: security-review-standard
description: Use when a change touches authentication, roles, secrets, uploads, email, FedEx or other external HTTP calls, CORS/CSP, or infrastructure — the security checklist for DIMS.
---

# Security standard

- **Secrets** (SMTP credentials, carrier API keys, SQL admin) live in Key Vault (`KeyVaultSecretLoader`) or user-secrets locally — never in `appsettings`, the `AppSettings` table, logs, DTOs or the browser. A value of `CHANGE-ME` counts as unset. Secret settings that must be stored are encrypted with `ISecretProtector`.
- **AuthZ**: every write carries `[Authorize(Policy = Policies.CanEdit | Policies.Admin)]` (enforced by `AuthorizationPolicyTests`); users reach only the Disaster Responses and locations they are assigned to. New endpoints get a 403 test per role.
- **Input**: enforce length/range limits (`DrInputLimits` pattern); parameterised EF only (no raw SQL with concatenation); validate URLs (https) before storing or embedding.
- **Uploads**: extension allow-list, size cap, file-signature check (`HasExpectedSignature`), heavy rate limit, stored outside web root.
- **Rate limiting**: default per-user limit; stricter `heavy` for uploads, emails, submissions. `/healthz` is exempt.
- **Auditing**: sign-in, user/role changes, restores and refused requests go to `SecurityEventLog`; never log tokens, codes or passwords.
- **Browser**: Content Security Policy is enforced — new third-party origins (telemetry, carrier APIs) must be added deliberately; no `dangerouslySetInnerHTML` without sanitising.
- **Test-only features** (`TestDataController`, test sign-in) must 404 outside Development/Test and be off without a key.
- **Supply chain**: `security.yml` runs npm audit, NuGet vulnerable check and Trivy; keep them green. Pin new GitHub Actions deliberately.
- Record any gap you cannot close in `docs/security-backlog.md`.
