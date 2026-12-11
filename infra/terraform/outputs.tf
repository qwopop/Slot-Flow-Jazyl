output "resource_group" { value = azurerm_resource_group.main.name }
output "aks_name" { value = azurerm_kubernetes_cluster.main.name }
output "acr_login_server" { value = azurerm_container_registry.main.login_server }
output "key_vault_uri" { value = azurerm_key_vault.main.vault_uri }
output "oidc_issuer_url" { value = azurerm_kubernetes_cluster.main.oidc_issuer_url }
output "external_secrets_client_id" { value = azurerm_user_assigned_identity.external_secrets.client_id }
output "db_backup_client_id" { value = azurerm_user_assigned_identity.db_backup.client_id }
output "backup_container_url" { value = "${azurerm_storage_account.backup.primary_blob_endpoint}${azurerm_storage_container.backup.name}" }
output "github_client_id" {
  value       = azurerm_user_assigned_identity.github.client_id
  description = "GitHub variable AZURE_CLIENT_ID (with AZURE_TENANT_ID, AZURE_SUBSCRIPTION_ID): pushes images and deploys from main."
}
output "github_plan_client_id" {
  value       = azurerm_user_assigned_identity.github_plan.client_id
  description = "GitHub variable AZURE_PLAN_CLIENT_ID: read-only identity for terraform plan on pull requests."
}
