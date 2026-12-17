# Cloudflare in front of the cluster: DNS, TLS edge, WAF managed rules and DDoS protection on the free plan.
# Records are proxied, so the cluster's IP is not the public address. Created only once the domain and zone exist.
locals {
  dns_enabled = var.cloudflare_zone_id != "" && var.domain != "" && var.ingress_ip != ""
  # Every host the cluster serves: app (prod site), api, @ (redirects to app), dev, obs (Grafana). tests/edge-dns.test.ts checks this list.
  dns_names = ["@", "www", "app", "api", "dev", "obs"]
}

resource "cloudflare_dns_record" "app" {
  for_each = local.dns_enabled ? toset(local.dns_names) : toset([])
  zone_id  = var.cloudflare_zone_id
  name     = each.key == "@" ? var.domain : "${each.key}.${var.domain}"
  type     = "A"
  content  = var.ingress_ip
  proxied  = true
  ttl      = 1
}

# Full (strict): Cloudflare talks to the origin over TLS and checks the Let's Encrypt certificate from cert-manager.
resource "cloudflare_zone_setting" "ssl" {
  count      = local.dns_enabled ? 1 : 0
  zone_id    = var.cloudflare_zone_id
  setting_id = "ssl"
  value      = "strict"
}

resource "cloudflare_zone_setting" "min_tls" {
  count      = local.dns_enabled ? 1 : 0
  zone_id    = var.cloudflare_zone_id
  setting_id = "min_tls_version"
  value      = "1.2"
}

resource "cloudflare_zone_setting" "always_https" {
  count      = local.dns_enabled ? 1 : 0
  zone_id    = var.cloudflare_zone_id
  setting_id = "always_use_https"
  value      = "on"
}
