terraform {
  required_version = ">= 1.10"
  required_providers {
    aws        = { source = "hashicorp/aws", version = "~> 6.20" }
    cloudflare = { source = "cloudflare/cloudflare", version = "~> 5.0" }
  }
  # State in S3 (bucket created by ./bootstrap); Terraform 1.10+ locks with a lock file in the same bucket.
  # terraform init -backend-config=backend.hcl   (backend.hcl = the bootstrap output, not committed)
  backend "s3" {}
}

provider "aws" {
  region = var.region
  default_tags {
    tags = { project = "slotflow", managed_by = "terraform" }
  }
}

# Only used when a Cloudflare zone is configured (domain bought and delegated to Cloudflare).
provider "cloudflare" {
  # The provider rejects an empty token even when no zone is configured; the placeholder is never sent anywhere
  # because every Cloudflare resource is skipped while cloudflare_zone_id is empty.
  api_token = var.cloudflare_api_token != "" ? var.cloudflare_api_token : "unused_until_the_domain_is_bought_000000"
}
