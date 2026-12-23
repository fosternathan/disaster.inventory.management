@description('Azure region for the resources.')
param location string = resourceGroup().location

@description('Short, globally unique prefix used in resource names. Use lowercase letters and numbers only.')
@minLength(3)
@maxLength(12)
param namePrefix string

@description('Container image for the API, such as ghcr.io/OWNER/disaster.inventory.management:api-<sha>. Defaults to a Microsoft quickstart placeholder so infrastructure can be provisioned before the API exists.')
param apiImage string = 'mcr.microsoft.com/k8se/quickstart:latest'

@description('Optional registry server for a private image, for example ghcr.io. Leave blank for a public image.')
param registryServer string = ''

@description('Username for the private container registry. Leave blank for a public image.')
param registryUsername string = ''

@secure()
@description('Password or token for the private container registry. Leave blank for a public image.')
param registryPassword string = ''

@description('SQL Server administrator login. A password is required by Azure SQL even though app data uses a separate database.')
param sqlAdminLogin string

@secure()
param sqlAdminPassword string

@description('Frontend origin allowed to call the API. Set after the first deployment to the Static Web App hostname.')
param frontendOrigin string = 'https://localhost'

@allowed([
  'Test'
  'Production'
])
@description('Application environment. Automatic sample data is only permitted when this is Test.')
param deploymentEnvironment string = 'Test'

@description('Seed a fresh Test database with sample data after migrations. Ignored in Production.')
param seedSampleData bool = true

@description('Entra tenant id users sign in with (infra/entra outputs tenant_id). Blank leaves Entra sign-in off, which the API refuses to start with outside local development.')
param azureAdTenantId string = ''

@description('Client id of the API app registration (infra/entra outputs api_client_id).')
param azureAdClientId string = ''

@description('Audience of the API app registration, api://<client id> (infra/entra outputs api_audience).')
param azureAdAudience string = ''

@description('Email address made an active Admin user on every API startup, so a fresh environment always has an administrator. Blank keeps the API built-in address; set it to the first administrator of the target tenant.')
param bootstrapAdminEmail string = ''

@description('Mailbox that outbound mail (sign-in codes, invitations) is sent from. Must be an address the SMTP account may send as. Seeded into the EmailFrom setting on API startup when that setting is blank.')
param emailFromAddress string = ''


@description('Optional resource tags.')
param tags object = {}

@minValue(30)
@maxValue(730)
@description('Days to keep logs and Application Insights telemetry in the Log Analytics workspace.')
param logRetentionDays int = deploymentEnvironment == 'Production' ? 90 : 30

@description('Daily ingestion cap for the Log Analytics workspace in GB (-1 = no cap). Keeps a noisy Test environment from running up cost.')
param logDailyQuotaGb int = deploymentEnvironment == 'Production' ? -1 : 1

@description('Optional. Address of another Key Vault (for example the Lodging Ops one) to read the Email-- secrets from instead of this environment\'s own vault, so both apps send mail with the same account. Blank reads this environment\'s vault. Whoever manages that vault must give this API\'s managed identity the Key Vault Secrets User role on it (see docs/deployment.md); the template cannot, because the vault is outside this deployment.')
param emailKeyVaultUri string = ''

@description('Object ids of identities that can read the Key Vault secrets: the pipeline identity (the GitHub OIDC app registration) that deploys the app and the Power BI reports.')
param keyVaultSecretReaderPrincipalIds array = []

@description('Object ids of people or groups that can read and set the Key Vault secrets (for example to set the Power BI SQL password, or read it to troubleshoot).')
param keyVaultSecretOfficerPrincipalIds array = []

@description('Email address that receives availability, performance and budget alerts. Pass an empty string to skip creating alerts and the budget.')
param alertEmail string = 'nathan.foster@bluegrassdevgroup.com'

@minValue(1)
@description('Monthly budget in USD for this resource group. An email is sent when actual or forecasted spend passes it.')
param monthlyBudgetUsd int = 10

@description('Start of the budget period; must be the first day of a month. Azure rejects changing it on an existing budget, so keep it fixed (a utcNow default broke deploys when the month rolled over).')
param budgetStartDate string = '2026-12-01'

