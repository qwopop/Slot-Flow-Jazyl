# Database backups: CloudNativePG (barman-cloud) streams WAL continuously and takes a daily base backup into this
# container. Versioning plus soft delete protect against an accidental or malicious delete.
resource "azurerm_storage_account" "backup" {
  name                            = "stslotflowbk${substr(md5(data.azurerm_client_config.current.subscription_id), 0, 6)}"
  resource_group_name             = azurerm_resource_group.main.name
  location                        = azurerm_resource_group.main.location
  account_tier                    = "Standard"
  account_replication_type        = "LRS"
  min_tls_version                 = "TLS1_2"
  allow_nested_items_to_be_public = false
  shared_access_key_enabled       = false
  tags                            = local.tags
  # Deny by default: CNPG writes from the AKS subnet (service endpoint). Storage IP rules take bare addresses for /32.
  network_rules {
    default_action             = "Deny"
    bypass                     = ["AzureServices"]
    ip_rules                   = [for r in var.admin_ip_ranges : trimsuffix(r, "/32")]
    virtual_network_subnet_ids = [azurerm_subnet.aks.id]
  }
  blob_properties {
    versioning_enabled = true
    delete_retention_policy { days = 14 }
    container_delete_retention_policy { days = 14 }
  }
}

resource "azurerm_storage_container" "backup" {
  name                  = "cnpg"
  storage_account_id    = azurerm_storage_account.backup.id
  container_access_type = "private"
}

resource "azurerm_role_assignment" "backup_writer" {
  scope                = azurerm_storage_account.backup.id
  role_definition_name = "Storage Blob Data Contributor"
  principal_id         = azurerm_user_assigned_identity.db_backup.principal_id
}

# Old base backups and WAL leave after 30 days (CNPG's own retentionPolicy is 14d; this is the safety net).
resource "azurerm_storage_management_policy" "backup" {
  storage_account_id = azurerm_storage_account.backup.id
  rule {
    name    = "expire-old-backups"
    enabled = true
    filters { blob_types = ["blockBlob"] }
    actions {
      base_blob { delete_after_days_since_modification_greater_than = 30 }
      version { delete_after_days_since_creation = 30 }
    }
  }
}
