# Workload identities: pods get Azure tokens through the AKS OIDC issuer, so no cloud credentials live in Secrets.

# External Secrets Operator reads application secrets from Key Vault.
resource "azurerm_user_assigned_identity" "external_secrets" {
  name                = "id-${var.prefix}-external-secrets"
  resource_group_name = azurerm_resource_group.main.name
  location            = azurerm_resource_group.main.location
  tags                = local.tags
}

resource "azurerm_federated_identity_credential" "external_secrets" {
  name                = "external-secrets"
  resource_group_name = azurerm_resource_group.main.name
  parent_id           = azurerm_user_assigned_identity.external_secrets.id
  issuer              = azurerm_kubernetes_cluster.main.oidc_issuer_url
  subject             = "system:serviceaccount:external-secrets:external-secrets"
  audience            = ["api://AzureADTokenExchange"]
}

# CloudNativePG writes base backups and WAL to Blob Storage (one service account per environment's cluster).
resource "azurerm_user_assigned_identity" "db_backup" {
  name                = "id-${var.prefix}-db-backup"
  resource_group_name = azurerm_resource_group.main.name
  location            = azurerm_resource_group.main.location
  tags                = local.tags
}

resource "azurerm_federated_identity_credential" "db_backup" {
  for_each            = toset(["slotflow-dev", "slotflow-prod"])
  name                = "cnpg-${each.key}"
  resource_group_name = azurerm_resource_group.main.name
  parent_id           = azurerm_user_assigned_identity.db_backup.id
  issuer              = azurerm_kubernetes_cluster.main.oidc_issuer_url
  subject             = "system:serviceaccount:${each.key}:slotflow-db"
  audience            = ["api://AzureADTokenExchange"]
}

# GitHub Actions: push images and deploy with OIDC (no client secret stored in GitHub). Only runs on main and in the
# production environment may use this identity; pull requests get the read-only github_plan identity below.
resource "azurerm_user_assigned_identity" "github" {
  name                = "id-${var.prefix}-github"
  resource_group_name = azurerm_resource_group.main.name
  location            = azurerm_resource_group.main.location
  tags                = local.tags
}

resource "azurerm_federated_identity_credential" "github" {
  for_each            = { main = "ref:refs/heads/main", prod = "environment:production" }
  name                = "github-${each.key}"
  resource_group_name = azurerm_resource_group.main.name
  parent_id           = azurerm_user_assigned_identity.github.id
  issuer              = "https://token.actions.githubusercontent.com"
  subject             = "repo:${var.github_repository}:${each.value}"
  audience            = ["api://AzureADTokenExchange"]
}

resource "azurerm_role_assignment" "github_acr_push" {
  scope                = azurerm_container_registry.main.id
  role_definition_name = "AcrPush"
  principal_id         = azurerm_user_assigned_identity.github.principal_id
}

# The API server only answers admin IPs, so CI deploys with `az aks command invoke`: a pod inside the cluster runs
# helm with the caller's Entra ID token. This role allows exactly that call and nothing else on the cluster resource.
resource "azurerm_role_definition" "aks_run_command" {
  name        = "${var.prefix}-aks-run-command"
  scope       = azurerm_resource_group.main.id
  description = "Run commands inside the SlotFlow AKS cluster (az aks command invoke) and read their results."
  permissions {
    actions = [
      "Microsoft.ContainerService/managedClusters/read",
      "Microsoft.ContainerService/managedClusters/runcommand/action",
      "Microsoft.ContainerService/managedClusters/commandResults/read",
    ]
  }
  assignable_scopes = [azurerm_resource_group.main.id]
}

resource "azurerm_role_assignment" "github_aks_run_command" {
  scope              = azurerm_kubernetes_cluster.main.id
  role_definition_id = azurerm_role_definition.aks_run_command.role_definition_resource_id
  principal_id       = azurerm_user_assigned_identity.github.principal_id
}

# Inside the cluster CI may only change the two app namespaces, not cluster-wide objects or other namespaces.
# RBAC Admin rather than Writer because the chart includes Traefik Middlewares (a CRD Writer does not cover); at
# namespace scope it still cannot change the namespace itself or its ResourceQuota.
resource "azurerm_role_assignment" "github_aks_deployer" {
  for_each             = toset(["slotflow-dev", "slotflow-prod"])
  scope                = "${azurerm_kubernetes_cluster.main.id}/namespaces/${each.key}"
  role_definition_name = "Azure Kubernetes Service RBAC Admin"
  principal_id         = azurerm_user_assigned_identity.github.principal_id
}

# Pull requests run `terraform plan -lock=false` with this identity: it can read the resources and the state, and
# change nothing.
resource "azurerm_user_assigned_identity" "github_plan" {
  name                = "id-${var.prefix}-github-plan"
  resource_group_name = azurerm_resource_group.main.name
  location            = azurerm_resource_group.main.location
  tags                = local.tags
}

resource "azurerm_federated_identity_credential" "github_plan" {
  name                = "github-pr"
  resource_group_name = azurerm_resource_group.main.name
  parent_id           = azurerm_user_assigned_identity.github_plan.id
  issuer              = "https://token.actions.githubusercontent.com"
  subject             = "repo:${var.github_repository}:pull_request"
  audience            = ["api://AzureADTokenExchange"]
}

resource "azurerm_role_assignment" "github_plan_reader" {
  scope                = azurerm_resource_group.main.id
  role_definition_name = "Reader"
  principal_id         = azurerm_user_assigned_identity.github_plan.principal_id
}

# The state account is key-less (see bootstrap), so both CI identities need a data-plane role to read state; the
# deploy identity also writes it (applies from main take the blob lease).
resource "azurerm_role_assignment" "github_state" {
  for_each = var.tfstate_storage_account_id == null ? {} : {
    plan   = { principal = azurerm_user_assigned_identity.github_plan.principal_id, role = "Storage Blob Data Reader" }
    deploy = { principal = azurerm_user_assigned_identity.github.principal_id, role = "Storage Blob Data Contributor" }
  }
  scope                = var.tfstate_storage_account_id
  role_definition_name = each.value.role
  principal_id         = each.value.principal
}
