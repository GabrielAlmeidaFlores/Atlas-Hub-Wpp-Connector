# 10 — Tarefas detalhadas

Este documento transforma o backlog em tarefas executáveis, com arquivos, símbolos, dependências e critérios de aceite.

## 1. Dependências e scripts

### Runtime

| Dependência                | Versão        | Uso             |
| -------------------------- | ------------- | --------------- |
| `@whiskeysockets/baileys`  | `7.0.0` exato | WhatsApp        |
| `@aws-sdk/client-dynamodb` | atual         | DynamoDB        |
| `@aws-sdk/lib-dynamodb`    | atual         | DocumentClient  |
| `@aws-sdk/client-sqs`      | atual         | fila            |
| `@aws-sdk/client-lambda`   | atual         | invocar pairing |
| `aws-jwt-verify`           | atual         | validar Cognito |
| `qrcode`                   | atual         | renderizar QR   |
| `ulid`                     | atual         | IDs             |

### Desenvolvimento

| Dependência                              | Uso                                        |
| ---------------------------------------- | ------------------------------------------ |
| `tsx`                                    | rodar worker/scripts TypeScript localmente |
| `@types/qrcode`                          | tipos do QR                                |
| `aws-sdk-client-mock`                    | mocks de SDK                               |
| `serverless-dotenv-plugin`               | carregar `.env.local` no offline           |
| `@playwright/test`                       | E2E do admin                               |
| `@testing-library/react`                 | testes do admin                            |
| `@testing-library/jest-dom`              | matchers                                   |
| `jsdom`                                  | ambiente DOM                               |
| `msw`                                    | mock de API no admin                       |
| `@vitejs/plugin-react`                   | build do admin                             |
| `tailwindcss`, `postcss`, `autoprefixer` | estilos                                    |
| `react`, `react-dom`, `react-router-dom` | admin                                      |
| `aws-amplify`                            | Cognito no admin                           |

### Scripts do `package.json`

```text
local:infra        docker compose -f local/docker-compose.yml up -d
local:down         docker compose -f local/docker-compose.yml down
local:tables       tsx local/create-infra.ts
local:seed         tsx local/seed.ts
local:reset        tsx local/reset.ts
dev                serverless offline --stage dev
worker:dev         tsx watch --env-file=.env.local src/worker/local.ts
pairing:dev        tsx watch --env-file=.env.local src/worker/pairing-local.ts
admin:dev          npm --prefix admin run dev
admin:build        npm --prefix admin run build
admin:test         npm --prefix admin run test
test:integration   vitest run src/**/*.integration.test.ts
test:e2e:local     tsx local/e2e.ts
package:dev        serverless package --stage dev
```

## 2. Fase 1 — Fundação local

| ID   | Arquivo                        | Símbolo / responsabilidade                                 | Depende  | Aceite                            |
| ---- | ------------------------------ | ---------------------------------------------------------- | -------- | --------------------------------- |
| 1.1  | `local/docker-compose.yml`     | DynamoDB Local `:8000`, ElasticMQ `:9324`                  | —        | `docker compose up -d` sobe ambos |
| 1.2  | `local/elasticmq.conf`         | filas FIFO principal/DLQ                                   | 1.1      | filas existem no boot             |
| 1.3  | `local/create-infra.ts`        | `createTables()`, `validateQueues()`, `configureRedrive()` | 1.1, 1.2 | tabelas, filas e redrive válidos  |
| 1.4  | `local/reset.ts`               | `resetLocalInfra()`                                        | 1.1      | apaga e recria sem erro           |
| 1.5  | `local/seed.ts`                | `seedApiKey()`, `seedAdmin()`                              | 1.3      | API key local válida              |
| 1.6  | `.env.local.example`           | variáveis locais                                           | —        | worker/API/admin sobem            |
| 1.7  | `src/shared/core/env.ts`       | `envString`, novas variáveis                               | 1.6      | valores validados                 |
| 1.8  | `src/shared/core/constants.ts` | status, prefixos, nomes de tabelas/filas                   | —        | sem magic strings                 |
| 1.9  | `src/shared/db/client.ts`      | `createDocumentClient()`                                   | 1.7      | endpoint local respeitado         |
| 1.10 | `src/shared/queue/client.ts`   | `createSqsClient()`                                        | 1.7      | endpoint local respeitado         |
| 1.11 | `src/shared/core/env.test.ts`  | testes de defaults/erros                                   | 1.7      | cobertura de env                  |

