<#
.SYNOPSIS
  Sets up (or checks) the Azure tenant and GitHub configuration for the DIMS deploy.

.DESCRIPTION
  Run this once for a new tenant or subscription, and again whenever you switch. It asks for the
  few values that differ per tenant, then:

    1. Signs in to Azure (az login) and selects the tenant and subscription.
    2. Creates (or reuses) the deploy app registration and its service principal.
    3. Grants that service principal Owner on the subscription.
    4. Adds GitHub OIDC federated credentials for each environment. The subject matches the
       exact form GitHub sends for this repo (owner and repo IDs included).
    5. Requests Application.ReadWrite.OwnedBy for the Entra app registrations (Terraform).
       Admin consent needs a Global Administrator or Privileged Role Administrator; if you are not one,
       the script reports it and prints the command an admin needs to run.
    6. Creates the GitHub environments and sets their secrets and variables (gh CLI).
    7. Verifies everything above and prints the next steps, in order.

  It does NOT change: infra/main.bicep alertEmail (edit it in the repo),
  the Key Vault secrets (set them after the first deploy with scripts/Set-AppSecrets.ps1), or
  old Entra apps in a previous tenant.

  Use -VerifyOnly to check the current state without changing anything (for example, after you fix
  something in the portal).

  Requires: Azure CLI (az), GitHub CLI (gh, signed in with `gh auth login`), and the permissions
  listed in docs/deployment.md. Run from the repo root in PowerShell 7.

.PARAMETER TenantId
  Entra tenant id (GUID) to deploy into.

.PARAMETER SubscriptionId
  Subscription id (GUID) that receives the resources.

.PARAMETER Repo
  GitHub repository as owner/name. Defaults to the repository gh is pointed at.

.PARAMETER AppName
  Display name of the deploy app registration in Entra.

.PARAMETER Environments
  Which GitHub environments to configure: test, production, or both.

.PARAMETER SkipAzure
  Only configure GitHub (use when Azure is already set up for this tenant).

.PARAMETER SkipGitHub
  Only configure Azure. Values for GitHub are printed for you to set by hand.

.PARAMETER VerifyOnly
  Only check the current state and print the next steps. Changes nothing.

.EXAMPLE
  ./scripts/Set-AzureTenant.ps1 -TenantId 00000000-0000-0000-0000-000000000000 -SubscriptionId 11111111-1111-1111-1111-111111111111

.EXAMPLE
  ./scripts/Set-AzureTenant.ps1 -VerifyOnly -TenantId 00000000-0000-0000-0000-000000000000 -SubscriptionId 11111111-1111-1111-1111-111111111111
#>
[CmdletBinding()]
param(
  [Parameter(Mandatory)] [string] $TenantId,
  [Parameter(Mandatory)] [string] $SubscriptionId,
  [string] $Repo,
  [string] $AppName = 'tims-github-deploy',
  [ValidateSet('test', 'production')] [string[]] $Environments = @('test', 'production'),
  [switch] $SkipAzure,
  [switch] $SkipGitHub,
  [switch] $VerifyOnly
)

$ErrorActionPreference = 'Stop'
$GraphAppId = '00000003-0000-0000-c000-000000000000'
$AppRoleOwnedBy = '18a4783c-866b-4cc7-a460-3d5e5662c884'  # Application.ReadWrite.OwnedBy
$Issuer = 'https://token.actions.githubusercontent.com'
$RequiredSecrets = @('AZURE_CLIENT_ID', 'AZURE_TENANT_ID', 'AZURE_SUBSCRIPTION_ID', 'SQL_ADMIN_PASSWORD', 'GHCR_PULL_USERNAME', 'GHCR_PULL_TOKEN')
$RequiredVariables = @('AZURE_RESOURCE_GROUP', 'AZURE_LOCATION', 'IAC_NAME_PREFIX', 'SQL_ADMIN_LOGIN')
# Namespaces used by infra/main.bicep. Microsoft.Storage is not always registered on a new subscription, and the
# deploy fails with SubscriptionNotFound at the Terraform state step if it is not.
$RequiredProviders = @('Microsoft.App', 'Microsoft.Consumption', 'Microsoft.Insights',
  'Microsoft.KeyVault', 'Microsoft.OperationalInsights', 'Microsoft.Sql', 'Microsoft.Storage', 'Microsoft.Web')

