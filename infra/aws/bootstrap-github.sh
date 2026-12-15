#!/usr/bin/env bash
# One-time AWS setup so GitHub Actions can build the SlotFlow infrastructure (#181). Run it in AWS CloudShell (the
# terminal icon in the AWS console), which is already logged in as you:
#
#   curl -fsSL https://raw.githubusercontent.com/qwopop/Slot-Flow-Jazyl/main/infra/aws/bootstrap-github.sh | bash
#
# It is safe to run again; it only creates what is missing and refreshes the two roles' trust policies. It creates:
#   - the GitHub Actions OIDC identity provider (no keys are ever stored in GitHub)
#   - S3 bucket slotflow-tfstate-<account> for Terraform state (private, versioned, encrypted)
#   - role slotflow-github-infra-plan: ReadOnlyAccess, usable only by jobs in the GitHub environment
#     "infrastructure-plan" of this repository (terraform plan)
#   - role slotflow-github-infra: AdministratorAccess, usable only by jobs in the GitHub environment "infrastructure"
#     (terraform apply and the cluster platform). Give that environment a required reviewer so every change waits for
#     your approval. Delete the role to revoke GitHub's access at any time.
set -euo pipefail

REPO="${REPO:-qwopop/Slot-Flow-Jazyl}"
REGION="${REGION:-eu-central-1}"
ACCOUNT="$(aws sts get-caller-identity --query Account --output text)"
BUCKET="slotflow-tfstate-${ACCOUNT}"
OIDC_URL="token.actions.githubusercontent.com"
OIDC_ARN="arn:aws:iam::${ACCOUNT}:oidc-provider/${OIDC_URL}"

echo "Account ${ACCOUNT}, region ${REGION}, repository ${REPO}"

if aws iam get-open-id-connect-provider --open-id-connect-provider-arn "$OIDC_ARN" >/dev/null 2>&1; then
  echo "OIDC provider exists"
else
  aws iam create-open-id-connect-provider --url "https://${OIDC_URL}" --client-id-list sts.amazonaws.com >/dev/null
  echo "Created OIDC provider"
fi

if aws s3api head-bucket --bucket "$BUCKET" >/dev/null 2>&1; then
  echo "State bucket ${BUCKET} exists"
else
  if [ "$REGION" = us-east-1 ]; then
    aws s3api create-bucket --bucket "$BUCKET" --region "$REGION" >/dev/null
  else
    aws s3api create-bucket --bucket "$BUCKET" --region "$REGION" \
      --create-bucket-configuration "LocationConstraint=${REGION}" >/dev/null
  fi
  echo "Created state bucket ${BUCKET}"
fi
aws s3api put-public-access-block --bucket "$BUCKET" --public-access-block-configuration \
  BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true
aws s3api put-bucket-versioning --bucket "$BUCKET" --versioning-configuration Status=Enabled
aws s3api put-bucket-encryption --bucket "$BUCKET" --server-side-encryption-configuration \
  '{"Rules":[{"ApplyServerSideEncryptionByDefault":{"SSEAlgorithm":"AES256"}}]}'

trust_for() { # GitHub environment name -> trust policy JSON
  cat <<JSON
{"Version":"2012-10-17","Statement":[{"Effect":"Allow",
  "Principal":{"Federated":"${OIDC_ARN}"},
  "Action":"sts:AssumeRoleWithWebIdentity",
  "Condition":{"StringEquals":{
    "${OIDC_URL}:aud":"sts.amazonaws.com",
    "${OIDC_URL}:sub":"repo:${REPO}:environment:$1"}}}]}
JSON
}

ensure_role() { # role name, GitHub environment, managed policy ARN
  local name="$1" env="$2" policy="$3"
  if aws iam get-role --role-name "$name" >/dev/null 2>&1; then
    aws iam update-assume-role-policy --role-name "$name" --policy-document "$(trust_for "$env")"
    echo "Updated role ${name}"
  else
    aws iam create-role --role-name "$name" --assume-role-policy-document "$(trust_for "$env")" \
      --description "SlotFlow: GitHub Actions environment ${env} of ${REPO}" --max-session-duration 7200 >/dev/null
    echo "Created role ${name}"
  fi
  aws iam attach-role-policy --role-name "$name" --policy-arn "$policy"
}

ensure_role slotflow-github-infra-plan infrastructure-plan arn:aws:iam::aws:policy/ReadOnlyAccess
ensure_role slotflow-github-infra infrastructure arn:aws:iam::aws:policy/AdministratorAccess

cat <<DONE

Done. Next, in GitHub (Settings -> Secrets and variables -> Actions -> Variables), set:
  AWS_ACCOUNT_ID = ${ACCOUNT}
  AWS_REGION     = ${REGION}
and make sure the environments "infrastructure" (with you as required reviewer) and "infrastructure-plan" exist.
Then run the Infrastructure workflow (Actions -> Infrastructure -> Run workflow).
DONE
