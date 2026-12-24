# Deployment

DIMS deploys to Azure from GitHub Actions, using the same approach as Lodging Ops. Infrastructure is in [`infra/main.bicep`](../infra/main.bicep) (Bicep) and the Entra app registrations are in [`infra/entra`](../infra/entra) (Terraform). Nothing has been deployed yet: the templates build and the Terraform validates, but they have not been run against a subscription.

## Deploy it: step by step

Follow these in order for a new Azure subscription. Commands are PowerShell 7, run from the repository root.

### 1. Check you have what you need

- An Azure subscription where you are **Owner**, and permission to create app registrations in its Entra tenant.
- A **Global Administrator** or **Privileged Role Administrator**, to grant admin consent once per tenant.
- Admin rights on the GitHub repository.
- [PowerShell 7](https://learn.microsoft.com/powershell/scripting/install/installing-powershell), Git, the Azure CLI and the GitHub CLI. The setup script offers to install the last two.
- An SMTP account for outbound mail, and a sender address it may send as.

### 2. Get your own copy

Fork the repository (or push a copy to a new one) and clone it. In a fork, open the **Actions** tab and enable workflows.

### 3. Set the alert address

Change the `alertEmail` default in [`infra/main.bicep`](../infra/main.bicep) to your own address (or `''` for no alerts or budget), then commit it to `main`. Nothing deploys yet.

### 4. Set up Azure and GitHub

```powershell
./scripts/Set-AzureTenant.ps1 -TenantId <tenant guid> -SubscriptionId <subscription guid>
```

It creates the deploy identity and the `test` and `production` GitHub environments with their secrets and variables. When it asks:

| Prompt | Answer |
|---|---|
| Name prefix | 3 to 12 lowercase letters and numbers, different for each environment. The suggested value works. |
| SQL admin login and password | Keep a copy; you enter them again in step 7. Password: 16 to 128 characters from `A-Z a-z 0-9 ! @ # % ^ * _ + = . -` |
| Entra sign-in enabled? | `false` for emailed codes only, `true` to also offer Microsoft sign-in. |
| First admin email | Your own address. Left blank, a built-in address becomes the administrator. |

If the script could not grant admin consent, have an administrator run the command it prints. To check the setup later, add `-VerifyOnly`.

### 5. Turn deploys on

Deploys are off until the **repository** variable (not an environment one) `DEPLOY_ENABLED` is `true`. Without it the publish and deploy jobs are skipped, even on a manual run.

```powershell
gh variable set DEPLOY_ENABLED --body true
```

From now on every push to `main` also deploys Test.

### 6. Run the first Test deploy

```powershell
gh workflow run deploy.yml -f target=test
```

Follow it under **Actions → Test and deploy**. The run summary shows the web address and the Key Vault name. If publishing the API image is refused, give this repository write access in the GitHub container package's settings, then run it again.

### 7. Set the Key Vault secrets

```powershell
./scripts/Set-AppSecrets.ps1 -Environment test
```

Enter the SMTP settings, and the **same SQL admin login and password** as in step 4. Let it restart the API, then run step 6 again.

### 8. Sign in and check

Open the web address and sign in as the first admin. For an emailed code, `EMAIL_FROM_ADDRESS` and the SMTP secrets must both be set (the setup script asks for the sender address).

### 9. Production

Add required reviewers to the `production` environment (**Settings → Environments**), then repeat steps 6 to 8 with `production`. Production gets no sample data. Verify sign-in and role permissions there before storing real data.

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

## Pipeline: `.github/workflows/deploy.yml`

| Job | Runs on | What it does |
|---|---|---|
| `security` | pull requests, `main`, weekly, manual | Dependency audit (npm and NuGet once `web/` and `api/` exist), Trivy (vulnerabilities, secrets, misconfiguration) and Gitleaks on the full history. Findings fail the run and block deploy |
| `iac` | pull requests, `main`, manual | `terraform fmt`/`validate` for `infra/entra`, and builds `infra/main.bicep` |
| `deploy` | `main`, manual | Needs `iac` and `security`. Creates the resource group, reads the SQL admin credentials from Key Vault (after the first deploy), runs Bicep, applies the Entra Terraform with the Static Web App hostname as the redirect URI, then runs Bicep again to set CORS and sign-in settings |

Pull requests only validate. A push to `main` provisions `test`; a manual run chooses `test` or `production`. Deploys are serialized per environment and never cancelled.

The workflow also runs the backend, SQL Server, frontend and Playwright end-to-end tests, publishes the API image to GHCR, and, after Bicep and Terraform, builds the web app with the environment's API address, Entra and telemetry settings and deploys it to the Static Web App. It is the Lodging Ops workflow adapted (.NET 11, DIMS names, no Power BI reader step).

## Configuration reference

### A shared Key Vault for mail (optional)

To send mail with the same SMTP account as Lodging Ops, without setting the four `Email--` secrets in each app's own vault, deploy the common vault in `infra/shared-keyvault.bicep` once, into its own resource group:

1. Deploy it (`az deployment group create --resource-group <shared rg> --template-file infra/shared-keyvault.bicep`). Its `vaultUri` output is the address to share.
2. Set the four `Email--` secrets in it: copy them from Lodging Ops' vault with `scripts/Copy-MailSecrets.ps1 -SourceVault <name> -TargetVault <name>` (values are never printed), or enter them with `scripts/Set-AppSecrets.ps1`.
3. Pass that address as `emailKeyVaultUri` to `infra/main.bicep` for DIMS, and set `KeyVault__Uri` to it for Lodging Ops. The API then reads its email secrets from there. The SQL admin login and the pipeline still use each app's own vault.
4. After each app's first deploy, add its API managed identity (the `api` Container App's principal id) to `secretReaderPrincipalIds` and re-run step 1. Until then the API logs "Could not read the Key Vault secret" at startup and email stays unconfigured.

Pointing `emailKeyVaultUri` at an existing vault (for example the Lodging Ops one) works the same way, with its owner granting the "Key Vault Secrets User" role to the API's identity.

Variables the workflow reads: `AZURE_RESOURCE_GROUP`, `AZURE_LOCATION`, `IAC_NAME_PREFIX`, `SQL_ADMIN_LOGIN`, `KEYVAULT_READER_IDS`, `KEYVAULT_OFFICER_IDS`, `BOOTSTRAP_ADMIN_EMAIL`, `EMAIL_FROM_ADDRESS`, `ENTRA_SIGNIN_ENABLED`, and `API_IMAGE` (blank until the API is published). Secrets: `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID`, `SQL_ADMIN_PASSWORD` (first deploy only), and `GHCR_PULL_USERNAME` and `GHCR_PULL_TOKEN` once an image is published.

`EMAIL_FROM_ADDRESS` is the mailbox outbound mail (sign-in codes, invitations) is sent from: an address the SMTP account may send as, the same one Lodging Ops uses. It is passed to Bicep as `emailFromAddress`, becomes the API's `Email__FromAddress`, and is copied into the `EmailFrom` setting on startup when that is blank. `scripts/Set-AzureTenant.ps1` asks for it and sets the variable. Without it no mail can be sent.

## Sign-in

As in Lodging Ops, each user signs in with Microsoft (Entra ID) or an emailed six-digit code, as set by an administrator. Microsoft sign-in is on only when `ENTRA_SIGNIN_ENABLED` is `true`; otherwise every user signs in by email code. The bootstrap administrator (`BOOTSTRAP_ADMIN_EMAIL`) is created with both methods so access can always be recovered.
