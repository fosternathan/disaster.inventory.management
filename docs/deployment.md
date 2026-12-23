# Deployment

DIMS deploys to Azure from GitHub Actions, using the same approach as Lodging Ops. Infrastructure is in [`infra/main.bicep`](../infra/main.bicep) (Bicep) and the Entra app registrations are in [`infra/entra`](../infra/entra) (Terraform). Nothing has been deployed yet: the templates build and the Terraform validates, but they have not been run against a subscription.

## What is provisioned

- Azure Container Apps (Consumption, scale to zero): the API. Until the API image exists it runs Microsoft's quickstart placeholder image.
- Azure SQL Database (serverless, free monthly offer, bills over usage): `TimsDb`.
- Static Web Apps (Free): the frontend.
- Blob Storage (LRS, managed identity only): `documents` and `dataprotection` containers.
- Key Vault (RBAC, purge protection): email settings and the SQL admin login and password.
- Log Analytics and two Application Insights components (API and web).
- Alerts (availability, errors, restarts, SQL, storage, response time, page load) and a monthly budget, sent to `alertEmail` in `main.bicep`. Change it before the first deploy.
- Optional custom domain on the Static Web App (`infra/modules/dns-cname.bicep`).

Not carried over from Lodging Ops: Azure Maps, the Power BI reader SQL user, and the mailbox import and document signing secrets. Add them back if DIMS needs them.

## Turning deploys on

Deploys are off until the repository variable `DEPLOY_ENABLED` is `true` (**Settings → Secrets and variables → Actions → Variables**). It must be a repository variable, not an environment one. Without it, the publish and deploy jobs are skipped, including on a manual run, and only the checks run. Before turning it on, set up the secrets and variables below and let this repository publish to its GitHub container package.

## Pipeline: `.github/workflows/deploy.yml`

| Job | Runs on | What it does |
|---|---|---|
| `security` | pull requests, `main`, weekly, manual | Dependency audit (npm and NuGet once `web/` and `api/` exist), Trivy (vulnerabilities, secrets, misconfiguration) and Gitleaks on the full history. Findings fail the run and block deploy |
| `iac` | pull requests, `main`, manual | `terraform fmt`/`validate` for `infra/entra`, and builds `infra/main.bicep` |
| `deploy` | `main`, manual | Needs `iac` and `security`. Creates the resource group, reads the SQL admin credentials from Key Vault (after the first deploy), runs Bicep, applies the Entra Terraform with the Static Web App hostname as the redirect URI, then runs Bicep again to set CORS and sign-in settings |

Pull requests only validate. A push to `main` provisions `test`; a manual run chooses `test` or `production`. Deploys are serialized per environment and never cancelled.

The workflow also runs the backend, SQL Server, frontend and Playwright end-to-end tests, publishes the API image to GHCR, and, after Bicep and Terraform, builds the web app with the environment's API address, Entra and telemetry settings and deploys it to the Static Web App. It is the Lodging Ops workflow adapted (.NET 11, DIMS names, no Power BI reader step).

## Setup

Run [`scripts/Set-AzureTenant.ps1`](../scripts/Set-AzureTenant.ps1) from the repository root in PowerShell 7. It signs in, creates the deploy app registration and its federated credentials, requests the Graph permission Terraform needs, and creates the `test` and `production` GitHub environments with their secrets and variables.

```powershell
./scripts/Set-AzureTenant.ps1 -TenantId <tenant guid> -SubscriptionId <subscription guid>
```

### A shared Key Vault for mail (optional)

To send mail with the same SMTP account as Lodging Ops, without setting the four `Email--` secrets in each app's own vault, deploy the common vault in `infra/shared-keyvault.bicep` once, into its own resource group:

1. Deploy it (`az deployment group create --resource-group <shared rg> --template-file infra/shared-keyvault.bicep`). Its `vaultUri` output is the address to share.
2. Set the four `Email--` secrets in it: copy them from Lodging Ops' vault with `scripts/Copy-MailSecrets.ps1 -SourceVault <name> -TargetVault <name>` (values are never printed), or enter them with `scripts/Set-AppSecrets.ps1`.
3. Pass that address as `emailKeyVaultUri` to `infra/main.bicep` for DIMS, and set `KeyVault__Uri` to it for Lodging Ops. The API then reads its email secrets from there. The SQL admin login and the pipeline still use each app's own vault.
4. After each app's first deploy, add its API managed identity (the `api` Container App's principal id) to `secretReaderPrincipalIds` and re-run step 1. Until then the API logs "Could not read the Key Vault secret" at startup and email stays unconfigured.

Pointing `emailKeyVaultUri` at an existing vault (for example the Lodging Ops one) works the same way, with its owner granting the "Key Vault Secrets User" role to the API's identity.

After the first deploy creates the Key Vault, set its secrets:

```powershell
./scripts/Set-AppSecrets.ps1 -Environment test
```

Variables the workflow reads: `AZURE_RESOURCE_GROUP`, `AZURE_LOCATION`, `IAC_NAME_PREFIX`, `SQL_ADMIN_LOGIN`, `KEYVAULT_READER_IDS`, `KEYVAULT_OFFICER_IDS`, `BOOTSTRAP_ADMIN_EMAIL`, `EMAIL_FROM_ADDRESS`, `ENTRA_SIGNIN_ENABLED`, and `API_IMAGE` (blank until the API is published). Secrets: `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID`, `SQL_ADMIN_PASSWORD` (first deploy only), and `GHCR_PULL_USERNAME` and `GHCR_PULL_TOKEN` once an image is published.

`EMAIL_FROM_ADDRESS` is the mailbox outbound mail (sign-in codes, invitations) is sent from: an address the SMTP account may send as, the same one Lodging Ops uses. It is passed to Bicep as `emailFromAddress`, becomes the API's `Email__FromAddress`, and is copied into the `EmailFrom` setting on startup when that is blank. `scripts/Set-AzureTenant.ps1` asks for it and sets the variable. Without it no mail can be sent.

## Sign-in

As in Lodging Ops, each user signs in with Microsoft (Entra ID) or an emailed six-digit code, as set by an administrator. Microsoft sign-in is on only when `ENTRA_SIGNIN_ENABLED` is `true`; otherwise every user signs in by email code. The bootstrap administrator (`BOOTSTRAP_ADMIN_EMAIL`) is created with both methods so access can always be recovered.

## Before the first deploy

- Edit `alertEmail` in `infra/main.bicep` (it still holds the Lodging Ops default).
- Pick `IAC_NAME_PREFIX` values that are unique per environment.
- Treat production as not ready for real data until sign-in and role authorization are verified end to end.
