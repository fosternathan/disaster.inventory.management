// A CNAME record in an Azure DNS zone. A module, because the zone can be in another resource group than the caller.
targetScope = 'resourceGroup'

@description('Name of the Azure DNS zone, for example example.org.')
param dnsZoneName string

@description('Record name relative to the zone, for example test.dims.')
param recordName string

@description('Hostname the record points to, for example the Static Web App default hostname.')
param targetHostname string

resource zone 'Microsoft.Network/dnsZones@2018-05-01' existing = {
  name: dnsZoneName
}

resource cname 'Microsoft.Network/dnsZones/CNAME@2018-05-01' = {
  parent: zone
  name: recordName
  properties: {
    TTL: 3600
    CNAMERecord: {
      cname: targetHostname
    }
  }
}