# Problems that stop the deploy from working, and the notes printed at the end.
$Problems = [System.Collections.Generic.List[string]]::new()
$Pending = [System.Collections.Generic.List[string]]::new()
$Envs = @{}   # per-environment values entered during setup (resource group, location, prefix)

function Invoke-Az {
  param([Parameter(Mandatory)] [string[]] $AzArgs)
  $out = & az @AzArgs --only-show-errors 2>&1
  if ($LASTEXITCODE -ne 0) { throw "az $($AzArgs -join ' ') failed: $out" }
  return (($out | Out-String).Trim())
}

function Read-Default {
  param([string] $Prompt, [string] $Default)
  $answer = Read-Host "$Prompt [$Default]"
  if ([string]::IsNullOrWhiteSpace($answer)) { return $Default } else { return $answer.Trim() }
}

function ConvertTo-PlainText {
  param([securestring] $Secure)
  return [System.Net.NetworkCredential]::new('', $Secure).Password
}

# Asks until a non-empty value is typed. An empty GitHub secret makes the deploy fail with
# "Missing required GitHub environment value/secret".
function Read-RequiredSecret {
  param([string] $Prompt)
  while ($true) {
    $plain = ConvertTo-PlainText (Read-Host $Prompt -AsSecureString)
    if (-not [string]::IsNullOrWhiteSpace($plain)) { return $plain }
    Write-Warning 'A value is required.'
  }
}

function Require-Command {
  param([string] $Name, [string] $Hint)
  if (-not (Get-Command $Name -ErrorAction SilentlyContinue)) { throw "$Name is not installed. $Hint" }
}

# Installs a command-line tool with winget if it is missing, after asking. Refreshes PATH so the new
# command works in this session without reopening PowerShell.
function Install-IfMissing {
  param([string] $Command, [string] $WingetId, [string] $Label)
  if (Get-Command $Command -ErrorAction SilentlyContinue) { return }
  if (-not (Get-Command winget -ErrorAction SilentlyContinue)) {
    throw "$Label is not installed and winget is not available. Install $Label manually, then re-run."
  }
  $answer = Read-Host "$Label is not installed. Install it now with winget? (y/N)"
  if ($answer -notmatch '^(y|yes)$') { throw "$Label is required. Install it and re-run." }
  Write-Host "Installing $Label (winget $WingetId)..." -ForegroundColor Cyan
  & winget install --id $WingetId --exact --silent --accept-package-agreements --accept-source-agreements
  if ($LASTEXITCODE -ne 0) { throw "winget could not install $Label (exit code $LASTEXITCODE)." }
  $machine = [Environment]::GetEnvironmentVariable('Path', 'Machine')
  $user = [Environment]::GetEnvironmentVariable('Path', 'User')
  $env:Path = "$machine;$user"
  if (-not (Get-Command $Command -ErrorAction SilentlyContinue)) {
    throw "$Label was installed, but this window cannot see it yet. Open a new PowerShell window and re-run the script."
  }
  Write-Host "$Label installed." -ForegroundColor Green
}

# Makes sure gh is signed in. Runs the browser sign-in if it is not.
function Confirm-GhSignedIn {
  & gh auth status *> $null
  if ($LASTEXITCODE -eq 0) { return }
  Write-Host 'GitHub CLI is not signed in. Starting sign-in (a browser window or code prompt will appear)...' -ForegroundColor Cyan
  & gh auth login --web --git-protocol https
  if ($LASTEXITCODE -ne 0) { throw 'GitHub sign-in did not complete. Run: gh auth login' }
}