**Pronto quando:** API e worker locais sobem usando DynamoDB/ElasticMQ locais.

## 3. Fase 2 — Domínio e persistência

| ID   | Arquivo                                        | Símbolo / responsabilidade                              | Depende  | Aceite                                   |
| ---- | ---------------------------------------------- | ------------------------------------------------------- | -------- | ---------------------------------------- |
| 2.1  | `src/shared/messages/types.ts`                 | `MessageStatus`, `MessageJob`, `SendMessageInput`       | —        | tipos exportados                         |
| 2.2  | `src/shared/messages/schemas.ts`               | `sendMessageSchema`, `queuePayloadSchema`               | 2.1      | validação estrita                        |
| 2.3  | `src/shared/messages/job-repository.ts`        | interface `JobRepository`                               | 2.1      | contrato definido                        |
| 2.4  | `src/shared/messages/dynamo-job-repository.ts` | `DynamoJobRepository`                                   | 1.8, 2.3 | CRUD + GSI + transação de idempotência   |
| 2.5  | `src/shared/messages/memory-job-repository.ts` | `MemoryJobRepository`                                   | 2.3      | testes sem AWS                           |
| 2.6  | `src/shared/state/state-repository.ts`         | interface `StateRepository`                             | —        | contrato definido                        |
| 2.7  | `src/shared/state/dynamo-state-repository.ts`  | `DynamoStateRepository`                                 | 1.8      | get/put/delete/lock                      |
| 2.8  | `src/shared/state/memory-state-repository.ts`  | `MemoryStateRepository`                                 | 2.6      | testes                                   |
| 2.9  | `src/shared/queue/outbound-queue.ts`           | `OutboundQueue.publish`, `receive`, `delete`, `peekDlq` | 1.9      | FIFO + DLQ + dedupe `messageId#attempts` |
| 2.10 | `src/shared/messages/*.test.ts`                | testes de repositório                                   | 2.4, 2.5 | idempotência e status                    |

### Índices DynamoDB

| Tabela     | Índice                    | Chave                   | Uso                 |
| ---------- | ------------------------- | ----------------------- | ------------------- |
| `jobs`     | `status-createdAt-index`  | `status` + `createdAt`  | listagem admin      |
| `api_keys` | `ownerId-createdAt-index` | `ownerId` + `createdAt` | listagem por admin  |
| `audit`    | `actorId-createdAt-index` | `actorId` + `createdAt` | auditoria por admin |

Idempotência atômica: item `IDEMPOTENCY#<apiKeyId>#<key>` em `state` + `TransactWriteItems` com o job.

**Pronto quando:** job é criado, consultado, enfileirado e listado localmente.

## 4. Fase 3 — Auth e API keys

| ID   | Arquivo                                    | Símbolo / responsabilidade                           | Depende  | Aceite                          |
| ---- | ------------------------------------------ | ---------------------------------------------------- | -------- | ------------------------------- |
| 3.1  | `src/shared/api-keys/types.ts`             | `ApiKeyPermission`, `ApiKeyRecord`, `CreatedApiKey`  | —        | espelha padrão Atlas            |
| 3.2  | `src/shared/api-keys/crypto.ts`            | `generateApiKey`, `hashApiKey`                       | —        | prefixo `wpp_`                  |
| 3.3  | `src/shared/api-keys/validation.ts`        | `apiKeyCreateSchema`                                 | 3.1      | name/permission/expiração       |
| 3.4  | `src/shared/api-keys/service.ts`           | `ApiKeyService.create/list/revoke/validate/markUsed` | 3.2, 3.3 | throttle de 60s                 |
| 3.5  | `src/shared/api-keys/dynamo-repository.ts` | `DynamoApiKeyRepository`                             | 1.8      | `tokenHash` PK + owner GSI      |
| 3.6  | `src/shared/api-keys/memory-repository.ts` | `MemoryApiKeyRepository`                             | 3.4      | testes                          |
| 3.7  | `src/functions/api-authorizer.ts`          | `handler` Cognito + API key                          | 3.4      | permite `wpp_` e JWT            |
| 3.8  | `src/shared/http/auth.ts`                  | `requireCognito`, `requireAdminMaster`               | —        | grupo `ADMIN_MASTER`            |
| 3.9  | `src/functions/admin-api-keys.ts`          | `handler` GET/POST/DELETE                            | 3.4, 3.8 | CRUD de chaves                  |
| 3.10 | `src/shared/auth/local.ts`                 | `localAuthorizer`                                    | 1.6      | `AUTH_MODE=local`; falha em AWS |