@description('Average API response time (ms) over 15 minutes above which a performance alert fires.')
param apiResponseTimeThresholdMs int = 3000

@description('Average browser page load time (ms) over 15 minutes above which a performance alert fires.')
param pageLoadTimeThresholdMs int = 5000

@description('Optional custom domain for the Static Web App, for example test.dims.example.org. Blank keeps the default hostname.')
param staticWebAppCustomDomain string = ''

@description('Name of the Azure DNS zone that holds the custom domain, for example example.org. Only used with staticWebAppCustomDomain: when set, the CNAME record and the domain binding are created here. Blank when DNS is hosted elsewhere.')
param dnsZoneName string = ''

@description('Bind staticWebAppCustomDomain to the Static Web App. Set it to true once the CNAME (see the customDomainCnameTarget output) exists at your DNS host, because validation fails until the record resolves. Ignored when dnsZoneName is set (that path creates the record and the binding together).')
param bindStaticWebAppCustomDomain bool = false

@description('Resource group of the Azure DNS zone named by dnsZoneName (the zone can be in another resource group of the same subscription).')
param dnsZoneResourceGroup string = ''

// SQL server and Static Web App names are globally unique in Azure. Suffix
// these names with a deterministic per-resource-group value so a fresh
// deployment does not depend on the caller guessing an unused name.
var deploymentSuffix = uniqueString(subscription().id, resourceGroup().id)
var sqlServerName = '${namePrefix}-${deploymentSuffix}-sql'
// The old name is kept on purpose: a new name would deploy an empty database beside the one that holds the data.
var databaseName = 'TimsDb'
var keyVaultName = take('kv-${namePrefix}-${deploymentSuffix}', 24)
var storageName = take(toLower(replace('${namePrefix}${uniqueString(resourceGroup().id)}', '-', '')), 24)
var containerEnvironmentName = '${namePrefix}-env'
var apiName = '${namePrefix}-api'
var staticWebAppName = '${namePrefix}-${deploymentSuffix}-web'
// Monitoring: one Log Analytics workspace per environment (each environment deploys with its own
// namePrefix/resource group), with a separate workspace-based Application Insights component per app.
var logAnalyticsName = '${namePrefix}-logs'
var apiAppInsightsName = '${namePrefix}-api-ai'
var webAppInsightsName = '${namePrefix}-web-ai'
// Every resource is tagged with its environment and app so cost and telemetry can be filtered by either.
var commonTags = union(tags, {
  environment: deploymentEnvironment
  application: 'dims'
})
var sqlConnectionString ='Server=tcp:${sqlServerName}.database.windows.net,1433;Initial Catalog=${databaseName};Persist Security Info=False;User ID=${sqlAdminLogin};Password=${sqlAdminPassword};MultipleActiveResultSets=False;Encrypt=True;TrustServerCertificate=False;Connection Timeout=30;'

resource logAnalytics 'Microsoft.OperationalInsights/workspaces@2023-09-01' = {
  name: logAnalyticsName
  location: location
  tags: commonTags
  properties: {
    sku: {
      name: 'PerGB2018'
    }
    retentionInDays: logRetentionDays
    workspaceCapping: {
      dailyQuotaGb: logDailyQuotaGb
    }
  }
}

// API: server-side requests, SQL/HTTP dependencies, exceptions and ILogger logs (Azure Monitor OpenTelemetry distro).
resource apiAppInsights 'Microsoft.Insights/components@2020-02-02' = {
  name: apiAppInsightsName
  location: location
  kind: 'web'
  tags: union(commonTags, { component: 'api' })
  properties: {
    Application_Type: 'web'
    WorkspaceResourceId: logAnalytics.id
    IngestionMode: 'LogAnalytics'
    RetentionInDays: logRetentionDays
  }
}

// Web: browser page views, client exceptions, and fetch/XHR calls to the API (correlated with the API's requests).
resource webAppInsights 'Microsoft.Insights/components@2020-02-02' = {
  name: webAppInsightsName
  location: location
  kind: 'web'
  tags: union(commonTags, { component: 'web' })
  properties: {
    Application_Type: 'web'
    WorkspaceResourceId: logAnalytics.id
    IngestionMode: 'LogAnalytics'
    RetentionInDays: logRetentionDays
  }
}

