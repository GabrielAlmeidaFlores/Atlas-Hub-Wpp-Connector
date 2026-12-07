#!/usr/bin/env bash
set -euo pipefail

REGION="sa-east-1"
STAGE="prod"
STACK="atlas-hub-wpp-connector-${STAGE}"
APP_NAME="atlas-hub-wpp-connector-admin-${STAGE}"

GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m'

ok() { echo -e "${GREEN}✓${NC} $1"; }
fail() { echo -e "${RED}✗${NC} $1"; exit 1; }
step() { echo -e "\n${YELLOW}══${NC} $1"; }

step "Verificando pré-requisitos"

command -v aws >/dev/null 2>&1 || fail "AWS CLI não encontrado."
command -v node >/dev/null 2>&1 || fail "Node.js não encontrado."
command -v npm >/dev/null 2>&1 || fail "npm não encontrado."

aws sts get-caller-identity --region "$REGION" >/dev/null 2>&1 || \
  fail "Credenciais AWS não configuradas."

ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text --region "$REGION")
ok "AWS Account: $ACCOUNT_ID"
ok "Região: $REGION"

step "Deploy do backend"

cd "$(dirname "$0")/../backend"
npm ci
npx serverless@3 deploy --stage "$STAGE" --region "$REGION"
ok "Backend deployado"

step "Lendo outputs do CloudFormation"

get_cf_output() {
  aws cloudformation describe-stacks \
    --stack-name "$STACK" \
    --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" \
    --output text --region "$REGION"
}

API_ID=$(aws cloudformation describe-stack-resource \
  --stack-name "$STACK" \
  --logical-resource-id ApiGatewayRestApi \
  --query 'StackResourceDetail.PhysicalResourceId' \
  --output text --region "$REGION")

API_URL="https://${API_ID}.execute-api.${REGION}.amazonaws.com/${STAGE}"
USER_POOL_ID=$(get_cf_output "UserPoolId")
CLIENT_ID=$(get_cf_output "UserPoolClientId")

ok "API URL: $API_URL"
ok "User Pool ID: $USER_POOL_ID"
ok "Client ID: $CLIENT_ID"

step "Health check da API"

HTTP_CODE=$(curl -s -o /dev/null -w "%{http_code}" "${API_URL}/health")
if [ "$HTTP_CODE" = "200" ]; then
  ok "GET /health: 200 OK"
else
  fail "GET /health retornou HTTP $HTTP_CODE"
fi

step "Configurando AWS Amplify"

EXISTING=$(aws amplify list-apps --region "$REGION" \
  --query "apps[?name=='${APP_NAME}'].appId" --output text 2>/dev/null || echo "")

if [ -z "$EXISTING" ] || [ "$EXISTING" = "None" ]; then
  AMPLIFY_APP_ID=$(aws amplify create-app \
    --name "$APP_NAME" \
    --region "$REGION" \
    --platform WEB \
    --query 'app.appId' \
    --output text)

  aws amplify create-branch \
    --app-id "$AMPLIFY_APP_ID" \
    --branch-name "$STAGE" \
    --region "$REGION" >/dev/null

  ok "Amplify app criado: $AMPLIFY_APP_ID"
else
  AMPLIFY_APP_ID="$EXISTING"
  ok "Amplify app já existe: $AMPLIFY_APP_ID"
fi

step "Build do frontend"

cd "$(dirname "$0")/../frontend"

cat > .env.local << EOF
VITE_AUTH_MODE=cognito
VITE_API_BASE_URL=${API_URL}
VITE_COGNITO_USER_POOL_ID=${USER_POOL_ID}
VITE_COGNITO_CLIENT_ID=${CLIENT_ID}
EOF

npm ci
npm run build
ok "Frontend buildado"

step "Deploy do frontend → Amplify"

cd dist && zip -r /tmp/atlas-hub-wpp-connector-dist.zip . && cd ..

DEPLOY=$(aws amplify create-deployment \
  --app-id "$AMPLIFY_APP_ID" \
  --branch-name "$STAGE" \
  --region "$REGION" \
  --output json)

JOB_ID=$(echo "$DEPLOY" | python3 -c "import sys,json; print(json.load(sys.stdin)['jobId'])")
UPLOAD_URL=$(echo "$DEPLOY" | python3 -c "import sys,json; print(json.load(sys.stdin)['zipUploadUrl'])")

curl -s -o /dev/null -w "Upload: HTTP %{http_code}\n" \
  -X PUT -H "Content-Type: application/zip" \
  --data-binary @/tmp/atlas-hub-wpp-connector-dist.zip \
  "$UPLOAD_URL"

aws amplify start-deployment \
  --app-id "$AMPLIFY_APP_ID" \
  --branch-name "$STAGE" \
  --job-id "$JOB_ID" \
  --region "$REGION" >/dev/null

echo -n "Aguardando deploy "
for i in $(seq 1 30); do
  STATUS=$(aws amplify get-job \
    --app-id "$AMPLIFY_APP_ID" \
    --branch-name "$STAGE" \
    --job-id "$JOB_ID" \
    --region "$REGION" --output json \
    | python3 -c "import sys,json; print(json.load(sys.stdin)['job']['summary']['status'])")
  echo -n "."
  if [ "$STATUS" = "SUCCEED" ]; then echo " ✓"; break; fi
  if [ "$STATUS" = "FAILED" ] || [ "$STATUS" = "CANCELLED" ]; then
    echo ""
    fail "Deploy Amplify falhou"
  fi
  sleep 10
done

FRONTEND_URL="https://${STAGE}.${AMPLIFY_APP_ID}.amplifyapp.com"

step "Criando usuário Admin Master"

cd "$(dirname "$0")/../backend"

read -r -p "  E-mail do admin master: " ADMIN_EMAIL

POOL_ID="$USER_POOL_ID" \
ADMIN_EMAIL="$ADMIN_EMAIL" \
REGION="$REGION" \
npx tsx scripts/create-admin-master.ts

echo ""
echo -e "${GREEN}════════════════════════════════════════════${NC}"
echo -e "${GREEN}  Atlas Hub WPP Connector — Produção pronta! ${NC}"
echo -e "${GREEN}════════════════════════════════════════════${NC}"
echo ""
echo "  Frontend:       $FRONTEND_URL"
echo "  API:            $API_URL"
echo "  User Pool ID:   $USER_POOL_ID"
echo "  Client ID:      $CLIENT_ID"
echo "  Amplify App ID: $AMPLIFY_APP_ID"
echo ""
echo -e "${YELLOW}Próximos passos para o CI/CD (GitHub Actions):${NC}"
echo ""
echo "  Secrets:"
echo "    AWS_ACCESS_KEY_ID     = <sua access key>"
echo "    AWS_SECRET_ACCESS_KEY = <sua secret key>"
echo ""
echo "  Variables:"
echo "    AWS_REGION            = $REGION"
echo "    AMPLIFY_APP_ID_DEV    = d20o4ue1800qgn"
echo "    AMPLIFY_APP_ID        = $AMPLIFY_APP_ID"
echo "    ADMIN_MASTER_EMAIL    = $ADMIN_EMAIL"
echo "    OPS_ALERT_EMAIL       = <email de alertas>"
echo "    CORS_ORIGINS_DEV      = https://dev.d20o4ue1800qgn.amplifyapp.com"
echo "    CORS_ORIGINS_PROD     = $FRONTEND_URL"
echo ""
