#!/usr/bin/env bash
# Sets up Amazon SES for campaign and series e-mails (#25) for one Convex deployment.
#
#   bash scripts/setup-ses.sh <convex-deployment> <label>
#   e.g. bash scripts/setup-ses.sh healthy-newt-437 test
#
# Creates, in the AWS account of the current profile (region us-east-1, the region of Convex US):
# - the SES configuration set answel-campaigns-<label>, which sends Delivery, Bounce and
#   Complaint events to EventBridge;
# - an EventBridge rule and API destination that forward those events to
#   https://<deployment>.convex.site/api/email/ses-events, with a shared secret;
# - an IAM user answel-ses-<label> limited to the SES actions answel uses, and its access key.
# Then writes the SES_* variables to the Convex deployment. No secret is printed: they go
# from AWS to Convex through a temporary file readable only by you, deleted at the end.
# Running it again reuses what exists, except the access key: a second run creates a new one.

set -euo pipefail

DEPLOYMENT="${1:?Convex deployment name, e.g. healthy-newt-437}"
LABEL="${2:?label, e.g. test or prod}"
REGION="us-east-1"
CONFIG_SET="answel-campaigns-${LABEL}"
NAME="answel-ses-${LABEL}"
ENDPOINT="https://${DEPLOYMENT}.convex.site/api/email/ses-events"
CONVEX_DIR="$(cd "$(dirname "$0")/../packages/convex" && pwd)"

ACCOUNT_ID="$(aws sts get-caller-identity --query Account --output text)"
echo "AWS account ${ACCOUNT_ID}, region ${REGION}, Convex deployment ${DEPLOYMENT}"

exists() { "$@" >/dev/null 2>&1; }

# 1. Configuration set and its EventBridge event destination
if ! exists aws sesv2 get-configuration-set --region "$REGION" --configuration-set-name "$CONFIG_SET"; then
  aws sesv2 create-configuration-set --region "$REGION" --configuration-set-name "$CONFIG_SET" >/dev/null
  echo "Configuration set ${CONFIG_SET} created"
fi
if ! aws sesv2 get-configuration-set-event-destinations --region "$REGION" \
  --configuration-set-name "$CONFIG_SET" --query 'EventDestinations[].Name' --output text | grep -qw eventbridge; then
  aws sesv2 create-configuration-set-event-destination --region "$REGION" \
    --configuration-set-name "$CONFIG_SET" --event-destination-name eventbridge \
    --event-destination "{\"Enabled\":true,\"MatchingEventTypes\":[\"DELIVERY\",\"BOUNCE\",\"COMPLAINT\"],\"EventBridgeDestination\":{\"EventBusArn\":\"arn:aws:events:${REGION}:${ACCOUNT_ID}:event-bus/default\"}}" >/dev/null
  echo "Events of ${CONFIG_SET} go to EventBridge"
fi

# 2. EventBridge connection (shared secret), API destination, role, rule and target
SECRET="$(openssl rand -hex 32)"
if exists aws events describe-connection --region "$REGION" --name "$NAME"; then
  aws events update-connection --region "$REGION" --name "$NAME" --authorization-type API_KEY \
    --cli-input-json "{\"AuthParameters\":{\"ApiKeyAuthParameters\":{\"ApiKeyName\":\"x-answel-ses-secret\",\"ApiKeyValue\":\"${SECRET}\"}}}" >/dev/null
else
  aws events create-connection --region "$REGION" --name "$NAME" --authorization-type API_KEY \
    --cli-input-json "{\"AuthParameters\":{\"ApiKeyAuthParameters\":{\"ApiKeyName\":\"x-answel-ses-secret\",\"ApiKeyValue\":\"${SECRET}\"}}}" >/dev/null
fi
CONNECTION_ARN="$(aws events describe-connection --region "$REGION" --name "$NAME" --query ConnectionArn --output text)"
until [ "$(aws events describe-connection --region "$REGION" --name "$NAME" --query ConnectionState --output text)" = "AUTHORIZED" ]; do
  sleep 2
done

if exists aws events describe-api-destination --region "$REGION" --name "$NAME"; then
  aws events update-api-destination --region "$REGION" --name "$NAME" --connection-arn "$CONNECTION_ARN" \
    --invocation-endpoint "$ENDPOINT" --http-method POST --invocation-rate-limit-per-second 50 >/dev/null