resource sqlServer 'Microsoft.Sql/servers@2023-08-01' = {
  name: sqlServerName
  location: location
  tags: commonTags
  properties: {
    administratorLogin: sqlAdminLogin
    administratorLoginPassword: sqlAdminPassword
    publicNetworkAccess: 'Enabled'
    minimalTlsVersion: '1.2'
  }
}

resource sqlFirewall 'Microsoft.Sql/servers/firewallRules@2023-08-01' = {
  parent: sqlServer
  name: 'AllowAzureServices'
  properties: {
    startIpAddress: '0.0.0.0'
    endIpAddress: '0.0.0.0'
  }
}

resource sqlDatabase 'Microsoft.Sql/servers/databases@2023-08-01' = {
  parent: sqlServer
  name: databaseName
  location: location
  tags: commonTags
  sku: {
    name: 'GP_S_Gen5_2'
    tier: 'GeneralPurpose'
    family: 'Gen5'
    capacity: 2
  }
  properties: {
    maxSizeBytes: 34359738368
    minCapacity: json('0.5') // Bicep has no decimal literals
    requestedBackupStorageRedundancy: 'Local'
    useFreeLimit: true
    freeLimitExhaustionBehavior: 'BillOverUsage'
  }
  dependsOn: [
    sqlFirewall
  ]
}

// Holds the environment's credentials: the email secrets the API reads and the SQL admin login and password. The template creates no secret values: scripts/Set-AppSecrets.ps1 creates them
// (with a placeholder) and sets them, so they never appear in code or deployment history.
resource keyVault 'Microsoft.KeyVault/vaults@2023-07-01' = {
  name: keyVaultName
  location: location
  tags: commonTags
  properties: {
    tenantId: subscription().tenantId
    sku: {
      family: 'A'
      name: 'standard'
    }
    enableRbacAuthorization: true
    enableSoftDelete: true
    softDeleteRetentionInDays: 90
    // Deleted secrets cannot be purged during the retention period, even by an administrator. Cannot be turned off once set.
    enablePurgeProtection: true
    publicNetworkAccess: 'Enabled'
  }
}

// Key Vault Secrets User: read secret values
resource kvReaders 'Microsoft.Authorization/roleAssignments@2022-04-01' = [for principalId in keyVaultSecretReaderPrincipalIds: {
  name: guid(keyVault.id, principalId, 'kv-secrets-user')
  scope: keyVault
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', '4633458b-17de-408a-b874-0445c86b69e6')
    principalId: principalId
  }
}]

// The API reads its credentials (Email-- secrets) with its managed identity.
resource kvApiReader 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(keyVault.id, api.id, 'kv-secrets-user-api')
  scope: keyVault
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', '4633458b-17de-408a-b874-0445c86b69e6')
    principalId: api.identity.principalId
    principalType: 'ServicePrincipal'
  }
}

// Key Vault Secrets Officer: read, set and delete secret values
resource kvOfficers 'Microsoft.Authorization/roleAssignments@2022-04-01' = [for principalId in keyVaultSecretOfficerPrincipalIds: {
  name: guid(keyVault.id, principalId, 'kv-secrets-officer')
  scope: keyVault
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', 'b86a8fe4-44ce-4948-aee5-eccb2c155cd7')
    principalId: principalId
  }
}]

resource storage 'Microsoft.Storage/storageAccounts@2023-05-01' = {
  name: storageName
  location: location
  tags: commonTags
  sku: {
    name: 'Standard_LRS'
  }
  kind: 'StorageV2'
  properties: {
    accessTier: 'Hot'
    allowBlobPublicAccess: false
    minimumTlsVersion: 'TLS1_2'
    supportsHttpsTrafficOnly: true
    // The API reaches blobs with its managed identity (Storage Blob Data Contributor), so account keys and SAS tokens signed
    // with them are not needed and are switched off; only Entra-authorised requests work. Nothing else in the repo uses the key.
    allowSharedKeyAccess: false
    defaultToOAuthAuthentication: true
    allowCrossTenantReplication: false
  }
}

