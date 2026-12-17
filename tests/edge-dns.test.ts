import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { parse } from "yaml";

// #53: once slotflow.kz moves to Cloudflare, infra/terraform/dns.tf becomes the only source of DNS records.
// Every hostname the cluster serves needs a record there, or that site disappears the moment the name servers change.
const ROOT = "slotflow.kz";

function read(path: string) {
  return readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
}

function dnsNames() {
  const list = read("infra/terraform/dns.tf").match(/dns_names\s*=\s*\[([^\]]*)\]/);
  expect(list, "dns.tf defines local.dns_names").not.toBeNull();
  return [...(list?.[1] ?? "").matchAll(/"([^"]+)"/g)].map((m) => m[1]);
}

function label(host: string) {
  expect(host === ROOT || host.endsWith(`.${ROOT}`), `${host} is under ${ROOT}`).toBe(true);
  return host === ROOT ? "@" : host.slice(0, -(ROOT.length + 1));
}

function servedHosts() {
  const hosts: string[] = [];
  for (const file of ["infra/helm/slotflow/values-prod.yaml", "infra/helm/slotflow/values-dev.yaml"]) {
    const values = parse(read(file)) as { ingress?: { hosts?: Record<string, string> } };
    hosts.push(...Object.values(values.ingress?.hosts ?? {}).filter(Boolean));
  }
  const grafana = parse(read("infra/k8s/platform/values/kube-prometheus-stack-aks.yaml")) as { grafana?: { ingress?: { hosts?: string[] } } };
  hosts.push(...(grafana.grafana?.ingress?.hosts ?? []));
  return hosts;
}

describe("Cloudflare DNS covers every served host (#53)", () => {
  it("finds the hosts it checks", () => {
    // Guard against a vacuous pass if the values files move or change shape.
    expect(servedHosts()).toEqual(expect.arrayContaining(["app.slotflow.kz", "api.slotflow.kz", "slotflow.kz", "dev.slotflow.kz", "obs.slotflow.kz"]));
  });

  it.each(servedHosts())("%s has a record in dns.tf", (host) => {
    expect(dnsNames()).toContain(label(host));
  });
});
