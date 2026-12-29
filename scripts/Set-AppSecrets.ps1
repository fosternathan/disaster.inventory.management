<#
.SYNOPSIS
  Sets the credentials the DIMS API and deployment need in one environment's Key Vault.

.DESCRIPTION
  Works on one environment at a time. It:
    1. Checks you are signed in (az login) and finds the environment's resource group (the AZURE_RESOURCE_GROUP variable
       of the GitHub environment, else rg-dims-<environment>).
    2. Detects the environment's Key Vault. If there is none, the environment has not been deployed yet, so it stops.
    3. For each secret below:
         - creates it with the placeholder value "CHANGE-ME" if it does not exist yet;
         - if it already holds a real value, asks whether to keep it (the default) or replace it, so a rotated value is
           never reset by accident;
         - otherwise prompts for the value. Press Enter to leave the placeholder in place. The SQL admin password is
           generated when you press Enter on a placeholder.
    4. Offers to restart the API so it loads the new values (the API reads its credentials at startup).

  Values are typed at the prompt (hidden) or generated, and are passed to az through a temporary file, not the command line.
  They are never printed, except a generated SQL admin password, which is shown once so you can keep a record of it.

  The secrets and where the API uses them:
    Email--SmtpHost, Email--SmtpPort, Email--SmtpUsername, Email--SmtpPassword
                                                      SMTP sending (every environment)
    LodgingApi--Key                                   Key sent to Disaster Lodging Management to read hotels (the same in both apps)
    Sql--AdminUsername, Sql--AdminPassword            SQL Server admin login and password. The Test and deploy workflow
                                                      reads them from here (the API does not), so the next deploy applies
                                                      a change to the SQL server.

  Requires: Azure CLI (az) and Key Vault Secrets Officer on the vault (granted by KEYVAULT_OFFICER_IDS).

.PARAMETER Environment
  test or production. Selects the GitHub environment that names the resource group.

.PARAMETER ResourceGroup
  Overrides the resource group name.

.PARAMETER VaultName
  Overrides the Key Vault name when the resource group has more than one vault.

.EXAMPLE
  ./scripts/Set-AppSecrets.ps1 -Environment test

.EXAMPLE
  ./scripts/Set-AppSecrets.ps1 -Environment production
#>
[CmdletBinding()]
param(
  [Parameter(Mandatory)] [ValidateSet('test', 'production')] [string] $Environment,
  [string] $ResourceGroup,
  [string] $VaultName
)