# Checks a token against GHCR the same way docker login does. Returns $true if GHCR issues a pull token.
function Test-GhcrToken {
  param([string] $Login, [string] $Token)
  if ([string]::IsNullOrWhiteSpace($Token)) { return $false }
  $pair = [Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes("${Login}:$Token"))
  $scope = 'repository:' + $Repo.ToLower() + ':pull'
  try {
    $response = Invoke-RestMethod -Uri "https://ghcr.io/token?service=ghcr.io&scope=$scope" -Headers @{ Authorization = "Basic $pair" }
    if ($response.token) { Write-Host 'GHCR accepted the token.' -ForegroundColor Green; return $true }
  } catch {
    Write-Host "GHCR rejected the token: $($_.Exception.Message)" -ForegroundColor Yellow
  }
  return $false
}

# Returns @(login, token) for the GHCR pull secret. GitHub never shows an existing token's value, so this
# reuses the GitHub CLI login token (adding read:packages if needed), creates a new classic token from a name
# you choose, or takes a token you paste. Each choice is checked against GHCR before it is returned.
function Get-GhcrCredential {
  $login = (& gh api user --jq .login)
  if ($LASTEXITCODE -ne 0 -or -not $login) { throw 'Could not read your GitHub login. Run: gh auth login' }
  Write-Host "`n== GitHub token for the image pull (GHCR) ==" -ForegroundColor Cyan
  Write-Host "Signed in to GitHub as $login."
  Write-Host '  1. Use the GitHub CLI login token (adds the read:packages scope if missing)'
  Write-Host '  2. Create a new token: give it a name, GitHub opens a prefilled page, then paste the token here'
  Write-Host '  3. Paste a token you already have'

  for ($attempt = 1; $attempt -le 3; $attempt++) {
    $choice = Read-Default 'Choose 1, 2 or 3' '1'
    $token = $null
    if ($choice -eq '1') {
      $status = (& gh auth status 2>&1 | Out-String)
      if ($status -notmatch 'read:packages') {
        Write-Host 'Adding read:packages to the GitHub CLI login (a browser or code prompt will appear)...' -ForegroundColor Cyan
        & gh auth refresh --hostname github.com --scopes read:packages
        if ($LASTEXITCODE -ne 0) { throw 'Could not add read:packages. Run: gh auth refresh --hostname github.com --scopes read:packages' }
      }
      $token = (& gh auth token --hostname github.com)
    } elseif ($choice -eq '2') {
      $name = Read-Default 'Name for the new token (shown on GitHub, so you can find it later)' "dims-ghcr-pull-$(Get-Date -Format yyyyMMdd)"
      $url = 'https://github.com/settings/tokens/new?scopes=read:packages&description=' + [uri]::EscapeDataString($name)
      Write-Host "`nWhat to do on the GitHub page that opens:" -ForegroundColor Cyan
      Write-Host '  1. Check that the Note/description is the name you chose and that only read:packages is ticked.'
      Write-Host '  2. Expiration: pick a date, or "No expiration" to avoid renewing the token later.'
      Write-Host '     If it expires, the production image pull fails until you create a new token and update GHCR_PULL_TOKEN in each environment.'
      Write-Host '  3. Click "Generate token", then copy the token (GitHub shows it only once).'
      Write-Host '  4. Come back here and paste it at the prompt below.' -ForegroundColor Cyan
      Start-Process $url
      $token = ConvertTo-PlainText (Read-Host 'Paste the new token' -AsSecureString)
    } elseif ($choice -eq '3') {
      $token = ConvertTo-PlainText (Read-Host 'Paste the token (needs read:packages)' -AsSecureString)
    } else {
      Write-Warning 'Enter 1, 2 or 3.'
      continue
    }

    if (Test-GhcrToken -Login $login -Token $token) { return @($login, $token) }
    if ($attempt -lt 3) { Write-Warning 'Try another option.' }
  }
  throw 'No token was accepted by GHCR after 3 tries. Create one with read:packages and re-run.'
}

function Set-GhSecret {
  param([string] $Name, [string] $Value, [string] $EnvName)
  $Value | & gh secret set $Name --env $EnvName --repo $Repo | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "Could not set secret $Name on $EnvName." }
}

function Set-GhVariable {
  param([string] $Name, [string] $Value, [string] $EnvName)
  & gh variable set $Name --env $EnvName --repo $Repo --body $Value | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "Could not set variable $Name on $EnvName." }
}