### Modelo de API key

- PK: `tokenHash`.
- `tokenId`: ULID.
- `ownerId` e `ownerEmail`.
- `permission`: `read` ou `write`.
- `prefix`: primeiros 12 caracteres.
- `createdAt`, `expiresAt`, `lastUsedAt`, `revokedAt`.
- Texto puro retornado uma única vez.
- `POST /messages` exige `write`; `GET /messages/{id}` aceita `read` ou `write`.

**Pronto quando:** authorizer aceita Cognito, aceita API key válida, rejeita revogada/expirada e respeita permissão.

## 5. Fase 4 — API pública e admin

| ID   | Arquivo                                | Símbolo / responsabilidade                     | Depende                 | Aceite                             |
| ---- | -------------------------------------- | ---------------------------------------------- | ----------------------- | ---------------------------------- |
| 4.1  | `src/functions/messages-create.ts`     | `handler`                                      | 2.2, 2.4, 2.7, 2.9, 3.7 | 202 + job QUEUED                   |
| 4.2  | `src/functions/messages-get.ts`        | `handler`                                      | 2.4                     | 200/404                            |
| 4.3  | `src/functions/admin-connection.ts`    | `handler` GET/POST/DELETE                      | 2.7, 3.8                | status/pair/delete                 |
| 4.4  | `src/functions/admin-connection-qr.ts` | `handler` GET                                  | 2.7, 3.8                | QR autenticado                     |
| 4.5  | `src/functions/admin-queue.ts`         | `handler` GET queue/DLQ                        | 2.4, 2.9, 3.8           | counts + jobs + DLQ peek           |
| 4.6  | `src/functions/admin-jobs.ts`          | `handler` GET + resolve + requeue + reveal     | 2.4, 2.9, 3.8           | lista + resolve + requeue + reveal |
| 4.7  | `src/functions/connection-qr.ts`       | `handler` HTML público                         | 2.7, 4.4                | QR + token                         |
| 4.8  | `src/functions/connection-status.ts`   | `handler` JSON público                         | 2.7                     | status mascarado                   |
| 4.9  | `src/shared/admin/queue-peek.ts`       | `peekDlq`                                      | 2.9                     | não deleta; só DLQ                 |
| 4.10 | `src/shared/qr/render.ts`              | `renderQrHtml`                                 | 3.9, 4.9                | SVG/HTML                           |
| 4.11 | `src/shared/http/response.ts`          | `accepted`, `conflict`, `forbidden`, `created` | —                       | respostas padronizadas             |
| 4.12 | `src/functions/*.test.ts`              | testes de handlers                             | 4.1–4.15                | contratos                          |
| 4.13 | `src/shared/audit/audit-repository.ts` | `AuditRepository.record`                       | 1.8                     | grava ação sem segredos            |
| 4.14 | `src/functions/admin-*.ts`             | chamadas de auditoria                          | 4.13                    | toda ação admin audita             |
| 4.15 | `src/shared/audit/*.test.ts`           | testes de auditoria                            | 4.13                    | cobertura de ações                 |

### Contratos admin adicionais

- `GET /admin/connection/qr`: retorna HTML ou JSON com QR autenticado por Cognito, sem exigir token de query.
- `POST /admin/jobs/{id}/resolve`: body `{ "resolution": "SENT" | "FAILED" }`; resolve `UNKNOWN`.
- `GET /admin/jobs?status=...&limit=...&cursor=...`: paginação por `LastEvaluatedKey`.
- `POST /admin/jobs/{id}/requeue`: reprocessa `FAILED`/`RETRYING` com `text`, incrementa `attempts` e usa `messageId#attempts` como dedupe; auditoria `JOB_REQUEUE`.
- `POST /admin/jobs/{id}/reveal`: retorna `{ text }` para `ADMIN_MASTER`, com auditoria `MESSAGE_REVEAL`; `410` se o texto expirou.
- `GET /admin/queue` e `/admin/dlq`: `{ counts, messages: [{ messageId, sentTimestamp, attempts, textPreview, textLength, approximateReceiveCount? }] }`; `approximateReceiveCount` só na DLQ.
- `DELETE /admin/connection`: apaga `AUTH#creds`, `AUTH#key#*`, `LOCK#socket`, `PAIRING#qr`; status `UNPAIRED`.