$ErrorActionPreference = 'Stop'
$Placeholder = 'CHANGE-ME'
# SQL passwords: 16-128 characters from this set, one of each class. The set has no quotes or $, so the pipeline's sqlcmd
# call can pass it safely.
$SqlAllowed = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#%^*_+=.-'
$SqlClasses = @('ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'abcdefghijklmnopqrstuvwxyz', '0123456789', '!@#%^*_+=.-')

$Secrets = @(
  [pscustomobject]@{ Name = 'Email--SmtpHost';            Label = 'SMTP host (e.g. live.smtp.mailtrap.io)';          Kind = 'Text' }
  [pscustomobject]@{ Name = 'Email--SmtpPort';            Label = 'SMTP port (587 STARTTLS, 465 implicit TLS)';      Kind = 'Int' }
  [pscustomobject]@{ Name = 'Email--SmtpUsername';        Label = 'SMTP username (sending email)';                   Kind = 'Text' }
  [pscustomobject]@{ Name = 'Email--SmtpPassword';        Label = 'SMTP password (sending email)';                   Kind = 'Text' }
  [pscustomobject]@{ Name = 'LodgingApi--Key';            Label = 'Key for the Lodging Management API (32+ characters)'; Kind = 'ApiKey' }
  [pscustomobject]@{ Name = 'Sql--AdminUsername';        Label = 'SQL Server admin login';                   Kind = 'Text' }
  [pscustomobject]@{ Name = 'Sql--AdminPassword';        Label = 'SQL Server admin password';                Kind = 'SqlPassword' }
)

function Invoke-Az {
  param([Parameter(Mandatory)] [string[]] $AzArgs)
  $out = & az @AzArgs --only-show-errors 2>&1
  if ($LASTEXITCODE -ne 0) { throw "az $($AzArgs -join ' ') failed: $out" }
  return (($out | Out-String).Trim())
}

# Returns the secret's value, or $null when the secret does not exist. Other failures (for example no access) throw.
function Get-KvSecretValue {
  param([string] $Vault, [string] $Name)
  $out = & az keyvault secret show --vault-name $Vault --name $Name --query value -o tsv --only-show-errors 2>&1
  if ($LASTEXITCODE -eq 0) { return (($out | Out-String).Trim()) }
  if (($out | Out-String) -match 'SecretNotFound|could not be found|not found') { return $null }
  throw "Could not read '$Name' in $Vault. You need Key Vault Secrets Officer on it (KEYVAULT_OFFICER_IDS). $(($out | Out-String).Trim())"
}

# Writes the value without a trailing newline, so the stored value is exactly the text.
function Set-KvSecretValue {
  param([string] $Vault, [string] $Name, [string] $Value)
  $tmp = Join-Path ([System.IO.Path]::GetTempPath()) "kv-$([guid]::NewGuid().ToString('N')).txt"
  try {
    [System.IO.File]::WriteAllText($tmp, $Value, [System.Text.UTF8Encoding]::new($false))
    Invoke-Az @('keyvault', 'secret', 'set', '--vault-name', $Vault, '--name', $Name, '--file', $tmp, '--output', 'none') | Out-Null
  } finally {
    Remove-Item $tmp -ErrorAction SilentlyContinue
  }
}

function ConvertFrom-SecureText {
  param([securestring] $Secure)
  return [System.Net.NetworkCredential]::new('', $Secure).Password
}

# Random SQL password that meets the rules above (one of each class, shuffled).
function New-SqlPassword {
  param([int] $Length = 32)
  $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
  function Get-RandomIndex([int] $max) {
    $bytes = New-Object byte[] 4
    $rng.GetBytes($bytes)
    return [BitConverter]::ToUInt32($bytes, 0) % $max
  }
  $chars = New-Object System.Collections.Generic.List[char]
  foreach ($class in $SqlClasses) { $chars.Add($class[(Get-RandomIndex $class.Length)]) }
  while ($chars.Count -lt $Length) { $chars.Add($SqlAllowed[(Get-RandomIndex $SqlAllowed.Length)]) }
  for ($i = $chars.Count - 1; $i -gt 0; $i--) {
    $j = Get-RandomIndex ($i + 1)
    $tmp = $chars[$i]; $chars[$i] = $chars[$j]; $chars[$j] = $tmp
  }
  $rng.Dispose()
  return -join $chars
}

function Test-SqlPassword {
  param([string] $Value)
  return $Value.Length -ge 16 -and $Value.Length -le 128 -and $Value -match '^[A-Za-z0-9!@#%^*_+=.-]+$'
}

# ---------------------------------------------------------------------------------------------
# Preflight: signed in, resource group, environment Key Vault
# ---------------------------------------------------------------------------------------------
if (-not (Get-Command az -ErrorAction SilentlyContinue)) { throw 'Azure CLI (az) is not installed: winget install Microsoft.AzureCLI' }
$account = Invoke-Az @('account', 'show', '-o', 'json') | ConvertFrom-Json
Write-Host "Signed in to tenant $($account.tenantId), subscription '$($account.name)'." -ForegroundColor Cyan

# The deploy uses the GitHub environment's variable, so read the same one rather than assume a name.
if (-not $ResourceGroup -and (Get-Command gh -ErrorAction SilentlyContinue)) {
  $fromGitHub = & gh variable get AZURE_RESOURCE_GROUP --env $Environment 2>$null
  if ($LASTEXITCODE -eq 0) { $ResourceGroup = "$fromGitHub".Trim() }
}
if (-not $ResourceGroup) { $ResourceGroup = "rg-dims-$Environment" }
if ((Invoke-Az @('group', 'exists', '--name', $ResourceGroup)) -ne 'true') {
  throw "Resource group '$ResourceGroup' does not exist, so the $Environment environment has not been deployed. Run the 'Test and deploy' workflow first, or pass -ResourceGroup."
}

if (-not $VaultName) {
  $vaults = @(Invoke-Az @('keyvault', 'list', '--resource-group', $ResourceGroup, '--query', '[].name', '-o', 'json') | ConvertFrom-Json)
  if ($vaults.Count -eq 0) {
    throw "No Key Vault in '$ResourceGroup', so the $Environment environment has not been deployed. Run the 'Test and deploy' workflow first (the vault is created by infra/main.bicep)."
  }
  if ($vaults.Count -gt 1) { throw "More than one Key Vault in '$ResourceGroup' ($($vaults -join ', ')). Pass -VaultName." }
  $VaultName = $vaults[0]
}
Write-Host "Key Vault for ${Environment}: $VaultName ($ResourceGroup)" -ForegroundColor Cyan

# ---------------------------------------------------------------------------------------------
# Set each secret
# ---------------------------------------------------------------------------------------------
$results = [System.Collections.Generic.List[object]]::new()
$changed = $false

foreach ($secret in $Secrets) {
  Write-Host "`n$($secret.Name): $($secret.Label)" -ForegroundColor Cyan
  $current = Get-KvSecretValue -Vault $VaultName -Name $secret.Name

  if ($null -eq $current) {
    Set-KvSecretValue -Vault $VaultName -Name $secret.Name -Value $Placeholder
    Write-Host "  Created with the placeholder value '$Placeholder'."
    $current = $Placeholder
    $changed = $true
  }

  $isPlaceholder = $current -eq $Placeholder -or [string]::IsNullOrWhiteSpace($current)
  if (-not $isPlaceholder) {
    $answer = Read-Host '  Already set. Keep the saved value or replace it? [K/r]'
    if ($answer -notmatch '^(r|replace)$') {
      $results.Add([pscustomobject]@{ Secret = $secret.Name; Status = 'kept (already set)' })
      continue
    }
  }

  $typed = ConvertFrom-SecureText (Read-Host "  Enter the value, or press Enter to leave it as '$Placeholder'" -AsSecureString)
  if ([string]::IsNullOrEmpty($typed)) {
    if ($secret.Kind -eq 'SqlPassword' -and $isPlaceholder) {
      $generated = New-SqlPassword
      Set-KvSecretValue -Vault $VaultName -Name $secret.Name -Value $generated
      $changed = $true
      $results.Add([pscustomobject]@{ Secret = $secret.Name; Status = 'generated' })
      Write-Host "  Generated. It is shown once; keep a copy if you need one:" -ForegroundColor Yellow
      Write-Host "  $generated"
      continue
    }
    $results.Add([pscustomobject]@{ Secret = $secret.Name; Status = $(if ($isPlaceholder) { 'placeholder (not set)' } else { 'kept (already set)' }) })
    continue
  }

  if ($secret.Kind -eq 'Int' -and $typed -notmatch '^\d+$') { throw "$($secret.Name) must be a whole number. Nothing was changed for it." }
  if ($secret.Kind -eq 'Bool' -and $typed -notmatch '^(true|false)$') { throw "$($secret.Name) must be true or false. Nothing was changed for it." }
  if ($secret.Kind -eq 'AuthMethod' -and $typed -notmatch '^(OAuth|Password)$') { throw "$($secret.Name) must be OAuth or Password. Nothing was changed for it." }
  if ($secret.Kind -eq 'ApiKey' -and $typed.Length -lt 32) { throw "$($secret.Name) must be at least 32 characters. Nothing was changed for it." }
  if ($secret.Kind -eq 'SqlPassword' -and -not (Test-SqlPassword $typed)) {
    throw "$($secret.Name) must be 16-128 characters from A-Z a-z 0-9 ! @ # % ^ * _ + = . - . Nothing was changed for it."
  }
  Set-KvSecretValue -Vault $VaultName -Name $secret.Name -Value $typed
  $changed = $true
  $results.Add([pscustomobject]@{ Secret = $secret.Name; Status = 'set' })
}

# ---------------------------------------------------------------------------------------------
# Summary and next steps
# ---------------------------------------------------------------------------------------------
Write-Host "`nSummary for $Environment ($VaultName):" -ForegroundColor Green
$results | Format-Table -AutoSize | Out-String | Write-Host

$stillPlaceholder = @($results | Where-Object { $_.Status -eq 'placeholder (not set)' })
if ($stillPlaceholder.Count -gt 0) {
  Write-Host "Still on the placeholder: $(($stillPlaceholder.Secret) -join ', '). Run this script again to set them." -ForegroundColor Yellow
}

if ($changed) {
  $apps = @(Invoke-Az @('containerapp', 'list', '--resource-group', $ResourceGroup, '--query', '[].name', '-o', 'json') | ConvertFrom-Json)
  if ($apps.Count -eq 1) {
    $answer = Read-Host "`nRestart the API ($($apps[0])) so it loads the new values? [Y/n]"
    if ($answer -notmatch '^(n|no)$') {
      $revisions = @(Invoke-Az @('containerapp', 'revision', 'list', '--name', $apps[0], '--resource-group', $ResourceGroup, '--query', '[?properties.active].name', '-o', 'json') | ConvertFrom-Json)
      foreach ($revision in $revisions) {
        Invoke-Az @('containerapp', 'revision', 'restart', '--name', $apps[0], '--resource-group', $ResourceGroup, '--revision', $revision) | Out-Null
      }
      Write-Host "Restarted $($revisions.Count) active revision(s)." -ForegroundColor Green
    }
  } else {
    Write-Host "Restart the API so it loads the new values (az containerapp revision restart)." -ForegroundColor Yellow
  }
}

Write-Host "`nIf the SQL admin login or password changed, run 'Test and deploy' for $Environment to apply it to the SQL server." -ForegroundColor DarkGray