# GitHub puts owner and repo IDs in the OIDC subject for this repo, e.g.
# repo:owner@12345/name@67890:environment:test. The federated credential must match that exact
# subject, so read the IDs from the repo instead of building the plain repo:owner/name form.
function Get-SubjectPrefix {
  if (Get-Command gh -ErrorAction SilentlyContinue) {
    $info = (& gh api "repos/$Repo" --jq '"\(.owner.login)@\(.owner.id)/\(.name)@\(.id)"' 2>$null)
    if ($LASTEXITCODE -eq 0 -and $info) { return "repo:$info" }
  }
  return "repo:$Repo"
}

function Get-EnvResourceGroup {
  param([string] $EnvName)
  if ($Envs.ContainsKey($EnvName)) { return $Envs[$EnvName].ResourceGroup }
  if (Get-Command gh -ErrorAction SilentlyContinue) {
    $name = & gh variable get AZURE_RESOURCE_GROUP --env $EnvName --repo $Repo 2>$null
    if ($LASTEXITCODE -eq 0 -and $name) { return "$name".Trim() }
  }
  return "rg-dims-$EnvName"
}

# Lines of `gh secret list` / `gh variable list` start with the name.
function Get-GhNames {
  param([string[]] $Lines)
  return @($Lines | Where-Object { $_ } | ForEach-Object { ($_ -split '\s+')[0] })
}

# ---------------------------------------------------------------------------------------------
# Verification: checks the state and prints the result. Used at the end of setup and by -VerifyOnly.
# ---------------------------------------------------------------------------------------------
function Test-Setup {
  Write-Host "`n== Verification ==" -ForegroundColor Cyan
  $subjectPrefix = $null

  try {
    $acct = Invoke-Az @('account', 'show', '-o', 'json') | ConvertFrom-Json
    if ($acct.tenantId -ne $TenantId) {
      $Problems.Add("Signed in to tenant $($acct.tenantId), expected $TenantId. Run: az login --tenant $TenantId")
      Write-Host "  [missing] Signed in to the wrong tenant ($($acct.tenantId))" -ForegroundColor Red
    } else {
      Write-Host "  [ok] Signed in to tenant $TenantId" -ForegroundColor Green
    }

    $unregistered = @()
    foreach ($ns in $RequiredProviders) {
      $state = Invoke-Az @('provider', 'show', '--namespace', $ns, '--query', 'registrationState', '-o', 'tsv')
      if ($state -ne 'Registered') { $unregistered += "$ns ($state)" }
    }
    if ($unregistered.Count -gt 0) {
      $Problems.Add("Resource providers not registered: $($unregistered -join ', '). Run the setup without -VerifyOnly, or: az provider register --namespace <name> --wait")
      Write-Host "  [missing] Resource providers not registered: $($unregistered -join ', ')" -ForegroundColor Red
    } else {
      Write-Host '  [ok] Resource providers registered' -ForegroundColor Green
    }

    $appId = Invoke-Az @('ad', 'app', 'list', '--display-name', $AppName, '--query', '[0].appId', '-o', 'tsv')
    if (-not $appId) {
      $Problems.Add("App registration '$AppName' not found in this tenant. Run the setup without -VerifyOnly.")
      Write-Host "  [missing] App registration '$AppName'" -ForegroundColor Red
    } else {
      Write-Host "  [ok] App registration '$AppName' ($appId)" -ForegroundColor Green
      $appObjectId = Invoke-Az @('ad', 'app', 'show', '--id', $appId, '--query', 'id', '-o', 'tsv')
      $subjectPrefix = Get-SubjectPrefix
      $subjectList = Invoke-Az @('ad', 'app', 'federated-credential', 'list', '--id', $appObjectId, '--query', '[].subject', '-o', 'tsv')
      $subjects = @($subjectList -split "`n" | ForEach-Object { $_.Trim() })
      foreach ($envName in $Environments) {
        $subject = "${subjectPrefix}:environment:$envName"
        if ($subjects -contains $subject) {
          Write-Host "  [ok] OIDC credential for $envName" -ForegroundColor Green
        } else {
          $Problems.Add("No OIDC credential for '$envName'. Expected subject: $subject")
          Write-Host "  [missing] OIDC credential for $envName ($subject)" -ForegroundColor Red
        }
      }
    }

    foreach ($envName in $Environments) {
      $rg = Get-EnvResourceGroup $envName
      if ((Invoke-Az @('group', 'exists', '--name', $rg)) -ne 'true') {
        $Pending.Add($envName)
        Write-Host "  [pending] Resource group $rg not deployed yet (normal before the first deploy)" -ForegroundColor Yellow
        continue
      }
      $vaults = @(Invoke-Az @('keyvault', 'list', '--resource-group', $rg, '--query', '[].name', '-o', 'json') | ConvertFrom-Json)
      if ($vaults.Count -eq 0) {
        $Pending.Add($envName)
        Write-Host "  [pending] No Key Vault in $rg yet" -ForegroundColor Yellow
        continue
      }
      Write-Host "  [ok] ${envName}: Key Vault $($vaults[0]) exists (set its secrets with scripts/Set-AppSecrets.ps1)" -ForegroundColor Green
    }
  } catch {
    $Problems.Add("Azure check failed: $($_.Exception.Message)")
    Write-Host "  [missing] Azure check failed: $($_.Exception.Message)" -ForegroundColor Red
  }

  if (-not $SkipGitHub) {
    foreach ($envName in $Environments) {
      $secretNames = Get-GhNames (& gh secret list --env $envName --repo $Repo 2>$null)
      $varNames = Get-GhNames (& gh variable list --env $envName --repo $Repo 2>$null)
      $missing = @($RequiredSecrets | Where-Object { $secretNames -notcontains $_ }) + @($RequiredVariables | Where-Object { $varNames -notcontains $_ })
      if ($missing.Count -eq 0) {
        Write-Host "  [ok] GitHub environment '$envName' has all required secrets and variables" -ForegroundColor Green
      } else {
        $Problems.Add("GitHub environment '$envName' is missing: $($missing -join ', ')")
        Write-Host "  [missing] GitHub environment '$envName': $($missing -join ', ')" -ForegroundColor Red
      }
    }
  }
}