resource blobServices 'Microsoft.Storage/storageAccounts/blobServices@2023-05-01' = {
  parent: storage
  name: 'default'
  properties: {
    // Deleted or overwritten documents (and deleted containers) can be recovered for 14 days.
    deleteRetentionPolicy: {
      enabled: true
      days: 14
    }
    containerDeleteRetentionPolicy: {
      enabled: true
      days: 14
    }
  }
}

resource documentsContainer 'Microsoft.Storage/storageAccounts/blobServices/containers@2023-05-01' = {
  parent: blobServices
  name: 'documents'
  properties: {
    publicAccess: 'None'
  }
}

// Key ring for ASP.NET Core Data Protection, which encrypts any secret setting stored in the database (none today; credentials
// are in Key Vault). Kept in blob storage, away from the database, and reached with the API's managed identity.
resource dataProtectionContainer 'Microsoft.Storage/storageAccounts/blobServices/containers@2023-05-01' = {
  parent: blobServices
  name: 'dataprotection'
  properties: {
    publicAccess: 'None'
  }
}

resource containerEnvironment 'Microsoft.App/managedEnvironments@2024-03-01' = {
  name: containerEnvironmentName
  location: location
  tags: commonTags
  properties: {
    // Container console/system logs (startup, crashes, revision events) go to the same workspace as App Insights.
    appLogsConfiguration: {
      destination: 'log-analytics'
      logAnalyticsConfiguration: {
        customerId: logAnalytics.properties.customerId
        sharedKey: logAnalytics.listKeys().primarySharedKey
      }
    }
    workloadProfiles: [
      {
        name: 'Consumption'
        workloadProfileType: 'Consumption'
      }
    ]
  }
}

resource api 'Microsoft.App/containerApps@2024-03-01' = {
  name: apiName
  location: location
  tags: commonTags
  // The API reads and writes its Data Protection key ring in this container at startup.
  dependsOn: [
    dataProtectionContainer
  ]
  identity: {
    type: 'SystemAssigned'
  }
  properties: {
    managedEnvironmentId: containerEnvironment.id
    configuration: {
      activeRevisionsMode: 'Single'
      secrets: concat(
        [
          {
            name: 'sql-connection'
            value: sqlConnectionString
          }
          {
            name: 'appinsights-connection'
            value: apiAppInsights.properties.ConnectionString
          }
        ],
        empty(registryPassword) ? [] : [
          {
            name: 'registry-password'
            value: registryPassword
          }
        ]
      )
      registries: empty(registryServer) ? [] : [
        {
          server: registryServer
          username: registryUsername
          passwordSecretRef: 'registry-password'
        }
      ]
      ingress: {
        external: true
        targetPort: 8080
        transport: 'auto'
        allowInsecure: false
      }
    }
    template: {
      scale: {
        minReplicas: 0
        maxReplicas: 1
        rules: [
          {
            name: 'http-scale'
            http: {
              metadata: {
                concurrentRequests: '30'
              }
            }
          }
        ]
      }
      containers: [
        {
          name: 'api'
          image: apiImage
          resources: {
            cpu: json('0.5') // Bicep has no decimal literals
            memory: '1Gi'
          }
          env: [
            {
              name: 'ASPNETCORE_ENVIRONMENT'
              value: deploymentEnvironment
            }
            {
              name: 'ConnectionStrings__DimsDb'
              secretRef: 'sql-connection'
            }
            {
              name: 'Database__ApplyMigrationsOnStartup'
              value: 'true'
            }
            {
              name: 'Database__SeedSampleData'
              value: string(deploymentEnvironment == 'Test' && seedSampleData)
            }
            {
              name: 'Storage__Provider'
              value: 'AzureBlob'
            }
            {
              name: 'Storage__BlobServiceUri'
              value: storage.properties.primaryEndpoints.blob
            }
            {
              name: 'Storage__ContainerName'
              value: documentsContainer.name
            }
            {
              // Only requests addressed to the API's own hostname are served (the ingress hostname is <app>.<environment domain>).
              name: 'AllowedHosts'
              value: '${apiName}.${containerEnvironment.properties.defaultDomain}'
            }
            {
              name: 'Cors__AllowedOrigins__0'
              value: frontendOrigin
            }
            {
              // Entra sign-in: the API validates tokens for this app registration (created by infra/entra).
              name: 'AzureAd__Instance'
              value: environment().authentication.loginEndpoint
            }
            {
              name: 'AzureAd__TenantId'
              value: azureAdTenantId
            }
            {
              name: 'AzureAd__ClientId'
              value: azureAdClientId
            }
            {
              name: 'AzureAd__Audience'
              value: azureAdAudience
            }
            {
              // Made an active Admin user on startup; blank keeps the API's built-in address.
              name: 'Auth__BootstrapAdminEmail'
              value: bootstrapAdminEmail
            }
            {
              // Sender for outbound mail; seeded into the EmailFrom setting when that is blank.
              name: 'Email__FromAddress'
              value: emailFromAddress
            }
            {
              // Read by the Azure Monitor OpenTelemetry distro (see api/Dims.Api/Telemetry).
              name: 'APPLICATIONINSIGHTS_CONNECTION_STRING'
              secretRef: 'appinsights-connection'
            }
            {
              // The API loads its credentials from this vault at startup (see api/Dims.Api/Services/KeyVaultSecretLoader.cs).
              name: 'KeyVault__Uri'
              value: empty(emailKeyVaultUri) ? keyVault.properties.vaultUri : emailKeyVaultUri
            }
          ]
        }
      ]
    }
  }
}

