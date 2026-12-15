# One-time: the storage account that holds Terraform state for infra/terraform (locking = blob lease).
#   cd infra/terraform/bootstrap && terraform init && terraform apply -var subscription_id=...
terraform {
  required_version = ">= 1.9"
  required_providers {
    azurerm = { source = "hashicorp/azurerm", version = "~> 4.20" }
    random  = { source = "hashicorp/random", version = "~> 3.6" }
  }
}

provider "azurerm" {
  features {}
  # Shared keys are off on the state account, so the provider must use Entra ID for the storage data plane.
  storage_use_azuread = true
  subscription_id     = var.subscription_id
}

variable "subscription_id" { type = string }
variable "location" {
  type    = string
  default = "swedencentral"
}

resource "random_string" "suffix" {
  length  = 6
  upper   = false
  special = false
}

resource "azurerm_resource_group" "state" {
  name     = "rg-slotflow-tfstate"
  location = var.location
}

# Network-open on purpose: GitHub-hosted runners (changing IPs) run `terraform plan` against this state through OIDC.
# Access is identity-only instead: shared keys are off, so every read needs an Entra ID token with a data-plane role
# on this account (Contributor for the admin who ran this; infra/terraform grants the CI identities theirs). See
# docs/infra/SECURITY_SCANNING.md.
#trivy:ignore:AZU-0012
resource "azurerm_storage_account" "state" {
  name                            = "stslotflowtf${random_string.suffix.result}"
  resource_group_name             = azurerm_resource_group.state.name
  location                        = azurerm_resource_group.state.location
  account_tier                    = "Standard"
  account_replication_type        = "LRS"
  min_tls_version                 = "TLS1_2"
  allow_nested_items_to_be_public = false
  shared_access_key_enabled       = false
  default_to_oauth_authentication = true
  blob_properties {
    versioning_enabled = true
    delete_retention_policy { days = 14 }
  }
}

# Whoever runs the bootstrap can read and write state with their Entra ID login.
data "azurerm_client_config" "current" {}

resource "azurerm_role_assignment" "state_admin" {
  scope                = azurerm_storage_account.state.id
  role_definition_name = "Storage Blob Data Contributor"
  principal_id         = data.azurerm_client_config.current.object_id
}

resource "azurerm_storage_container" "state" {
  name                  = "tfstate"
  storage_account_id    = azurerm_storage_account.state.id
  container_access_type = "private"
}

output "state_storage_account_id" {
  value       = azurerm_storage_account.state.id
  description = "Pass to infra/terraform as tfstate_storage_account_id so CI identities can read the state."
}

output "backend_config" {
  value = <<-EOT
    resource_group_name  = "${azurerm_resource_group.state.name}"
    storage_account_name = "${azurerm_storage_account.state.name}"
    container_name       = "${azurerm_storage_container.state.name}"
    key                  = "slotflow.tfstate"
    use_azuread_auth     = true
  EOT
}
