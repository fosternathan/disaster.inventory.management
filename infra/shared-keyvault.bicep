// A Key Vault shared by the apps that send mail with the same account (DIMS, Lodging Ops). Deploy it once, into its own
// resource group, then point each app at it:
//   - DIMS: pass its address as `emailKeyVaultUri` to main.bicep (the `vaultUri` output below).
//   - Lodging Ops: set its KeyVault__Uri to the same address.
// Each app's API managed identity must be listed in `secretReaderPrincipalIds` (re-run this template after an app is first deployed,
// since its identity does not exist before then). The template creates no secret values; set them with scripts/Set-AppSecrets.ps1
// (Email--SmtpHost, Email--SmtpPort, Email--SmtpUsername, Email--SmtpPassword) so they never appear in code or deployment history.
targetScope = 'resourceGroup'

param location string = resourceGroup().location

@description('Vault name (3 to 24 letters, digits and hyphens, globally unique).')
@minLength(3)
@maxLength(24)
param vaultName string = take('kv-arc-shared-${uniqueString(resourceGroup().id)}', 24)

@description('Object ids of the API managed identities (and the pipeline identity) that read secrets.')
param secretReaderPrincipalIds array = []

@description('Object ids of people or groups that read and set secrets.')
param secretOfficerPrincipalIds array = []

var tags = { app: 'arc-shared', purpose: 'shared-secrets' }

resource vault 'Microsoft.KeyVault/vaults@2023-07-01' = {
  name: vaultName
  location: location
  tags: tags
  properties: {
    tenantId: subscription().tenantId
    sku: { family: 'A', name: 'standard' }
    enableRbacAuthorization: true
    enableSoftDelete: true
    softDeleteRetentionInDays: 90
    enablePurgeProtection: true
    publicNetworkAccess: 'Enabled'
  }
}

// Key Vault Secrets User: read secret values
resource readers 'Microsoft.Authorization/roleAssignments@2022-04-01' = [for principalId in secretReaderPrincipalIds: {
  name: guid(vault.id, principalId, 'kv-secrets-user')
  scope: vault
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', '4633458b-17de-408a-b874-0445c86b69e6')
    principalId: principalId
    principalType: 'ServicePrincipal'
  }
}]

// Key Vault Secrets Officer: read, set and delete secret values
resource officers 'Microsoft.Authorization/roleAssignments@2022-04-01' = [for principalId in secretOfficerPrincipalIds: {
  name: guid(vault.id, principalId, 'kv-secrets-officer')
  scope: vault
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', 'b86a8fe4-44ce-4948-aee5-eccb2c155cd7')
    principalId: principalId
  }
}]

output vaultName string = vault.name
output vaultUri string = vault.properties.vaultUri
