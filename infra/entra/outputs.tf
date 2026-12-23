output "tenant_id" {
  value = data.azuread_client_config.current.tenant_id
}

output "api_client_id" {
  description = "AzureAd__ClientId for the API."
  value       = azuread_application.api.client_id
}

output "api_audience" {
  description = "AzureAd__Audience for the API."
  value       = "api://${azuread_application.api.client_id}"
}

output "api_scope" {
  description = "VITE_ENTRA_API_SCOPE for the web build."
  value       = "api://${azuread_application.api.client_id}/${local.scope_value}"
}

output "ui_client_id" {
  description = "VITE_ENTRA_CLIENT_ID for the web build."
  value       = azuread_application.ui.client_id
}