**Pronto quando:** todos os endpoints respondem localmente com e sem autorização.

## 6. Fase 5 — Baileys e pareamento

| ID   | Arquivo                                | Símbolo / responsabilidade                      | Depende  | Aceite               |
| ---- | -------------------------------------- | ----------------------------------------------- | -------- | -------------------- |
| 5.1  | `src/worker/baileys/types.ts`          | `WhatsAppSocket`                                | —        | interface mínima     |
| 5.2  | `src/worker/baileys/auth-state.ts`     | `createDynamoDbAuthState`                       | 2.7      | creds + keys         |
| 5.3  | `src/worker/baileys/connection.ts`     | `connectWhatsApp`, `waitForOpen`, `closeSocket` | 5.1, 5.2 | reconexão/backoff    |
| 5.4  | `src/worker/baileys/unread-tracker.ts` | `UnreadTracker`                                 | 2.7      | chaves por JID       |
| 5.5  | `src/worker/baileys/human-behavior.ts` | `executeHumanSend`                              | 5.1, 5.4 | ordem e timings      |
| 5.6  | `src/worker/baileys/message-sender.ts` | `sendTextMessage`                               | 5.1      | retorno de messageId |
| 5.7  | `src/functions/pairing-worker.ts`      | `handler`                                       | 5.2, 5.3 | QR + creds           |
| 5.8  | `src/worker/pairing-local.ts`          | `runLocalPairing`                               | 5.2, 5.3 | QR local no DynamoDB |
| 5.9  | `src/shared/qr/render.ts`              | renderização                                    | 4.10     | QR sem log           |
| 5.10 | `src/worker/baileys/*.test.ts`         | testes com socket fake                          | 5.1      | fake timers          |

### Configuração Baileys

- `printQRInTerminal: false`.
- `markOnlineOnConnect: false`.
- `syncFullHistory: false`.
- `browser` fixo e documentado.
- Logger pino com nível `silent` ou redaction.
- `defaultQueryTimeoutMs`, `connectTimeoutMs` e `keepAliveIntervalMs` definidos em constantes.

**Pronto quando:** fluxo de QR persiste credenciais e o worker envia texto com sequência humana.

## 7. Fase 6 — Worker e fila

| ID  | Arquivo                           | Símbolo / responsabilidade                              | Depende  | Aceite              |
| --- | --------------------------------- | ------------------------------------------------------- | -------- | ------------------- |
| 6.1 | `src/worker/config.ts`            | `workerConfig` (timeout 900s, memória 1024 MB, batch 3) | 1.6      | env validado        |
| 6.2 | `src/worker/state/worker-lock.ts` | `acquireWorkerLock`, `releaseWorkerLock`                | 2.7      | lock condicional    |
| 6.3 | `src/worker/state/pacing.ts`      | `readNextAllowedAt`, `saveNextAllowedAt`                | 2.7      | cooldown persistido |
| 6.4 | `src/worker/state/heartbeat.ts`   | `heartbeat`                                             | 2.7      | TTL/renovação       |
| 6.5 | `src/worker/queue/processor.ts`   | `processJob`                                            | 5.5, 2.4 | status e erros      |
| 6.6 | `src/worker/index.ts`             | `handler` SQS                                           | 6.2–6.5  | partial batch       |
| 6.7 | `src/worker/local.ts`             | loop local                                              | 6.6      | `worker:dev`        |
| 6.8 | `src/worker/**/*.test.ts`         | testes                                                  | 6.5      | fake socket/timers  |

### Política quando não pareado

- `POST /messages` retorna `409` se status não for `PAIRED`/`CONNECTED`.
- Worker, se receber mensagem nesse estado, não deleta: retorna `batchItemFailures`.
- `maxReceiveCount` da fila principal: `20` (não 3); DLQ só após falhas reais.
- Alarme de mensagens presas na fila.
- Motivo: evitar DLQ indevida por falta de pareamento.

