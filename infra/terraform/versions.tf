terraform {
  required_version = ">= 1.9"
  required_providers {
    azurerm    = { source = "hashicorp/azurerm", version = "~> 4.20" }
    cloudflare = { source = "cloudflare/cloudflare", version = "~> 5.0" }
  }
  # State in Azure Blob Storage (created by ./bootstrap); the backend locks with a blob lease.
  # terraform init -backend-config=backend.hcl   (backend.hcl = the bootstrap output, not committed)
  backend "azurerm" {}
}

provider "azurerm" {
  features {
    key_vault { purge_soft_delete_on_destroy = false }
  }
  subscription_id = var.subscription_id
  # Shared keys are off on the storage accounts, so the provider must use Entra ID for the storage data plane.
  storage_use_azuread = true
}

# Only used when a Cloudflare zone is configured (domain bought and delegated to Cloudflare).
provider "cloudflare" {
  # The provider rejects an empty token even when no zone is configured; the placeholder is never sent anywhere
  # because every Cloudflare resource is skipped while cloudflare_zone_id is empty.
  api_token = var.cloudflare_api_token != "" ? var.cloudflare_api_token : "unused_until_the_domain_is_bought_000000"
}
