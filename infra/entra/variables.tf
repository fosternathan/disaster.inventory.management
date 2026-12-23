variable "tenant_id" {
  description = "Entra tenant the apps are created in. Leave null to use the tenant of the signed-in Azure CLI session."
  type        = string
  default     = null
}

variable "name_suffix" {
  description = "Appended to both app display names so each environment gets its own registrations (for example \"_test\")."
  type        = string
  default     = ""
}

variable "api_name" {
  type    = string
  default = "dims_api"
}

variable "ui_name" {
  type    = string
  default = "dims_ui"
}

variable "web_urls" {
  description = "Deployed web origins allowed as SPA redirect URIs, for example [\"https://my-web.azurestaticapps.net\"]."
  type        = list(string)
  default     = []

  validation {
    condition     = alltrue([for u in var.web_urls : can(regex("^https://[^/]+$", u))])
    error_message = "Each web URL must be an https origin with no path or trailing slash."
  }
}

variable "include_localhost" {
  description = "Also allow http://localhost:5173 as a redirect URI, for local development against this registration."
  type        = bool
  default     = false
}
