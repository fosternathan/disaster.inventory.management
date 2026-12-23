terraform {
  required_version = ">= 1.6"

  required_providers {
    azuread = {
      source  = "hashicorp/azuread"
      version = "~> 3.0"
    }
  }

  # Remote state in Azure Blob Storage. The storage account, container, key and credentials are passed with
  # -backend-config by the deploy pipeline (see docs/deployment.md), so nothing environment-specific lives here.
  backend "azurerm" {}
}

# Authenticates with the signed-in Azure CLI session (the pipeline's azure/login, or `az login` locally).
provider "azuread" {
  tenant_id = var.tenant_id
}

data "azuread_client_config" "current" {}

locals {
  api_display_name = "${var.api_name}${var.name_suffix}"
  ui_display_name  = "${var.ui_name}${var.name_suffix}"

  # A fixed id for the API scope keeps it stable across applies (and across tenants/re-creations of the app).
  scope_id    = uuidv5("url", "${local.api_display_name}/access_as_user")
  scope_value = "access_as_user"

  # The azuread provider rejects a redirect URI that has no path and no trailing slash, so every origin gets one here
  # (var.web_urls takes plain origins). The web app's MSAL redirectUri must match exactly: window.location.origin + "/".
  redirect_uris = [for u in distinct(concat(var.include_localhost ? ["http://localhost:5173"] : [], var.web_urls)) : "${u}/"]
}

# --- API app: access_as_user scope, v2 tokens, security-group claim ------------------------------------------------

resource "azuread_application" "api" {
  display_name            = local.api_display_name
  sign_in_audience        = "AzureADMyOrg" # this tenant only
  group_membership_claims = ["SecurityGroup"]
  owners                  = [data.azuread_client_config.current.object_id]

  api {
    requested_access_token_version = 2

    oauth2_permission_scope {
      id                         = local.scope_id
      value                      = local.scope_value
      type                       = "User"
      enabled                    = true
      admin_consent_display_name = "Access DIMS"
      admin_consent_description  = "Access the DIMS API on behalf of the signed-in user."
      user_consent_display_name  = "Access DIMS"
      user_consent_description   = "Access the DIMS API on your behalf."
    }
  }

  # The identifier URI contains the app's own client id, so it is set by the separate resource below.
  lifecycle {
    ignore_changes = [identifier_uris]
  }
}

resource "azuread_application_identifier_uri" "api" {
  application_id = azuread_application.api.id
  identifier_uri = "api://${azuread_application.api.client_id}"
}

resource "azuread_service_principal" "api" {
  client_id = azuread_application.api.client_id
  owners    = [data.azuread_client_config.current.object_id]
}

# --- UI app: single-page app that signs users in and calls the API --------------------------------------------------

resource "azuread_application" "ui" {
  display_name     = local.ui_display_name
  sign_in_audience = "AzureADMyOrg"
  owners           = [data.azuread_client_config.current.object_id]

  # Authorization-code + PKCE only; the implicit grant is never enabled.
  single_page_application {
    redirect_uris = local.redirect_uris
  }

  required_resource_access {
    resource_app_id = azuread_application.api.client_id

    resource_access {
      id   = local.scope_id
      type = "Scope"
    }
  }

  # Microsoft Graph, delegated User.Read: lets the app show the signed-in user's profile photo.
  required_resource_access {
    resource_app_id = "00000003-0000-0000-c000-000000000000"

    resource_access {
      id   = "e1fe6dd8-ba31-4d61-89e7-88639da4683d"
      type = "Scope"
    }
  }
}

resource "azuread_service_principal" "ui" {
  client_id = azuread_application.ui.client_id
  owners    = [data.azuread_client_config.current.object_id]
}

# Pre-authorize the UI on the API so users are not prompted for consent.
resource "azuread_application_pre_authorized" "ui_on_api" {
  application_id       = azuread_application.api.id
  authorized_client_id = azuread_application.ui.client_id
  permission_ids       = [local.scope_id]

  depends_on = [azuread_application_identifier_uri.api]
}
