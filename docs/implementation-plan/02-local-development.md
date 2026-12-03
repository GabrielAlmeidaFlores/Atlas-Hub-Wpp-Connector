# 02 — Desenvolvimento local

## 1. Objetivo

Permitir que API, worker, painel admin, fila e persistência rodem localmente sem depender de recursos AWS reais.

O Baileys ainda conecta ao WhatsApp real, pois não existe emulador confiável do WhatsApp Web. O pareamento local usa um número de teste.

## 2. Pré-requisitos

- Node.js 22+
- npm
- Docker Desktop
- Git

## 3. Serviços locais

`docker-compose.yml`:

| Serviço        | Imagem                                 | Porta | Uso                           |
| -------------- | -------------------------------------- | ----- | ----------------------------- |
| DynamoDB Local | `amazon/dynamodb-local:latest`         | 8000  | jobs, state, api_keys e audit |
| ElasticMQ      | `softwaremill/elasticmq-native:latest` | 9324  | SQS FIFO e DLQ locais         |
| Admin Vite     | local                                  | 5173  | painel admin                  |
| API local      | local                                  | 3200  | serverless-offline            |

## 4. Estrutura local

```text
local/
  docker-compose.yml
  elasticmq.conf
  create-infra.ts
  reset.ts
  seed.ts
  e2e.ts (Fase 9)
```

O `elasticmq.conf` define as filas FIFO principal e DLQ. O `create-infra.ts` cria as tabelas DynamoDB, valida as filas e aplica o redrive da DLQ.

## 5. Variáveis locais

`.env.local.example`:

```text
STAGE=dev
LOG_LEVEL=DEBUG
CORS_ORIGINS=http://localhost:5173
AUTH_MODE=local
AWS_REGION=sa-east-1
AWS_ACCESS_KEY_ID=local
AWS_SECRET_ACCESS_KEY=local
DYNAMODB_ENDPOINT=http://localhost:8000
SQS_ENDPOINT=http://localhost:9324
OUTBOUND_QUEUE_URL=http://localhost:9324/000000000000/atlas-hub-wpp-connector-outbound-dev.fifo
JOBS_TABLE_NAME=atlas-hub-wpp-connector-jobs-dev
STATE_TABLE_NAME=atlas-hub-wpp-connector-state-dev
API_KEYS_TABLE_NAME=atlas-hub-wpp-connector-api-keys-dev
AUDIT_TABLE_NAME=atlas-hub-wpp-connector-audit-dev
DLQ_URL=http://localhost:9324/000000000000/atlas-hub-wpp-connector-outbound-dlq-dev.fifo
PAIRING_FUNCTION_NAME=atlas-hub-wpp-connector-dev-pairingWorker
QR_ACCESS_TOKEN=local-qr-token
LOCAL_ADMIN_TOKEN=local-admin-token
```

## 6. Autenticação local

Para independência de AWS:

- backend: `AUTH_MODE=local` usa o `localAuthorizer`, que injeta contexto `ADMIN_MASTER` para `Authorization: Bearer local-admin-token`;
- frontend: `VITE_AUTH_MODE=local` usa `localAuth`, que envia o token local;
- API keys: criadas no DynamoDB local pelo painel e validadas pelo mesmo `ApiKeyService` do ambiente AWS;
- rotas públicas continuam exigindo API key mesmo em modo local.

Cognito real é usado em `dev` e `prod` AWS. A configuração fica isolada em `src/shared/auth` e `admin/src/lib/auth`. O modo local nunca é habilitado em stage AWS: o `localAuthorizer` deve falhar se detectar `AWS_LAMBDA_FUNCTION_NAME`.

## 7. Comandos

| Script                     | Função                                   |
| -------------------------- | ---------------------------------------- |
| `npm run local:infra`      | sobe DynamoDB Local e ElasticMQ          |
| `npm run local:down`       | derruba containers                       |
| `npm run local:tables`     | cria tabelas e filas                     |
| `npm run local:seed`       | cria API key e admin local               |
| `npm run local:reset`      | apaga e recria tabelas/filas             |
| `npm run dev`              | API local em `http://localhost:3200/dev` |
| `npm run worker:dev`       | worker local via `tsx watch`             |
| `npm run pairing:dev`      | processo local de pareamento/QR          |
| `npm run admin:dev`        | painel admin em `http://localhost:5173`  |
| `npm run test:integration` | testes contra DynamoDB/ElasticMQ locais  |
| `npm run test:e2e:local`   | fluxo completo local                     |

## 8. Fluxo de teste local

1. `npm run local:infra`
2. `npm run local:tables`
3. `npm run local:seed`
4. `npm run dev`
5. `npm run admin:dev`
6. `npm run pairing:dev`
7. Abrir `http://localhost:5173`
8. Fazer login local com `local-admin-token`.
9. Gerar API key no painel.
10. Gerar QR em `/admin/connection/qr` e parear número de teste.
11. Iniciar `npm run worker:dev` somente após o status `PAIRED`.
12. Enviar `POST /messages` com a API key.
13. Verificar fila, status e mensagem recebida no WhatsApp.
14. Testar DLQ forçando uma falha.
15. Resolver um job `UNKNOWN` pelo painel.
16. Requeue de um job `FAILED` pelo painel.
17. Revogar a API key e confirmar `401`.

Em modo local, o pareamento não chama AWS Lambda: `pairing:dev` mantém o socket e grava QR/credenciais no DynamoDB Local. `GET /admin/connection/qr` e `POST /admin/connection/pair` apenas sinalizam o estado local; não invocam Lambda.

## 9. Dados locais

- DynamoDB Local não persiste por padrão; usar volume Docker.
- Sessão Baileys local fica no DynamoDB Local.
- Nunca versionar `.env.local` nem `auth_info`.
- Se a sessão local corromper, apagar os itens `AUTH#*` da tabela de state.

## 10. Testes automatizados

- Unitários não dependem de Docker.
- Integração usa DynamoDB Local e ElasticMQ.
- E2E local usa API + worker + admin.
- Nenhum teste automatizado envia mensagem real por padrão.
- Teste real de WhatsApp é manual e usa número de teste.

## 11. Critérios de aceite do ambiente local

- API responde em `/dev/health`.
- Tabelas e filas são criadas por script.
- Admin autentica em modo local.
- API key local funciona.
- Worker processa mensagem fake sem WhatsApp.
- Fluxo de QR funciona com número de teste.
- `npm run lint`, `npm run build` e `npm test` passam.
