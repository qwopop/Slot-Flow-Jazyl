variable "subscription_id" {
  type        = string
  description = "Azure subscription (Azure for Students)."
}

variable "location" {
  type        = string
  default     = "swedencentral"
  description = "Region. Azure for Students allows only polandcentral, indiasouthcentral, norwayeast, swedencentral and germanywestcentral; of those only swedencentral offers Standard_B2als_v2."
}

variable "prefix" {
  type    = string
  default = "slotflow"
}

variable "kubernetes_version" {
  type    = string
  default = "1.32"
}

variable "node_vm_size" {
  type        = string
  default     = "Standard_B2als_v2"
  description = "2 vCPU / 4 GiB burstable AMD, $0.0432/h in westeurope (Azure Retail Prices API, Dec 2026); students' quota is a few vCPUs per region."
}

variable "node_min" {
  type    = number
  default = 2
}

variable "node_max" {
  type    = number
  default = 3
}

variable "budget_monthly_usd" {
  type        = number
  default     = 50
  description = "Monthly budget in USD (Azure for Students credit is $100); alerts at 50/80/100% actual and 100% forecast."
}

variable "alert_emails" {
  type        = list(string)
  description = "Who receives budget alerts."
}

variable "github_repository" {
  type        = string
  default     = "qwopop/Slot-Flow-Jazyl"
  description = "Repository whose GitHub Actions may push images and deploy (OIDC, no stored secrets)."
}

variable "domain" {
  type        = string
  default     = ""
  description = "Public domain, e.g. jazyl.kz. Empty until it is bought."
}

variable "cloudflare_zone_id" {
  type        = string
  default     = ""
  description = "Cloudflare zone of the domain; empty skips DNS records."
}

variable "cloudflare_api_token" {
  type      = string
  default   = ""
  sensitive = true
}

variable "ingress_ip" {
  type        = string
  default     = ""
  description = "Public IP of the Traefik load balancer (kubectl -n traefik get svc traefik), known after the first deploy."
}

# Public IPs of the people who administer the platform (CIDR, e.g. "203.0.113.7/32"). Only these reach the AKS API
# server and the Key Vault / backup storage data planes; workloads reach Key Vault and storage from the AKS subnet
# through service endpoints. CI/CD never needs to be listed: it deploys through `az aks command invoke` (ARM API).
variable "admin_ip_ranges" {
  type = list(string)
  validation {
    condition     = length(var.admin_ip_ranges) > 0 && alltrue([for r in var.admin_ip_ranges : can(cidrhost(r, 0)) && !endswith(r, "/0")])
    error_message = "List at least one admin CIDR; 0.0.0.0/0 is not allowed."
  }
}

# Entra ID object ids of teammates who also get cluster admin (az ad signed-in-user show --query id -o tsv).
variable "aks_admin_object_ids" {
  type    = list(string)
  default = []
}

# Resource id of the Terraform state account (bootstrap output `state_storage_account_id`); lets CI read state.
variable "tfstate_storage_account_id" {
  type    = string
  default = null
}
