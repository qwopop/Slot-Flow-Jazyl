# Budget alerts on the whole resource group (requirement: billing alerts on the cloud account).
resource "azurerm_consumption_budget_resource_group" "main" {
  name              = "budget-${var.prefix}"
  resource_group_id = azurerm_resource_group.main.id
  amount            = var.budget_monthly_usd
  time_grain        = "Monthly"

  time_period {
    start_date = "2026-12-01T00:00:00Z"
  }

  dynamic "notification" {
    for_each = { 50 = "Actual", 80 = "Actual", 100 = "Actual", 101 = "Forecasted" }
    content {
      enabled        = true
      threshold      = notification.key == "101" ? 100 : tonumber(notification.key)
      operator       = "GreaterThanOrEqualTo"
      threshold_type = notification.value
      contact_emails = var.alert_emails
    }
  }
}
