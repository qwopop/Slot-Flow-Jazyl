variable "region" {
  type        = string
  default     = "eu-central-1"
  description = "AWS region. Frankfurt is the closest EKS region to Kazakhstan with every service used here."
}

variable "prefix" {
  type    = string
  default = "slotflow"
}

variable "kubernetes_version" {
  type        = string
  default     = "1.34"
  description = "An EKS version in standard support: aws eks describe-cluster-versions lists them."
}

variable "node_instance_type" {
  type        = string
  default     = "t3.medium"
  description = "2 vCPU / 4 GiB burstable x86. Prefix delegation on the VPC CNI lifts the per-node pod limit to 110."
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
  default     = 200
  description = "Monthly budget in USD; alerts at 50/80/100% actual and 100% forecast."
}

variable "alert_emails" {
  type        = list(string)
  default     = []
  description = "Who receives budget alerts; empty keeps the budget without email alerts (see it in AWS Billing)."
}

variable "github_repository" {
  type        = string
  default     = "qwopop/Slot-Flow-Jazyl"
  description = "Repository whose GitHub Actions may push images and deploy (OIDC, no stored keys)."
}

variable "create_github_oidc_provider" {
  type        = bool
  default     = true
  description = "An AWS account holds one GitHub OIDC provider; set false if it already exists."
}

# The EKS API is public so GitHub-hosted runners (changing IPs) can deploy; every call still needs an IAM identity
# that has an EKS access entry. Narrow this to admin IPs only if CI moves to self-hosted runners.
variable "api_public_cidrs" {
  type    = list(string)
  default = ["0.0.0.0/0"]
}

# IAM principals (user or role ARNs) of teammates who get cluster admin, besides whoever applies Terraform.
variable "cluster_admin_arns" {
  type    = list(string)
  default = []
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

variable "ingress_hostname" {
  type        = string
  default     = ""
  description = "DNS name of the Traefik load balancer (kubectl -n traefik get svc traefik), known after the platform install."
}