else
  aws events create-api-destination --region "$REGION" --name "$NAME" --connection-arn "$CONNECTION_ARN" \
    --invocation-endpoint "$ENDPOINT" --http-method POST --invocation-rate-limit-per-second 50 >/dev/null
fi
DESTINATION_ARN="$(aws events describe-api-destination --region "$REGION" --name "$NAME" --query ApiDestinationArn --output text)"

ROLE="${NAME}-eventbridge"
if ! exists aws iam get-role --role-name "$ROLE"; then
  aws iam create-role --role-name "$ROLE" --assume-role-policy-document \
    '{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Principal":{"Service":"events.amazonaws.com"},"Action":"sts:AssumeRole"}]}' >/dev/null
  sleep 10 # IAM propagation
fi
aws iam put-role-policy --role-name "$ROLE" --policy-name invoke-api-destination --policy-document \
  "{\"Version\":\"2012-10-17\",\"Statement\":[{\"Effect\":\"Allow\",\"Action\":\"events:InvokeApiDestination\",\"Resource\":\"${DESTINATION_ARN}\"}]}"
ROLE_ARN="$(aws iam get-role --role-name "$ROLE" --query Role.Arn --output text)"

aws events put-rule --region "$REGION" --name "$NAME" --event-pattern \
  "{\"source\":[\"aws.ses\"],\"detail\":{\"mail\":{\"tags\":{\"ses:configuration-set\":[\"${CONFIG_SET}\"]}}}}" >/dev/null
aws events put-targets --region "$REGION" --rule "$NAME" --targets \
  "[{\"Id\":\"answel\",\"Arn\":\"${DESTINATION_ARN}\",\"RoleArn\":\"${ROLE_ARN}\"}]" >/dev/null
echo "SES events of ${CONFIG_SET} are forwarded to ${ENDPOINT}"

# 3. IAM user limited to the SES actions answel uses, in this region only
if ! exists aws iam get-user --user-name "$NAME"; then
  aws iam create-user --user-name "$NAME" >/dev/null
fi
aws iam put-user-policy --user-name "$NAME" --policy-name answel-ses --policy-document \
  "{\"Version\":\"2012-10-17\",\"Statement\":[{\"Effect\":\"Allow\",\"Action\":[\"ses:SendEmail\",\"ses:CreateEmailIdentity\",\"ses:GetEmailIdentity\",\"ses:DeleteEmailIdentity\",\"ses:CreateTenant\",\"ses:CreateTenantResourceAssociation\",\"ses:DeleteTenantResourceAssociation\",\"ses:TagResource\"],\"Resource\":\"*\",\"Condition\":{\"StringEquals\":{\"aws:RequestedRegion\":\"${REGION}\"}}}]}"

# 4. Convex variables, through a temporary file that only you can read
ENV_FILE="$(mktemp)"
chmod 600 "$ENV_FILE"
trap 'rm -f "$ENV_FILE"' EXIT
read -r KEY_ID KEY_SECRET < <(aws iam create-access-key --user-name "$NAME" \
  --query 'AccessKey.[AccessKeyId,SecretAccessKey]' --output text)
{
  echo "SES_REGION=${REGION}"
  echo "SES_ACCOUNT_ID=${ACCOUNT_ID}"
  echo "SES_CONFIGURATION_SET=${CONFIG_SET}"
  echo "SES_ACCESS_KEY_ID=${KEY_ID}"
  echo "SES_SECRET_ACCESS_KEY=${KEY_SECRET}"
  echo "SES_EVENTS_SECRET=${SECRET}"
} >"$ENV_FILE"
(cd "$CONVEX_DIR" && npx convex env set --from-file "$ENV_FILE" --force --deployment "$DEPLOYMENT" >/dev/null)
echo "SES variables written to ${DEPLOYMENT}. Access keys of ${NAME}:"
aws iam list-access-keys --user-name "$NAME" --query 'AccessKeyMetadata[].[AccessKeyId,CreateDate]' --output text
echo "Delete the older key if there are two: aws iam delete-access-key --user-name ${NAME} --access-key-id <id>"
