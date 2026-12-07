# Atlas Hub WPP Connector — Guia de Produção

## Visão geral

| Serviço | Uso |
|---|---|
| **AWS Lambda** | Backend e workers |
| **API Gateway** | API REST |
| **DynamoDB** | Jobs, state, API keys, auditoria, endpoints e histórico |
| **Cognito** | Autenticação do admin |
| **SQS FIFO** | Fila de envio e fila de webhooks, com DLQs |
| **CloudWatch** | Logs e alarmes |
| **SSM** | Token público de QR |
| **AWS Amplify** | Frontend SPA |
| **Serverless Framework** | IaC e deploy do backend |
| **GitHub Actions** | CI/CD |

## Pré-requisitos

- AWS CLI configurado
- Node.js 22
- Acesso ao repositório no GitHub

## 1. Configurar credenciais AWS

```bash
aws configure --profile atlas-hub
```

Região: `sa-east-1`.

## 2. Primeiro deploy

```bash
export AWS_PROFILE=atlas-hub
bash scripts/setup-prod.sh
```

O script executa o deploy do backend, valida o health check, configura o app no Amplify, publica o frontend e cria o usuário Admin Master.

## 3. Configurar CI/CD

### Secrets

| Nome | Valor |
|---|---|
| `AWS_ACCESS_KEY_ID` | Access key do usuário IAM |
| `AWS_SECRET_ACCESS_KEY` | Secret key do usuário IAM |

### Variables

| Nome | Valor |
|---|---|
| `AWS_REGION` | `sa-east-1` |
| `AMPLIFY_APP_ID_DEV` | `d20o4ue1800qgn` |
| `AMPLIFY_APP_ID` | ID do app Amplify de produção |
| `ADMIN_MASTER_EMAIL` | E-mail do admin master |
| `OPS_ALERT_EMAIL` | E-mail para alarmes operacionais |
| `CORS_ORIGINS_DEV` | `https://dev.d20o4ue1800qgn.amplifyapp.com` |
| `CORS_ORIGINS_PROD` | URL do frontend de produção |

## Branches

| Branch | Ambiente | Workflow |
|---|---|---|
| `develop` | Dev (`--stage dev`) | `.github/workflows/deploy-dev.yml` |
| `master` | Prod (`--stage prod`) | `.github/workflows/deploy-prod.yml` |

## Fluxo de deploy

```text
push → develop
  ↓
Typecheck backend
  ↓
Deploy backend dev
  ↓
Health check
  ↓
Build frontend
  ↓
Deploy Amplify dev
  ↓
Garantir Admin Master

push → master
  ↓
Typecheck backend
  ↓
Deploy backend prod
  ↓
Health check
  ↓
Build frontend
  ↓
Deploy Amplify prod
  ↓
Garantir Admin Master
```

## Validações executadas no pipeline

- 6 tabelas DynamoDB ativas;
- 4 filas SQS existentes;
- Cognito User Pool e grupo `ADMIN_MASTER`;
- todas as funções Lambda ativas;
- alarmes CloudWatch;
- parâmetro SSM do token de QR;
- `GET /health` da API;
- deploy do frontend no Amplify com retry.

## Observações

- O frontend usa `VITE_AUTH_MODE=cognito` em produção.
- `CORS_ORIGINS` é definido por stage no workflow.
- O app Amplify de produção do WPP é `atlas-hub-wpp-connector-admin-prod`.
- Nenhum secret deve ser commitado.
