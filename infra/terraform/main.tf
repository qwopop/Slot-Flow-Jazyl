data "aws_caller_identity" "current" {}
data "aws_availability_zones" "available" {
  filter {
    name   = "opt-in-status"
    values = ["opt-in-not-required"]
  }
}

locals {
  name = var.prefix
  azs  = slice(data.aws_availability_zones.available.names, 0, 2)
  # Whoever runs Terraform keeps admin through enable_cluster_creator_admin_permissions; teammates are added here.
  admin_entries = {
    for i, arn in var.cluster_admin_arns : "admin-${i}" => {
      principal_arn = arn
      policy_associations = {
        admin = {
          policy_arn   = "arn:aws:eks::aws:cluster-access-policy/AmazonEKSClusterAdminPolicy"
          access_scope = { type = "cluster" }
        }
      }
    }
  }
}

# ---------- Network ----------
# Two AZs, nodes in private subnets, one NAT gateway (the cheapest layout that keeps nodes off the internet).
module "vpc" {
  source  = "terraform-aws-modules/vpc/aws"
  version = "~> 6.9"

  name            = "${local.name}-vpc"
  cidr            = "10.40.0.0/16"
  azs             = local.azs
  private_subnets = ["10.40.0.0/19", "10.40.32.0/19"]
  public_subnets  = ["10.40.64.0/24", "10.40.65.0/24"]

  enable_nat_gateway = true
  single_nat_gateway = true

  # The in-tree cloud provider puts the Traefik NLB in subnets with these tags.
  public_subnet_tags  = { "kubernetes.io/role/elb" = 1 }
  private_subnet_tags = { "kubernetes.io/role/internal-elb" = 1 }
}

# ---------- Registry ----------
resource "aws_ecr_repository" "app" {
  for_each             = toset(["slotflow-web", "slotflow-worker"])
  name                 = each.key
  image_tag_mutability = "IMMUTABLE" # tags are git SHAs; a tag never points at a different image
  image_scanning_configuration { scan_on_push = true }
  encryption_configuration { encryption_type = "AES256" }
}

resource "aws_ecr_lifecycle_policy" "app" {
  for_each   = aws_ecr_repository.app
  repository = each.value.name
  policy = jsonencode({
    rules = [{
      rulePriority = 1
      description  = "Keep the last 30 images (enough to roll back weeks of deploys)"
      selection    = { tagStatus = "any", countType = "imageCountMoreThan", countNumber = 30 }
      action       = { type = "expire" }
    }]
  })
}

# ---------- Cluster ----------
# Trivy: the API endpoint is public on purpose (GitHub-hosted runners have changing IPs and deploy over it). Every call
# still needs an IAM identity with an EKS access entry; api_public_cidrs narrows it. Nodes need unrestricted egress to
# pull images and reach LLM, Telegram and Meta APIs. See docs/infra/SECURITY_SCANNING.md.
#trivy:ignore:AWS-0040
#trivy:ignore:AWS-0041
#trivy:ignore:AWS-0104
module "eks" {
  source  = "terraform-aws-modules/eks/aws"
  version = "~> 21.30"

  name               = "${local.name}-eks"
  kubernetes_version = var.kubernetes_version

  endpoint_public_access       = true
  endpoint_public_access_cidrs = var.api_public_cidrs

  # Access entries only (no aws-auth ConfigMap): every kubectl call is an IAM identity.
  authentication_mode                      = "API"
  enable_cluster_creator_admin_permissions = true
  access_entries = merge(local.admin_entries, {
    # CI may administer only the two app namespaces, not cluster-wide objects or other namespaces.
    github-deploy = {
      principal_arn     = aws_iam_role.github_deploy.arn
      kubernetes_groups = ["slotflow-deployers"] # Traefik CRDs, bound in infra/k8s/platform/storage-aws.yaml
      policy_associations = {
        apps = {
          policy_arn   = "arn:aws:eks::aws:cluster-access-policy/AmazonEKSAdminPolicy"
          access_scope = { type = "namespace", namespaces = ["slotflow-dev", "slotflow-prod"] }
        }
      }
    }
  })

  vpc_id     = module.vpc.vpc_id
  subnet_ids = module.vpc.private_subnets

  addons = {
    coredns    = {}
    kube-proxy = {}
    vpc-cni = {
      before_compute = true
      # Prefix delegation: each ENI slot holds a /28, so a t3.medium runs up to 110 pods instead of 17.
      configuration_values = jsonencode({ env = { ENABLE_PREFIX_DELEGATION = "true", WARM_PREFIX_TARGET = "1" } })
    }
    eks-pod-identity-agent = { before_compute = true }
    aws-ebs-csi-driver     = { service_account_role_arn = aws_iam_role.ebs_csi.arn }
    metrics-server         = {}
  }

  eks_managed_node_groups = {
    system = {
      ami_type       = "AL2023_x86_64_STANDARD"
      instance_types = [var.node_instance_type]
      min_size       = var.node_min
      max_size       = var.node_max
      desired_size   = var.node_min
      disk_size      = 50
      update_config  = { max_unavailable = 1 }
      cloudinit_pre_nodeadm = [{
        content_type = "application/node.eks.aws"
        content      = <<-EOT
          ---
          apiVersion: node.eks.aws/v1alpha1
          kind: NodeConfig
          spec:
            kubelet:
              config:
                maxPods: 110
        EOT
      }]
    }
  }
}
