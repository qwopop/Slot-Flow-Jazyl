# One Secrets Manager secret per environment holds the app's secret env vars as a JSON object
# ({"ENCRYPTION_KEY": "...", "OPENAI_API_KEY": "...", ...}). Terraform creates the empty secret only; a person sets the
# value with `aws secretsmanager put-secret-value`, so values never enter the state file.
resource "aws_secretsmanager_secret" "app" {
  for_each                = toset(["dev", "prod"])
  name                    = "${local.name}/${each.key}"
  description             = "SlotFlow ${each.key} application secrets (JSON of env vars). ENCRYPTION_KEY must never change once data exists."
  recovery_window_in_days = 30
}