**Pronto quando:** worker local processa lote, respeita cooldown e não perde mensagens.

## 8. Fase 7 — Admin frontend

| ID   | Arquivo                                                             | Símbolo / responsabilidade                                       | Depende | Aceite                    |
| ---- | ------------------------------------------------------------------- | ---------------------------------------------------------------- | ------- | ------------------------- |
| 7.1  | `admin/package.json` + `eslint.config.mjs` raiz + `.prettierignore` | scripts/deps, ignorar `admin/**` no lint raiz, commitar lockfile | —       | `npm run dev/build/test`  |
| 7.2  | `admin/vite.config.ts` + `admin/eslint.config.mjs`                  | React + proxy local + lint próprio                               | 7.1     | proxy `/dev`              |
| 7.3  | `admin/src/lib/auth/*`                                              | `AuthProvider`, `cognitoAuth`, `localAuth`                       | 7.1     | login local/Cognito       |
| 7.4  | `admin/src/lib/api/client.ts`                                       | `apiRequest`                                                     | 7.3     | Bearer + erros            |
| 7.5  | `admin/src/features/connection/*`                                   | dashboard, QR, delete                                            | 7.4     | fluxo completo            |
| 7.6  | `admin/src/features/queue/*`                                        | fila e DLQ                                                       | 7.4     | counts + mensagens        |
| 7.7  | `admin/src/features/api-keys/*`                                     | CRUD                                                             | 7.4     | chave exibida uma vez     |
| 7.8  | `admin/src/features/jobs/*`                                         | jobs e resolve                                                   | 7.4     | status + UNKNOWN          |
| 7.9  | `admin/src/router/*`                                                | rotas protegidas                                                 | 7.3     | redirect login            |
| 7.10 | `admin/src/mocks/*`                                                 | MSW                                                              | 7.4     | testes sem backend        |
| 7.11 | `amplify.yml`                                                       | build + SPA rewrite                                              | 7.1     | rotas profundas funcionam |

**Pronto quando:** admin roda em `localhost:5173`, autentica local e executa todos os fluxos.

## 9. Fase 8 — Infra AWS

| ID   | Arquivo                         | Recurso                                                                                                                                                                                                                                                           | Aceite           |
| ---- | ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| 8.1  | `serverless.yml`                | `provider.runtime: nodejs20.x` (Serverless 3); funções `messagesCreate`, `messagesGet`, `connectionQr`, `connectionStatus`, `pairingWorker`, `outboundWorker`, `adminConnection`, `adminConnectionQr`, `adminQueue`, `adminJobs`, `adminApiKeys`, `apiAuthorizer` | deploy dev OK    |
| 8.2  | `serverless.yml`                | SQS FIFO + DLQ                                                                                                                                                                                                                                                    | fila criada      |
| 8.3  | `serverless.yml`                | tabelas `jobs`, `state`, `api_keys`, `audit` + GSIs                                                                                                                                                                                                               | tabelas criadas  |
| 8.4  | `serverless.yml`                | Cognito User Pool, client, grupo `ADMIN_MASTER`                                                                                                                                                                                                                   | login admin OK   |
| 8.5  | `serverless.yml`                | API Gateway authorizer customizado                                                                                                                                                                                                                                | 401/403 corretos |
| 8.6  | `serverless.yml`                | IAM por função                                                                                                                                                                                                                                                    | least privilege  |
| 8.7  | `serverless.yml`                | alarmes CloudWatch                                                                                                                                                                                                                                                | DLQ/fila/worker  |
| 8.8  | `serverless.yml`                | SSM `QR_ACCESS_TOKEN`                                                                                                                                                                                                                                             | QR público       |
| 8.9  | `.github/workflows/quality.yml` | lint/build/test/admin build                                                                                                                                                                                                                                       | CI verde         |
| 8.10 | `scripts/deploy-admin.md`       | bootstrap Amplify/Cognito                                                                                                                                                                                                                                         | admin acessível  |

### Variáveis de ambiente