function Write-NextSteps {
  Write-Host "`n== Next steps ==" -ForegroundColor Green
  if ($Problems.Count -gt 0) {
    Write-Host 'Fix these first, then run the check again:' -ForegroundColor Red
    foreach ($p in $Problems) { Write-Host "  - $p" }
    Write-Host "  Check again: ./scripts/Set-AzureTenant.ps1 -VerifyOnly -TenantId $TenantId -SubscriptionId $SubscriptionId"
    return
  }

  $n = 1
  Write-Host "$n. Commit and push the repo changes (scripts/ and .github/workflows/deploy.yml)."
  Write-Host '   Pushing to main also starts a Test deploy, so push only when you are ready for one.'
  Write-Host '   git add scripts .github/workflows/deploy.yml'
  Write-Host '   git commit -m "Set up Azure tenant configuration"'
  Write-Host '   git push origin main'
  $n++
  foreach ($envName in $Environments) {
    Write-Host "$n. Deploy $envName (the first deploy creates the Key Vault):"
    Write-Host "   gh workflow run deploy.yml --repo $Repo -f target=$envName"
    Write-Host '   Or: GitHub → Actions → Test and deploy → Run workflow.'
    $n++
    Write-Host "$n. After it succeeds, set the environment's secrets (email, SQL admin):"
    Write-Host "   ./scripts/Set-AppSecrets.ps1 -Environment $envName"
    $n++
  }
  Write-Host "$n. Optional: change the alert email in infra/main.bicep (alertEmail, line 74) before deploying."
  Write-Host "`nRe-run the check at any time: ./scripts/Set-AzureTenant.ps1 -VerifyOnly -TenantId $TenantId -SubscriptionId $SubscriptionId"
}

