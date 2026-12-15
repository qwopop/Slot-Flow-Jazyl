#!/usr/bin/env bash
# Prints TF_VAR_ingress_hostname=<DNS name of the Traefik NLB>, or an empty value before the platform is installed.
# The AWS cloud controller tags the load balancer with the Service it serves (kubernetes.io/service-name).
# Needs only read access (used by the read-only plan role).
set -euo pipefail
host=""
# shellcheck disable=SC2016 # backticks are JMESPath literals, not shell
for arn in $(aws elbv2 describe-load-balancers --query 'LoadBalancers[?Type==`network`].LoadBalancerArn' --output text); do
  svc="$(aws elbv2 describe-tags --resource-arns "$arn" \
    --query "TagDescriptions[0].Tags[?Key=='kubernetes.io/service-name'].Value | [0]" --output text)"
  if [ "$svc" = "traefik/traefik" ]; then
    host="$(aws elbv2 describe-load-balancers --load-balancer-arns "$arn" --query 'LoadBalancers[0].DNSName' --output text)"
  fi
done
echo "TF_VAR_ingress_hostname=${host}"