resource blobRole 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(storage.id, api.id, 'blob-data-contributor')
  scope: storage
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', 'ba92f5b4-2d11-453d-a403-e96b0029c9fe')
    principalId: api.identity.principalId
    principalType: 'ServicePrincipal'
  }
}

resource staticWebApp 'Microsoft.Web/staticSites@2022-09-01' = {
  name: staticWebAppName
  location: 'eastus2'
  tags: commonTags
  sku: {
    name: 'Free'
    tier: 'Free'
  }
  properties: {}
}

// Custom domain for the Static Web App (for example test.dims.example.org). Two steps, both in this template:
//  1. When the zone is in Azure DNS (dnsZoneName set), the CNAME record is created in the zone and the domain is bound in the same run.
//  2. When DNS is elsewhere, create "<record> CNAME <customDomainCnameTarget>" at that DNS host first, then deploy with
//     bindStaticWebAppCustomDomain=true to bind the domain (CNAME validation needs the record to resolve).
var customDomainInAzureDns = !empty(staticWebAppCustomDomain) && !empty(dnsZoneName)
var customDomainBound = !empty(staticWebAppCustomDomain) && (customDomainInAzureDns || bindStaticWebAppCustomDomain)
var customDomainRecordName = replace(staticWebAppCustomDomain, '.${dnsZoneName}', '')

module customDomainCname 'modules/dns-cname.bicep' = if (customDomainInAzureDns) {
  name: 'static-web-app-custom-domain-cname'
  scope: resourceGroup(dnsZoneResourceGroup)
  params: {
    dnsZoneName: dnsZoneName
    recordName: customDomainRecordName
    targetHostname: staticWebApp.properties.defaultHostname
  }
}

resource staticWebAppDomain 'Microsoft.Web/staticSites/customDomains@2022-09-01' = if (customDomainBound) {
  parent: staticWebApp
  name: staticWebAppCustomDomain
  properties: {
    validationMethod: 'cname-delegation'
  }
  dependsOn: customDomainInAzureDns ? [
    customDomainCname
  ] : []
}

// ---------------------------------------------------------------------------------------------------------------------
// Alerts and budget. All are skipped when `alertEmail` is blank. Scale-to-zero (API) and auto-pause (SQL) are normal,
// so "down" is detected from failures, crashes and Azure Resource Health rather than from idle/zero metrics.
// ---------------------------------------------------------------------------------------------------------------------
var alertsEnabled = !empty(alertEmail)