# ---------------------------------------------------------------------------------------------
# Preflight
# ---------------------------------------------------------------------------------------------
Install-IfMissing -Command az -WingetId Microsoft.AzureCLI -Label 'Azure CLI'
if (-not $SkipGitHub) {
  Install-IfMissing -Command gh -WingetId GitHub.cli -Label 'GitHub CLI'
  Confirm-GhSignedIn
}
if (-not $Repo -and (Get-Command gh -ErrorAction SilentlyContinue)) {
  $Repo = (& gh repo view --json nameWithOwner --jq .nameWithOwner 2>$null)
}
if (-not $Repo) { throw 'Could not detect the GitHub repository. Pass -Repo owner/name.' }
Write-Host "GitHub repository: $Repo" -ForegroundColor Cyan

if ($VerifyOnly) {
  Test-Setup
  Write-NextSteps
  return
}

# ---------------------------------------------------------------------------------------------
# Azure: sign in, select tenant and subscription, create the deploy identity
# ---------------------------------------------------------------------------------------------
$appId = $null; $spObjectId = $null; $signedInUserId = $null
if (-not $SkipAzure) {
  Write-Host "`n== Signing in to tenant $TenantId ==" -ForegroundColor Cyan
  & az login --tenant $TenantId --only-show-errors | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'az login failed.' }
  Invoke-Az @('account', 'set', '--subscription', $SubscriptionId) | Out-Null

  $actualTenant = Invoke-Az @('account', 'show', '--query', 'tenantId', '-o', 'tsv')
  $actualSub = Invoke-Az @('account', 'show', '--query', 'id', '-o', 'tsv')
  if ($actualTenant -ne $TenantId) { throw "Signed in to tenant $actualTenant, expected $TenantId." }
  if ($actualSub -ne $SubscriptionId) { throw "Selected subscription $actualSub, expected $SubscriptionId." }
  Write-Host 'Tenant and subscription confirmed.'

  Write-Host "`n== Registering resource providers used by infra/main.bicep ==" -ForegroundColor Cyan
  foreach ($ns in $RequiredProviders) {
    $state = Invoke-Az @('provider', 'show', '--namespace', $ns, '--query', 'registrationState', '-o', 'tsv')
    if ($state -eq 'Registered') { Write-Host "  $ns already registered."; continue }
    Write-Host "  Registering $ns (state: $state)..."
    Invoke-Az @('provider', 'register', '--namespace', $ns, '--wait') | Out-Null
  }

  Write-Host "`n== Deploy app registration ==" -ForegroundColor Cyan
  $appId = Invoke-Az @('ad', 'app', 'list', '--display-name', $AppName, '--query', '[0].appId', '-o', 'tsv')
  if ([string]::IsNullOrWhiteSpace($appId)) {
    $appId = Invoke-Az @('ad', 'app', 'create', '--display-name', $AppName, '--sign-in-audience', 'AzureADMyOrg', '--query', 'appId', '-o', 'tsv')
    Write-Host "Created app registration $AppName ($appId)."
  } else {
    Write-Host "Reusing app registration $AppName ($appId)."
  }
  $appObjectId = Invoke-Az @('ad', 'app', 'show', '--id', $appId, '--query', 'id', '-o', 'tsv')

  $spObjectId = Invoke-Az @('ad', 'sp', 'list', '--filter', "appId eq '$appId'", '--query', '[0].id', '-o', 'tsv')
  if ([string]::IsNullOrWhiteSpace($spObjectId)) {
    $spObjectId = Invoke-Az @('ad', 'sp', 'create', '--id', $appId, '--query', 'id', '-o', 'tsv')
    Write-Host 'Created service principal.'
  }

  Write-Host "`n== Owner role on the subscription ==" -ForegroundColor Cyan
  $existingRole = Invoke-Az @('role', 'assignment', 'list', '--assignee', $spObjectId, '--role', 'Owner',
    '--scope', "/subscriptions/$SubscriptionId", '--query', '[0].id', '-o', 'tsv')
  if ([string]::IsNullOrWhiteSpace($existingRole)) {
    # New service principals can take a minute to be visible to Azure RBAC, so retry.
    for ($attempt = 1; $attempt -le 8; $attempt++) {
      try {
        Invoke-Az @('role', 'assignment', 'create', '--assignee-object-id', $spObjectId,
          '--assignee-principal-type', 'ServicePrincipal', '--role', 'Owner',
          '--scope', "/subscriptions/$SubscriptionId") | Out-Null
        break
      } catch {
        if ($attempt -eq 8) { throw }
        Write-Host "Waiting for the service principal to propagate ($attempt/8)..."
        Start-Sleep -Seconds 15
      }
    }
    Write-Host 'Granted Owner on the subscription.'
  } else {
    Write-Host 'Owner role already assigned.'
  }

  Write-Host "`n== GitHub OIDC federated credentials ==" -ForegroundColor Cyan
  $subjectPrefix = Get-SubjectPrefix
  Write-Host "OIDC subject prefix: $subjectPrefix"
  $subjectList = Invoke-Az @('ad', 'app', 'federated-credential', 'list', '--id', $appObjectId, '--query', '[].subject', '-o', 'tsv')
  $existingSubjects = @($subjectList -split "`n" | ForEach-Object { $_.Trim() })
  foreach ($envName in $Environments) {
    $subject = "${subjectPrefix}:environment:$envName"
    if ($existingSubjects -contains $subject) {
      Write-Host "Federated credential for $envName already exists."
      continue
    }
    $hash = ([System.BitConverter]::ToString([System.Security.Cryptography.SHA256]::HashData([System.Text.Encoding]::UTF8.GetBytes($subject))) -replace '-', '').Substring(0, 8).ToLower()
    $ficName = "github-$envName-$hash"
    $fic = @{
      name        = $ficName
      issuer      = $Issuer
      subject     = $subject
      audiences   = @('api://AzureADTokenExchange')
      description = "GitHub Actions deploy to the $envName environment"
    } | ConvertTo-Json -Depth 3
    $ficFile = Join-Path ([System.IO.Path]::GetTempPath()) "fic-$envName.json"
    Set-Content -Path $ficFile -Value $fic -Encoding utf8
    try {
      Invoke-Az @('ad', 'app', 'federated-credential', 'create', '--id', $appObjectId, '--parameters', "@$ficFile") | Out-Null
      Write-Host "Added federated credential for environment $envName."
    } finally {
      Remove-Item $ficFile -ErrorAction SilentlyContinue
    }
  }

  Write-Host "`n== Entra permission for Terraform (infra/entra) ==" -ForegroundColor Cyan
  try {
    Invoke-Az @('ad', 'app', 'permission', 'add', '--id', $appId, '--api', $GraphAppId,
      '--api-permissions', "$AppRoleOwnedBy=Role") | Out-Null
    Invoke-Az @('ad', 'app', 'permission', 'admin-consent', '--id', $appId) | Out-Null
    Write-Host 'Application.ReadWrite.OwnedBy added and admin consent granted.'
  } catch {
    Write-Warning "Could not grant admin consent: $($_.Exception.Message)"
    Write-Warning 'Ask a Global Administrator or Privileged Role Administrator to run:'
    Write-Host "  az ad app permission admin-consent --id $appId" -ForegroundColor Yellow
    $Pending.Add('admin-consent')
  }

  $signedInUserId = Invoke-Az @('ad', 'signed-in-user', 'show', '--query', 'id', '-o', 'tsv')
}