| Variável                | Backend      | Worker | Admin |
| ----------------------- | ------------ | ------ | ----- |
| `STAGE`                 | sim          | sim    | —     |
| `AUTH_MODE`             | sim          | —      | —     |
| `CORS_ORIGINS`          | sim          | —      | —     |
| `COGNITO_USER_POOL_ID`  | sim          | —      | —     |
| `COGNITO_CLIENT_ID`     | sim          | —      | —     |
| `DYNAMODB_ENDPOINT`     | local        | local  | —     |
| `SQS_ENDPOINT`          | local        | local  | —     |
| `JOBS_TABLE_NAME`       | sim          | sim    | —     |
| `STATE_TABLE_NAME`      | sim          | sim    | —     |
| `API_KEYS_TABLE_NAME`   | sim          | —      | —     |
| `AUDIT_TABLE_NAME`      | admin/worker | —      | —     |
| `OUTBOUND_QUEUE_URL`    | sim          | sim    | —     |
| `DLQ_URL`               | admin        | —      | —     |
| `QR_ACCESS_TOKEN`       | sim          | —      | —     |
| `LOCAL_ADMIN_TOKEN`     | local        | —      | local |
| `PAIRING_FUNCTION_NAME` | sim          | —      | —     |
| `HUMAN_*`               | —            | sim    | —     |
| `VITE_AUTH_MODE`        | —            | —      | sim   |
| `VITE_COGNITO_*`        | —            | —      | sim   |
| `VITE_API_BASE_URL`     | —            | —      | sim   |

**Pronto quando:** stack dev sobe, admin autentica e API key do Atlas Hub funciona.

## 10. Fase 9 — Homologação e produção

| ID  | Tarefa                      | Aceite                                         |
| --- | --------------------------- | ---------------------------------------------- |
| 9.1 | E2E local completo          | pareamento, envio, fila, DLQ, API key, requeue |
| 9.2 | E2E dev com número de teste | mensagem real recebida                         |
| 9.3 | Revisão de segurança        | checklist do documento 06                      |
| 9.4 | Revisão de riscos           | riscos residuais aceitos                       |
| 9.5 | Aprovação explícita         | registro no CHANGELOG                          |
| 9.6 | Deploy prod                 | stack prod OK                                  |
| 9.7 | Pareamento prod             | QR concluído                                   |
| 9.8 | Monitoramento 24h           | alarmes sem incidentes                         |

## 11. Matriz de rastreabilidade

| Requisito                 | Tarefas            | Testes                                |
| ------------------------- | ------------------ | ------------------------------------- |
| R1 — enfileirar texto     | 2.1–2.4, 2.9, 4.1  | `messages-create.test.ts`, integração |
| R2 — worker único FIFO    | 2.9, 6.2, 6.6      | `worker.test.ts`, integração SQS      |
| R3 — comportamento humano | 5.5, 6.5           | `human-behavior.test.ts`              |
| R4 — QR/pareamento        | 5.2–5.7, 4.4, 4.7  | `pairing-worker.test.ts`, E2E         |
| R5 — auth state DynamoDB  | 5.2                | `auth-state.test.ts`                  |
| R6 — admin conexão        | 4.3, 4.4, 7.5      | contrato + componente                 |
| R7 — fila/DLQ             | 4.5, 4.9, 7.6      | integração + componente               |
| R8 — API keys             | 3.1–3.9, 7.7       | `api-keys.test.ts`, contrato          |
| R9 — Cognito              | 3.7, 3.8, 8.4, 8.5 | `api-authorizer.test.ts`              |
| R10 — Amplify             | 7.11, 8.10         | build + manual                        |
| R11 — local 100%          | 1.1–1.10, 2.10     | integração + E2E                      |
| R12 — observabilidade     | 6.4, 8.7           | inspeção + caos local                 |
| R13 — segurança           | 3.7, 5.2, 6.2, 8.5 | testes negativos                      |
| R14 — docs/changelog      | Fase 0             | inspeção                              |
| R15 — idempotência/status | 2.2–2.4, 4.1, 6.5  | unitário + contrato                   |

## 12. Critérios globais de aceite

- Nenhuma tarefa depende de decisão não documentada.
- Cada endpoint tem contrato, autorização e teste.
- Cada item de infraestrutura tem nome, IAM e alarme.
- Nenhum segredo no repositório.
- `npm run lint`, `npm run build`, `npm test`, `npm run package:dev` passam.
- Admin builda e passa nos testes.
- E2E local passa antes de qualquer deploy.