resource alertActionGroup 'Microsoft.Insights/actionGroups@2023-01-01' = if (alertsEnabled) {
  name: '${namePrefix}-alerts'
  location: 'global'
  tags: commonTags
  properties: {
    groupShortName: take('${namePrefix}alert', 12)
    enabled: true
    emailReceivers: [
      {
        name: 'alert-email'
        emailAddress: alertEmail
        useCommonAlertSchema: true
      }
    ]
  }
}

// Availability: Azure Resource Health reports any resource in the group (SQL, Container App, Storage, Static Web App,
// Key Vault) as Unavailable or Degraded.
resource resourceHealthAlert 'Microsoft.Insights/activityLogAlerts@2020-10-01' = if (alertsEnabled) {
  name: '${namePrefix}-resource-health'
  location: 'global'
  tags: commonTags
  properties: {
    description: 'A resource in the resource group is unavailable or degraded according to Azure Resource Health.'
    enabled: true
    scopes: [
      resourceGroup().id
    ]
    condition: {
      allOf: [
        {
          field: 'category'
          equals: 'ResourceHealth'
        }
        {
          anyOf: [
            {
              field: 'properties.currentHealthStatus'
              equals: 'Unavailable'
            }
            {
              field: 'properties.currentHealthStatus'
              equals: 'Degraded'
            }
          ]
        }
      ]
    }
    actions: {
      actionGroups: [
        {
          actionGroupId: alertActionGroup.id
        }
      ]
    }
  }
}

// Availability: the API is returning server errors.
resource apiErrorsAlert 'Microsoft.Insights/metricAlerts@2018-03-01' = if (alertsEnabled) {
  name: '${namePrefix}-api-5xx'
  location: 'global'
  tags: commonTags
  properties: {
    description: 'The API returned more than 5 server errors (5xx) in 15 minutes.'
    severity: 1
    enabled: true
    scopes: [
      api.id
    ]
    evaluationFrequency: 'PT5M'
    windowSize: 'PT15M'
    criteria: {
      'odata.type': 'Microsoft.Azure.Monitor.SingleResourceMultipleMetricCriteria'
      allOf: [
        {
          criterionType: 'StaticThresholdCriterion'
          name: 'api-5xx'
          metricNamespace: 'Microsoft.App/containerApps'
          metricName: 'Requests'
          dimensions: [
            {
              name: 'statusCodeCategory'
              operator: 'Include'
              values: [
                '5xx'
              ]
            }
          ]
          operator: 'GreaterThan'
          threshold: 5
          timeAggregation: 'Total'
        }
      ]
    }
    actions: [
      {
        actionGroupId: alertActionGroup.id
      }
    ]
  }
}

// Availability: the API container is crashing and restarting.
resource apiRestartsAlert 'Microsoft.Insights/metricAlerts@2018-03-01' = if (alertsEnabled) {
  name: '${namePrefix}-api-restarts'
  location: 'global'
  tags: commonTags
  properties: {
    description: 'The API container restarted more than 3 times in 15 minutes.'
    severity: 1
    enabled: true
    scopes: [
      api.id
    ]
    evaluationFrequency: 'PT5M'
    windowSize: 'PT15M'
    criteria: {
      'odata.type': 'Microsoft.Azure.Monitor.SingleResourceMultipleMetricCriteria'
      allOf: [
        {
          criterionType: 'StaticThresholdCriterion'
          name: 'api-restarts'
          metricNamespace: 'Microsoft.App/containerApps'
          metricName: 'RestartCount'
          operator: 'GreaterThan'
          threshold: 3
          timeAggregation: 'Total'
        }
      ]
    }
    actions: [
      {
        actionGroupId: alertActionGroup.id
      }
    ]
  }
}

// Availability: the API cannot connect to the database. Auto-pause resume delays are not counted as failures.
resource sqlConnectionsAlert 'Microsoft.Insights/metricAlerts@2018-03-01' = if (alertsEnabled) {
  name: '${namePrefix}-sql-connection-failed'
  location: 'global'
  tags: commonTags
  properties: {
    description: 'More than 5 failed SQL connections in 15 minutes.'
    severity: 1
    enabled: true
    scopes: [
      sqlDatabase.id
    ]
    evaluationFrequency: 'PT5M'
    windowSize: 'PT15M'
    criteria: {
      'odata.type': 'Microsoft.Azure.Monitor.SingleResourceMultipleMetricCriteria'
      allOf: [
        {
          criterionType: 'StaticThresholdCriterion'
          name: 'sql-connection-failed'
          metricNamespace: 'Microsoft.Sql/servers/databases'
          metricName: 'connection_failed'
          operator: 'GreaterThan'
          threshold: 5
          timeAggregation: 'Total'
        }
      ]
    }
    actions: [
      {
        actionGroupId: alertActionGroup.id
      }
    ]
  }
}