# ---------------------------------------------------------------------------------------------
# Per-environment values (asked here so you can press Enter for the defaults)
# ---------------------------------------------------------------------------------------------
# One GHCR pull token for both environments (asked once, checked against GHCR).
$ghcrUser = $null; $ghcrToken = $null
if (-not $SkipGitHub) {
  $ghcrUser, $ghcrToken = Get-GhcrCredential
}

$envValues = @{}
Write-Host "`n== Environment settings (Enter accepts the default) ==" -ForegroundColor Cyan
foreach ($envName in $Environments) {
  Write-Host "`n[$envName]" -ForegroundColor Yellow
  $prefixDefault = "dims$($envName.Substring(0, [Math]::Min(4, $envName.Length)))$(Get-Random -Minimum 100 -Maximum 999)"
  $v = @{}
  $v.ResourceGroup = Read-Default 'Resource group' (Get-EnvResourceGroup $envName)
  $v.Location = Read-Default 'Azure region' 'eastus2'
  $v.NamePrefix = Read-Default 'Name prefix (lowercase, globally unique)' $prefixDefault
  $v.SqlAdminLogin = Read-Default 'SQL admin login' 'timsadmin'
  $v.SignInEnabled = Read-Default 'Entra sign-in enabled? (true/false)' 'false'
  $v.BootstrapAdmin = Read-Default 'First admin email (blank = built-in)' ''
  $v.EmailFrom = Read-Default 'Sender address for outbound mail (an address your SMTP account may send as; same as Lodging Ops)' ''
  $v.SqlAdminPassword = Read-RequiredSecret "SQL admin password for $envName"
  $v.GhcrUsername = $ghcrUser
  $v.GhcrToken = $ghcrToken
  $envValues[$envName] = $v
  $Envs[$envName] = $v
}

