<#
.SYNOPSIS
  Copies the four Email-- secrets from one Key Vault to another (for example Lodging Ops' vault to the shared vault).
.DESCRIPTION
  Values pass straight from `az keyvault secret show` to `az keyvault secret set`; they are never printed or written to disk.
  Needs `az login` with Key Vault Secrets User (or better) on the source and Key Vault Secrets Officer on the target.
.EXAMPLE
  ./scripts/Copy-MailSecrets.ps1 -SourceVault <lodging ops vault name> -TargetVault <shared vault name>
#>
param(
  [Parameter(Mandatory)][string]$SourceVault,
  [Parameter(Mandatory)][string]$TargetVault,
  [string]$Subscription
)
$ErrorActionPreference = 'Stop'
$sub = if ($Subscription) { @('--subscription', $Subscription) } else { @() }
foreach ($name in 'Email--SmtpHost', 'Email--SmtpPort', 'Email--SmtpUsername', 'Email--SmtpPassword') {
  $value = az keyvault secret show --vault-name $SourceVault --name $name --query value -o tsv @sub
  if ($LASTEXITCODE -ne 0 -or [string]::IsNullOrEmpty($value)) { throw "Could not read $name from $SourceVault." }
  az keyvault secret set --vault-name $TargetVault --name $name --value $value --output none @sub
  if ($LASTEXITCODE -ne 0) { throw "Could not write $name to $TargetVault." }
  $value = $null
  Write-Host "Copied $name"
}