// Availability: Blob Storage (documents) availability dropping.
resource storageAvailabilityAlert 'Microsoft.Insights/metricAlerts@2018-03-01' = if (alertsEnabled) {
  name: '${namePrefix}-storage-availability'
  location: 'global'
  tags: commonTags
  properties: {
    description: 'Blob Storage availability fell below 99% over 15 minutes.'
    severity: 1
    enabled: true
    scopes: [
      '${storage.id}/blobServices/default'
    ]
    evaluationFrequency: 'PT5M'
    windowSize: 'PT15M'
    criteria: {
      'odata.type': 'Microsoft.Azure.Monitor.SingleResourceMultipleMetricCriteria'
      allOf: [
        {
          criterionType: 'StaticThresholdCriterion'
          name: 'storage-availability'
          metricNamespace: 'Microsoft.Storage/storageAccounts/blobServices'
          metricName: 'Availability'
          operator: 'LessThan'
          threshold: 99
          timeAggregation: 'Average'
        }
      ]
    }
    actions: [
      {
        actionGroupId: alertActionGroup.id
      }
    ]
  }
}

// Performance: slow API responses (from Application Insights request telemetry).
resource apiSlowAlert 'Microsoft.Insights/metricAlerts@2018-03-01' = if (alertsEnabled) {
  name: '${namePrefix}-api-slow-responses'
  location: 'global'
  tags: commonTags
  properties: {
    description: 'Average API response time was above ${apiResponseTimeThresholdMs} ms over 15 minutes.'
    severity: 2
    enabled: true
    scopes: [
      apiAppInsights.id
    ]
    evaluationFrequency: 'PT5M'
    windowSize: 'PT15M'
    criteria: {
      'odata.type': 'Microsoft.Azure.Monitor.SingleResourceMultipleMetricCriteria'
      allOf: [
        {
          criterionType: 'StaticThresholdCriterion'
          name: 'api-response-time'
          metricNamespace: 'microsoft.insights/components'
          metricName: 'requests/duration'
          operator: 'GreaterThan'
          threshold: apiResponseTimeThresholdMs
          timeAggregation: 'Average'
        }
      ]
    }
    actions: [
      {
        actionGroupId: alertActionGroup.id
      }
    ]
  }
}

// Performance: slow page loads in the browser (from the web Application Insights browser SDK).
resource pageLoadSlowAlert 'Microsoft.Insights/metricAlerts@2018-03-01' = if (alertsEnabled) {
  name: '${namePrefix}-web-slow-page-loads'
  location: 'global'
  tags: commonTags
  properties: {
    description: 'Average browser page load time was above ${pageLoadTimeThresholdMs} ms over 15 minutes.'
    severity: 3
    enabled: true
    scopes: [
      webAppInsights.id
    ]
    evaluationFrequency: 'PT5M'
    windowSize: 'PT15M'
    criteria: {
      'odata.type': 'Microsoft.Azure.Monitor.SingleResourceMultipleMetricCriteria'
      allOf: [
        {
          criterionType: 'StaticThresholdCriterion'
          name: 'page-load-time'
          metricNamespace: 'microsoft.insights/components'
          metricName: 'browserTimings/totalDuration'
          operator: 'GreaterThan'
          threshold: pageLoadTimeThresholdMs
          timeAggregation: 'Average'
        }
      ]
    }
    actions: [
      {
        actionGroupId: alertActionGroup.id
      }
    ]
  }
}