Write-Host "`nKey Vault access (object ids as a JSON array, e.g. [`"00000000-...`"]):" -ForegroundColor Cyan
Write-Host ' Readers  = identities the deploy pipeline runs as. They can READ secrets, so the workflow can'
Write-Host '            read the SQL admin login and password. Default: the deploy app.'
Write-Host ' Officers = people who can SET and read secrets by hand (for example, running'
Write-Host '            scripts/Set-AppSecrets.ps1). Default: you, the signed-in user.'
$readerIds = Read-Default 'Readers (pipeline identity)' $(if ($spObjectId) { "[`"$spObjectId`"]" } else { '[]' })
$officerIds = Read-Default 'Officers (people who manage secrets)' $(if ($signedInUserId) { "[`"$signedInUserId`"]" } else { '[]' })

# ---------------------------------------------------------------------------------------------
# GitHub: environments, secrets and variables
# ---------------------------------------------------------------------------------------------
if (-not $SkipGitHub) {
  Write-Host "`n== Writing GitHub environments ==" -ForegroundColor Cyan
  if ($SkipAzure) {
    Write-Warning 'Azure was skipped: AZURE_CLIENT_ID needs the app id from the Azure step.'
    $appId = Read-Host 'Deploy app (client) id'
  }
  foreach ($envName in $Environments) {
    $v = $envValues[$envName]
    & gh api --method PUT "repos/$Repo/environments/$envName" | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "Could not create GitHub environment $envName." }

    Set-GhSecret 'AZURE_CLIENT_ID' $appId $envName
    Set-GhSecret 'AZURE_TENANT_ID' $TenantId $envName
    Set-GhSecret 'AZURE_SUBSCRIPTION_ID' $SubscriptionId $envName
    Set-GhSecret 'SQL_ADMIN_PASSWORD' $v.SqlAdminPassword $envName
    Set-GhSecret 'GHCR_PULL_USERNAME' $v.GhcrUsername $envName
    Set-GhSecret 'GHCR_PULL_TOKEN' $v.GhcrToken $envName

    Set-GhVariable 'AZURE_RESOURCE_GROUP' $v.ResourceGroup $envName
    Set-GhVariable 'AZURE_LOCATION' $v.Location $envName
    Set-GhVariable 'IAC_NAME_PREFIX' $v.NamePrefix $envName
    Set-GhVariable 'SQL_ADMIN_LOGIN' $v.SqlAdminLogin $envName
    Set-GhVariable 'ENTRA_SIGNIN_ENABLED' $v.SignInEnabled $envName
    Set-GhVariable 'BOOTSTRAP_ADMIN_EMAIL' $v.BootstrapAdmin $envName
    Set-GhVariable 'EMAIL_FROM_ADDRESS' $v.EmailFrom $envName
    Set-GhVariable 'KEYVAULT_READER_IDS' $readerIds $envName
    Set-GhVariable 'KEYVAULT_OFFICER_IDS' $officerIds $envName
    Write-Host "Configured GitHub environment '$envName'."
  }
}

# ---------------------------------------------------------------------------------------------
# Verify and print what to do next
# ---------------------------------------------------------------------------------------------
Test-Setup
Write-NextSteps
