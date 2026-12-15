# FinOps: what the infrastructure costs

> **Platform moved to AWS EKS (#178, ADR 0010).** The Azure tables below are kept as the earlier model. AWS baseline,
> eu-central-1, 730 h, approximate on-demand list prices (replace with Cost Explorer figures after a week):
>
> | Component | $ / month |
> |---|---|
> | EKS control plane ($0.10/h) | ~73 |
> | 2 x `t3.medium` nodes | ~70 |
> | NAT gateway (one) + data | ~35 |
> | Network Load Balancer (Traefik) | ~18 |
> | EBS gp3 (2 x 50 GiB node disks + ~35 GiB database + 20 GiB Prometheus) | ~13 |
> | ECR, S3 backups, Secrets Manager (2 secrets), budget | ~3 |
> | **Total** | **~210** |
>
> The budget in `infra/terraform/budget.tf` defaults to $200 with alerts at 50/80/100% and on forecast. Scaling the
> nodes to zero outside demos (RUNBOOKS.md) saves about a third.

Issue #57. **This is a model, not a bill.** Nothing is deployed yet (#43, #44), so no cost has been measured. The only
price taken from a source is the node price in `infra/terraform/variables.tf` (Azure Retail Prices API, December 2026).
Every other price is an approximate pay-as-you-go list price, marked `~`, to be replaced by the real figures from
Azure Cost Management once the cluster has run for a week (see "Replace the estimates").

## Monthly baseline (idle: the cluster is up, nobody uses it)

Region westeurope, 730 hours a month, one cluster (`infra/terraform/main.tf`), `node_min = 2`.

| Component | Quantity | Unit price | $ / month |
|---|---|---|---|
| AKS control plane (free tier) | 1 | 0 | 0 |
| Nodes, `Standard_B2als_v2` (2 vCPU, 4 GiB) | 2 | $0.0432 / h | 63.07 |
| OS disks, 64 GiB managed | 2 | ~$5 | ~10 |
| Database volumes (20 GiB data + 5 GiB WAL, prod; dev smaller) | ~35 GiB | ~$0.10 / GiB | ~3.5 |
| Standard load balancer + public IP (Traefik) | 1 | ~$22 | ~22 |
| Container registry (Basic) | 1 | ~$5 | ~5 |
| Backups in object storage | ~5 GiB | ~$0.02 / GiB | ~0.1 |
| Key Vault, DNS zone, budget alerts | | negligible | ~1 |
| **Total** | | | **~105** |

The budget in `budget.tf` is **$50** a month (Azure for Students credit is $100). The 2-node baseline is therefore
about twice the budget. The consequences are in the next sections; nothing here is a surprise, it is what the
numbers say.

## Peak: a load-test day

The load-test plan (`npm run loadtest -- --tier <T> --dry-run`, [load-testing](../load-testing/README.md)) gives the
traffic to serve; the autoscaler adds nodes up to `node_max = 3`.

| Tier | Concurrent users | Target requests / s | k6 VUs needed (load generator) |
|---|---|---|---|
| 1K | 50 | 3.4 | 72 + 3 browser |
| 10K | 500 | 34 | 706 + 30 browser |
| 100K | 5,000 | 340 | 7,425 + 50 browser |

- Cluster side, one 1 h run at the 3-node maximum: 3 x $0.0432 x 1 h = **$0.13**. Even a full day at 3 nodes is
  about $3.1. Compute for the application is not what breaks the budget.
- The 100K tier does not fit on 3 small nodes (that is a finding for #42, not a cost to hide). Running it needs a
  temporary larger pool and a load generator with several thousand VUs, which is a separate machine: a 16 vCPU VM at
  ~$0.7 / h for the run (~$1-2 for a 1-2 h session). Raise `node_max` only for the run and set it back after.
- The language model is billed per request by the provider, not by the cluster. Load tests use the fake external APIs
  (`LOAD_TEST_MODE`, #45), so they cost $0 in model fees. Do not point a load test at a real provider.

## Strategy

1. **Stop when idle.** `az aks stop` ends all compute charges (`RUNBOOKS.md`, "Stop and start the Azure cluster").
   Stopped, only disks, the public IP and the registry are billed: about $40 a month instead of ~105. Used for the
   hours the team actually works (say 8 h x 22 days = 176 h of 730), compute drops from $63 to ~$15.
2. **Scale down.** `node_min = 2` is the floor needed to survive one node loss; dev can use `minReplicas: 1`
   (`values-dev.yaml`). If the budget wins over availability, run `node_min = 1` for dev only.
3. **Spot / preemptible for non-critical work.** A spot node pool is cheaper (the discount varies by region and hour;
   read the current price in the Azure pricing calculator before choosing) but nodes can be evicted with a 30 s notice.
   Use it for the load generator and the dev environment, never for the database or prod web.
4. **Right-size.** Requests are `250m` CPU / `384Mi` memory per web pod (`values.yaml`); check real usage in the
   Grafana USE panels after the first load run and lower the requests if they sit under 30 %.
5. **Guard rails.** Budget alerts at 50, 80, 100 % actual and 100 % forecast (`budget.tf`) go to `alert_emails`.
   `#53` adds the phone-alert path.

## Feeds unit economics

`docs/product/unit-economics.md` assumes infra of $0.90 / $0.45 / $0.30 per active user per month at 1K / 10K / 100K
users. The model above gives, for the idle baseline of ~$105 a month: **$0.105 per user at 1K**. That is far below
the assumed $0.90, so the assumption is conservative at 1K if one cluster really serves 1K users (the 1K load run
confirms or refutes it, #55). At 10K and 100K the cluster must grow (more nodes, a larger database) and the figure
cannot be extrapolated from this table; that is what the load-test report fills in. The LLM, not the infrastructure,
stays the main cost per user.

## Replace the estimates

After one week of running: export the cost by resource from Azure Cost Management, put the real monthly number per
row into the table above, and update the infra line in `unit-economics.md`. Until then every `~` is a guess.
