locals {
  tags     = { project = "slotflow", managed_by = "terraform" }
  operator = coalesce(var.operator_object_id, data.azurerm_client_config.current.object_id)
}

data "azurerm_client_config" "current" {}

resource "azurerm_resource_group" "main" {
  name     = "rg-${var.prefix}"
  location = var.location
  tags     = local.tags
}

# ---------- Network ----------
resource "azurerm_virtual_network" "main" {
  name                = "vnet-${var.prefix}"
  resource_group_name = azurerm_resource_group.main.name
  location            = azurerm_resource_group.main.location
  address_space       = ["10.40.0.0/16"]
  tags                = local.tags
}

resource "azurerm_subnet" "aks" {
  name                 = "snet-aks"
  resource_group_name  = azurerm_resource_group.main.name
  virtual_network_name = azurerm_virtual_network.main.name
  address_prefixes     = ["10.40.0.0/20"]
  # Pods reach Key Vault and the backup account over the Azure backbone, so both can deny the public internet.
  service_endpoints = ["Microsoft.KeyVault", "Microsoft.Storage"]
}

# ---------- Registry ----------
resource "azurerm_container_registry" "main" {
  name                = replace("acr${var.prefix}${substr(md5(data.azurerm_client_config.current.subscription_id), 0, 6)}", "-", "")
  resource_group_name = azurerm_resource_group.main.name
  location            = azurerm_resource_group.main.location
  sku                 = "Basic"
  admin_enabled       = false
  tags                = local.tags
}

# ---------- Cluster ----------
resource "azurerm_kubernetes_cluster" "main" {
  name                      = "aks-${var.prefix}"
  resource_group_name       = azurerm_resource_group.main.name
  location                  = azurerm_resource_group.main.location
  dns_prefix                = var.prefix
  kubernetes_version        = var.kubernetes_version
  sku_tier                  = "Free"
  oidc_issuer_enabled       = true
  workload_identity_enabled = true
  automatic_upgrade_channel = "patch"
  node_os_upgrade_channel   = "NodeImage"
  # Every kubectl call is an Entra ID identity checked by Azure RBAC; no shared admin kubeconfig exists.
  local_account_disabled = true
  tags                   = local.tags

  azure_active_directory_role_based_access_control {
    tenant_id          = data.azurerm_client_config.current.tenant_id
    azure_rbac_enabled = true
  }

  # The API server answers only the admins' IPs (plus the cluster itself). GitHub Actions deploys with
  # `az aks command invoke`, which runs inside the cluster through the Azure Resource Manager API.
  api_server_access_profile {
    authorized_ip_ranges = var.admin_ip_ranges
  }

  default_node_pool {
    name                         = "system"
    vm_size                      = var.node_vm_size
    vnet_subnet_id               = azurerm_subnet.aks.id
    auto_scaling_enabled         = true
    min_count                    = var.node_min
    max_count                    = var.node_max
    os_disk_type                 = "Managed"
    os_disk_size_gb              = 64
    only_critical_addons_enabled = false
    upgrade_settings { max_surge = "1" }
  }

  identity { type = "SystemAssigned" }

  network_profile {
    network_plugin      = "azure"
    network_plugin_mode = "overlay"
    network_policy      = "cilium"
    network_data_plane  = "cilium"
    load_balancer_sku   = "standard"
    pod_cidr            = "10.244.0.0/16"
    service_cidr        = "10.41.0.0/16"
    dns_service_ip      = "10.41.0.10"
  }

  maintenance_window_auto_upgrade {
    frequency   = "Weekly"
    interval    = 1
    duration    = 4
    day_of_week = "Sunday"
    start_time  = "02:00"
    utc_offset  = "+05:00"
  }
}

# Nodes pull images from the registry with their own identity (no image pull secrets).
resource "azurerm_role_assignment" "aks_acr_pull" {
  scope                            = azurerm_container_registry.main.id
  role_definition_name             = "AcrPull"
  principal_id                     = azurerm_kubernetes_cluster.main.kubelet_identity[0].object_id
  skip_service_principal_aad_check = true
}

# People who run kubectl (kubelogin): whoever applies Terraform plus aks_admin_object_ids.
resource "azurerm_role_assignment" "aks_admins" {
  for_each             = toset(concat([local.operator], var.aks_admin_object_ids))
  scope                = azurerm_kubernetes_cluster.main.id
  role_definition_name = "Azure Kubernetes Service RBAC Cluster Admin"
  principal_id         = each.value
}
