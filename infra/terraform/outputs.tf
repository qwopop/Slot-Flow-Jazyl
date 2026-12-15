output "region" { value = var.region }
output "cluster_name" { value = module.eks.cluster_name }
output "ecr_registry" {
  value       = split("/", aws_ecr_repository.app["slotflow-web"].repository_url)[0]
  description = "Registry host for manual pushes (CI gets it from the ECR login)."
}
output "external_secrets_role_arn" { value = aws_iam_role.external_secrets.arn }
output "db_backup_role_arn" { value = aws_iam_role.db_backup.arn }
output "backup_bucket" { value = aws_s3_bucket.backup.bucket }
output "github_deploy_role_arn" {
  value       = aws_iam_role.github_deploy.arn
  description = "GitHub variable AWS_DEPLOY_ROLE_ARN: pushes images and deploys from main."
}
output "secrets" {
  value       = { for k, s in aws_secretsmanager_secret.app : k => s.name }
  description = "Set each value: aws secretsmanager put-secret-value --secret-id <name> --secret-string file://<env>.json"
}