// Performance: the database is under sustained CPU pressure.
resource sqlCpuAlert 'Microsoft.Insights/metricAlerts@2018-03-01' = if (alertsEnabled) {
  name: '${namePrefix}-sql-high-cpu'
  location: 'global'
  tags: commonTags
  properties: {
    description: 'Average SQL CPU was above 80% over 15 minutes.'
    severity: 2
    enabled: true
    scopes: [
      sqlDatabase.id
    ]
    evaluationFrequency: 'PT5M'
    windowSize: 'PT15M'
    criteria: {
      'odata.type': 'Microsoft.Azure.Monitor.SingleResourceMultipleMetricCriteria'
      allOf: [
        {
          criterionType: 'StaticThresholdCriterion'
          name: 'sql-cpu'
          metricNamespace: 'Microsoft.Sql/servers/databases'
          metricName: 'cpu_percent'
          operator: 'GreaterThan'
          threshold: 80
          timeAggregation: 'Average'
        }
      ]
    }
    actions: [
      {
        actionGroupId: alertActionGroup.id
      }
    ]
  }
}

// Performance: the API container is close to its 1 GiB memory limit (restarts follow when it is exceeded).
resource apiMemoryAlert 'Microsoft.Insights/metricAlerts@2018-03-01' = if (alertsEnabled) {
  name: '${namePrefix}-api-high-memory'
  location: 'global'
  tags: commonTags
  properties: {
    description: 'API memory working set was above 85% of its 1 GiB limit over 15 minutes.'
    severity: 2
    enabled: true
    scopes: [
      api.id
    ]
    evaluationFrequency: 'PT5M'
    windowSize: 'PT15M'
    criteria: {
      'odata.type': 'Microsoft.Azure.Monitor.SingleResourceMultipleMetricCriteria'
      allOf: [
        {
          criterionType: 'StaticThresholdCriterion'
          name: 'api-memory'
          metricNamespace: 'Microsoft.App/containerApps'
          metricName: 'WorkingSetBytes'
          operator: 'GreaterThan'
          threshold: 912680550 // 85% of 1 GiB
          timeAggregation: 'Average'
        }
      ]
    }
    actions: [
      {
        actionGroupId: alertActionGroup.id
      }
    ]
  }
}

// Cost: monthly budget for this resource group. Azure budgets alert but cannot stop spending.
resource monthlyBudget 'Microsoft.Consumption/budgets@2023-05-01' = if (alertsEnabled) {
  name: '${namePrefix}-monthly-budget'
  properties: {
    category: 'Cost'
    amount: monthlyBudgetUsd
    timeGrain: 'Monthly'
    timePeriod: {
      startDate: budgetStartDate
    }
    notifications: {
      actual80: {
        enabled: true
        operator: 'GreaterThanOrEqualTo'
        threshold: 80
        thresholdType: 'Actual'
        contactEmails: [
          alertEmail
        ]
      }
      actual100: {
        enabled: true
        operator: 'GreaterThanOrEqualTo'
        threshold: 100
        thresholdType: 'Actual'
        contactEmails: [
          alertEmail
        ]
      }
      forecast100: {
        enabled: true
        operator: 'GreaterThanOrEqualTo'
        threshold: 100
        thresholdType: 'Forecasted'
        contactEmails: [
          alertEmail
        ]
      }
    }
  }
}

output apiUrl string = 'https://${api.properties.configuration.ingress.fqdn}'
output apiPrincipalId string = api.identity.principalId
output staticWebAppName string = staticWebApp.name
output staticWebAppHostname string = staticWebApp.properties.defaultHostname
// The CNAME target for a custom domain: create "<record> CNAME <this value>" at your DNS host when DNS is not an Azure DNS zone.
output customDomainCnameTarget string = staticWebApp.properties.defaultHostname
output storageAccountName string = storage.name
output keyVaultName string = keyVault.name
output sqlServerName string = sqlServer.name
output sqlDatabaseName string = sqlDatabase.name
output logAnalyticsWorkspaceName string = logAnalytics.name
output apiAppInsightsName string = apiAppInsights.name
output webAppInsightsName string = webAppInsights.name
// Not a secret: the browser SDK ships it to every visitor. The pipeline passes it to the frontend build.
output webAppInsightsConnectionString string = webAppInsights.properties.ConnectionString
