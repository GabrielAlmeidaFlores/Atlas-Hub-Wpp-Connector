# 03 — API e dados

## 1. Convenções gerais

- Base local: `http://localhost:3200/dev`.
- Base AWS: `https://<api-id>.execute-api.sa-east-1.amazonaws.com/<stage>`.
- `Content-Type: application/json`.
- CORS restrito ao domínio do Amplify em dev/prod.
- Erros seguem o envelope:

```json
{
  "code": "VALIDATION_ERROR",
  "error": "Bad Request",
  "message": "Dados inválidos",
  "fields": [{ "field": "to", "message": "Telefone inválido" }]
}
```

Códigos de erro:

| HTTP | `code`                |
| ---- | --------------------- |
| 400  | `VALIDATION_ERROR`    |
| 401  | `UNAUTHENTICATED`     |
| 403  | `FORBIDDEN`           |
| 404  | `NOT_FOUND`           |
| 409  | `CONFLICT`            |
| 429  | `RATE_LIMITED`        |
| 500  | `INTERNAL_ERROR`      |
| 503  | `SERVICE_UNAVAILABLE` |

## 2. API pública

### `POST /messages`

Autenticação: `Authorization: Bearer <api-key>` com permissão `write`.

Request:

```json
{
  "to": "+5511999999999",
  "text": "Olá, tudo bem?",
  "idempotencyKey": "opcional"
}
```

Validação:

- `to`: E.164, normalizado para `+<país><número>`.
- `text`: 1–4096 caracteres, sem espaços nas pontas.
- `idempotencyKey`: opcional, 8–128 caracteres, único por API key.

Resposta `202`:

```json
{
  "messageId": "01J...",
  "status": "QUEUED"
}
```

Erros:

| Código | Situação                 |
| ------ | ------------------------ |
| 400    | payload inválido         |
| 401    | API key ausente/inválida |
| 403    | permissão insuficiente   |
| 409    | WhatsApp não pareado     |
| 429    | rate limit               |
| 503    | fila indisponível        |

Se o publish na SQS falhar após a criação do job, o job é marcado `FAILED` com `QUEUE_PUBLISH_FAILED`, o item de idempotência é removido para permitir retry seguro com a mesma chave e a API retorna `503`.

### `GET /messages/{id}`

Autenticação: API key com permissão `read` ou `write`.

A API key só pode ler jobs criados por ela (`job.apiKeyId === tokenId`). Admin autenticado por Cognito pode ler qualquer job. Retorna status sem expor o texto.

```json
{
  "messageId": "01J...",
  "status": "SENT",
  "providerMessageId": "3EB0...",
  "createdAt": "2026-12-02T18:00:00.000Z",
  "updatedAt": "2026-12-02T18:02:00.000Z"
}
```

### `POST /hooks/{slug}`

Endpoint dinâmico configurável no admin.

O `mapping` aceita:

- `text`: texto fixo (compatível com endpoints antigos), ou
- `variants` + `selection`: variantes de mensagem e estratégia de escolha.

Exemplo:

```json
{
  "to": "body.card.fields.<whatsapp>.value",
  "variants": [
    { "variantId": "v1", "text": "Olá, {{body.card.title}}!", "weight": 70 },
    { "variantId": "v2", "text": "Oi, {{body.card.title}}!", "weight": 30 }
  ],
  "selection": { "strategy": "weighted" }
}
```

Estratégias: `fixed`, `random`, `weighted`, `time_window` e `round_robin`.

- A variante é escolhida no enfileiramento.
- O job guarda `variantId`, `strategy` e `endpointId`.
- `time_window` usa janelas por variante e a variante de fallback quando nenhuma janela casa.
- Endpoints com `text` continuam funcionando sem migração.

### Variáveis e webhooks do endpoint

Cada endpoint pode guardar variáveis tipadas em `envs`. Os valores aceitam string, número, booleano, `null`, objeto e array, com chave no padrão `^[A-Z][A-Z0-9_]{0,63}$`. O caminho `env.CHAVE` funciona em `mapping.to`, em templates e em condições, e valores individuais ou de grupo (`@s.whatsapp.net` e `@g.us`) são aceitos como destinatário sem passar por `normalizePhone`.

Webhooks de saída são configurados por endpoint em `webhooks`:

```json
{
  "webhookId": "webhook-1",
  "url": "https://exemplo.com/webhooks/wpp",
  "secret": "segredo-com-16-ou-mais-caracteres",
  "enabled": true,
  "events": ["message.sent", "message.failed"],
  "includeText": false,
  "includeRecipient": false
}
```

- O `secret` é write-only e nunca retorna pela API; a leitura expõe apenas `hasSecret`.
- O envio usa `Authorization: Bearer <secret>` e cabeçalhos `X-WPP-Event`, `X-WPP-Delivery`, `X-WPP-Webhook-Id` e `X-WPP-Timestamp`.
- `deliveryId` é a chave de idempotência.
- HTTP `409` e `5xx` são retentados; demais `4xx` são falha permanente; `2xx` é sucesso.
- Mensagens originadas de webhook usam `origin = webhook` e não disparam novos webhooks.
- O envio do webhook é best-effort e não bloqueia o envio principal.

### `GET /connection/qr?token=...`

Retorna HTML com QR Code e auto-refresh.

- Token em SSM `SecureString`.
- Comparação em tempo constante.
- `Cache-Control: no-store`.
- Nunca logar o QR.
- Uso opcional para acesso externo; o admin usa a rota autenticada.
- Se `QR_ACCESS_TOKEN` estiver vazio, a rota pública deve retornar `404`.

### `GET /connection/status?token=...`

```json
{
  "status": "PAIRED",
  "lastConnectedAt": "2026-12-02T18:00:00.000Z",
  "phone": "+55******9999"
}
```

### `GET /connect/{token}`

Página pública de onboarding de conexão.

- Valida o token de link (`cl_...`) por hash SHA-256.
- Não dispara pareamento; exibe o botão “Conectar WhatsApp”.
- Retorna `410` para link inválido, expirado, revogado ou usado.
- Retorna `200` com QR quando a conexão está `PAIRING`.
- Retorna `200` com sucesso quando a conexão está `PAIRED`/`CONNECTED`.
- Headers: `no-store`, `no-referrer`, `nosniff`, `X-Frame-Options: DENY` e CSP com `connect-src 'self'`.

### `POST /connect/{token}/start`

- Dispara o `pairingWorker` somente se o link estiver `PENDING` e a conexão não estiver `PAIRING`.
- Se a conexão estiver ativa e o link tiver `allowReplace: true`, encerra a conexão atual antes de iniciar o novo pareamento.
- Em falha de invocação, limpa o estado e retorna `503`.
- Retorna `410` para link inválido/expirado/revogado/usado.
- Rate limit: 10 req/min por IP.

## 3. API admin

Autenticação: Cognito ID token com grupo `ADMIN_MASTER`.

| Método | Rota                               | Função                                    |
| ------ | ---------------------------------- | ----------------------------------------- |
| GET    | `/admin/connection`                | status da conexão                         |
| GET    | `/admin/connection/qr`             | QR autenticado por Cognito                |
| POST   | `/admin/connection/pair`           | dispara pairingWorker                     |
| DELETE | `/admin/connection`                | apaga credenciais e volta para `UNPAIRED` |
| POST   | `/admin/connection/links`          | cria link de conexão                      |
| GET    | `/admin/connection/links`          | lista links de conexão                    |
| DELETE | `/admin/connection/links/{linkId}` | revoga link de conexão                    |
| GET    | `/admin/queue`                     | contagem e jobs da fila                   |
| GET    | `/admin/dlq`                       | contagem e peek da DLQ                    |
| GET    | `/admin/jobs`                      | lista jobs por status                     |
| POST   | `/admin/jobs/{id}/resolve`         | resolve job `UNKNOWN`                     |
| POST   | `/admin/jobs/{id}/requeue`         | reprocessa job `FAILED`/`RETRYING`        |
| POST   | `/admin/jobs/{id}/reveal`          | revela texto completo com auditoria       |
| GET    | `/admin/api-keys`                  | lista API keys                            |
| POST   | `/admin/api-keys`                  | cria API key                              |
| DELETE | `/admin/api-keys/{keyId}`          | revoga API key                            |

### `GET /admin/connection`

```json
{
  "status": "PAIRED",
  "lastConnectedAt": "2026-12-02T18:00:00.000Z",
  "phone": "+55******9999",
  "pairingActive": false
}
```

### `GET /admin/connection/qr`

- Requer Cognito.
- Se `PAIRED`/`CONNECTED`, retorna `{ "status": "PAIRED" }`.
- Se `PAIRING`, retorna `{ "status": "PAIRING", "qr": "<svg>" }`.
- Se `UNPAIRED`/`LOGGED_OUT`, dispara `pairingWorker` async e retorna `202` com `{ "status": "PAIRING" }`.
- Em `AUTH_MODE=local`, não dispara Lambda; retorna o estado e exige `pairing:dev`.

### `POST /admin/connection/pair`

- Requer Cognito.
- Adquire `LOCK#pairing`.
- Invoca `pairingWorker` async.
- Retorna `202 { "status": "PAIRING" }`.
- Se já existir pairing ativo, retorna `200` com o status atual.
- Em `AUTH_MODE=local`, o endpoint retorna `202` e espera o processo `pairing:dev`; não invoca Lambda.

### `DELETE /admin/connection`

- Requer Cognito.
- Define status `UNPAIRED` com `revokedAt`.
- Apaga `AUTH#creds`, `AUTH#key#*`, `LOCK#socket` e `PAIRING#qr`.
- Worker e pairing releem o status antes de cada envio/etapa crítica e encerram se o status não for `PAIRED`/`CONNECTED`.
- Não apaga jobs nem API keys.
- Retorna `200 { "status": "UNPAIRED" }`.

### `POST /admin/connection/links`

```json
{ "expiresInHours": 24 }
```

- Requer Cognito + `ADMIN_MASTER`.
- Validade entre 1 e 168 horas; padrão 24.
- Se a conexão estiver `PAIRED`/`CONNECTED`, o link é criado com `allowReplace: true` e, ao ser usado, substitui a conexão atual.
- Revoga links `PENDING` anteriores.
- Retorna `201 { "linkId": "<sha256>", "linkPath": "/connect/cl_...", "expiresAt": "...", "allowReplace": true }`.
- O token só é conhecido nesta resposta; não é persistido em claro.
- Auditoria: `CONNECTION_LINK_CREATE`.

### `GET /admin/connection/links`

```json
{
  "items": [
    {
      "linkId": "<sha256>",
      "status": "PENDING",
      "createdBy": "<userId>",
      "createdByEmail": "<email>",
      "createdAt": "2026-12-03T19:00:00.000Z",
      "expiresAt": "2026-12-04T19:00:00.000Z"
    }
  ]
}
```

- Requer Cognito + `ADMIN_MASTER`.
- Status efetivo: `PENDING` vencido vira `EXPIRED`; `PENDING` com conexão ativa vira `USED`.
- Limite de 50 itens.

### `DELETE /admin/connection/links/{linkId}`

- Requer Cognito + `ADMIN_MASTER`.
- Valida `linkId` como SHA-256 hex (64 caracteres).
- Revoga e audita (`CONNECTION_LINK_REVOKE`).
- Retorna `404` se não existir.

### `GET /admin/queue` e `GET /admin/dlq`

```json
{
  "counts": {
    "visible": 3,
    "inFlight": 1,
    "delayed": 0
  },
  "messages": [
    {
      "messageId": "01J...",
      "sentTimestamp": "2026-12-02T18:00:00.000Z",
      "attempts": 1,
      "status": "QUEUED",
      "to": "+55******9999",
      "textPreview": "Olá",
      "textLength": 3
    }
  ]
}
```

- `GetQueueAttributes` para contagens da fila principal e da DLQ.
- Fila principal: listar jobs `QUEUED`/`RETRYING` do DynamoDB, não fazer `ReceiveMessage`.
- DLQ: `ReceiveMessage` com `VisibilityTimeout: 0` e `MaxNumberOfMessages: 10`.
- Motivo: `ReceiveMessage` na fila principal incrementa `ApproximateReceiveCount` e pode acelerar a ida para DLQ.
- A DLQ adiciona `approximateReceiveCount`; a fila principal usa `attempts` do job.
- Se o job já tiver expirado, a DLQ exibe apenas `messageId` e metadados.
- Nunca deletar mensagens no peek.
- Admin autenticado vê `to` mascarado e `textPreview`; o texto completo só é retornado por `POST /admin/jobs/{id}/reveal`.
- Logs nunca recebem `to` completo nem `text`.

### `GET /admin/jobs`

Query:

```text
?status=SENT&limit=25&cursor=<base64>
```

Resposta:

```json
{
  "items": [
    {
      "messageId": "01J...",
      "status": "SENT",
      "createdAt": "2026-12-02T18:00:00.000Z",
      "updatedAt": "2026-12-02T18:02:00.000Z"
    }
  ],
  "nextCursor": null
}
```

### `POST /admin/jobs/{id}/resolve`

Request:

```json
{ "resolution": "SENT" | "FAILED" }
```

- Só aceita job `UNKNOWN`.
- `SENT` exige `providerMessageId` opcional.
- `FAILED` exige `errorCode`/`errorMessage` sanitizados.
- Registra auditoria.

### `POST /admin/jobs/{id}/requeue`

- Aceita job `FAILED` ou `RETRYING` com `text` ainda presente.
- Incrementa `attempts`, define status `QUEUED`, publica novo item na SQS.
- Usa `MessageDeduplicationId = messageId#attempts` para não colidir com o dedupe FIFO anterior.
- Não reenvia jobs `SENT` nem `UNKNOWN`.
- Registra auditoria `JOB_REQUEUE`.
- Retorna `202 { "messageId": "...", "status": "QUEUED" }`.

### `POST /admin/jobs/{id}/reveal`

- Requer `ADMIN_MASTER`.
- Retorna `{ "text": "..." }` do job, se ainda existir.
- Se o texto já foi removido, retorna `410 Gone`.
- Registra auditoria `MESSAGE_REVEAL` com `actorId`, `targetId` e timestamp.
- Nunca loga o texto revelado.

### API keys

Request de criação:

```json
{
  "name": "Atlas Hub produção",
  "permission": "write",
  "expiresInDays": 90
}
```

Resposta `201`:

```json
{
  "keyId": "key_01J...",
  "name": "Atlas Hub produção",
  "permission": "write",
  "expiresAt": "2027-03-02T18:00:00.000Z",
  "apiKey": "wpp_live_..."
}
```

- `permission`: `read` ou `write`.
- `expiresInDays`: 1–3650 ou `null`.
- A chave em texto puro aparece uma única vez.
- O DynamoDB guarda apenas SHA-256.
- A listagem retorna no máximo 100 itens e não inclui hash nem chave.
- O `keyId` exposto na API é o `tokenId` interno da tabela `api_keys`.

## 4. DynamoDB

### Tabela `jobs`

| Atributo            | Tipo      | Uso                    |
| ------------------- | --------- | ---------------------- |
| `messageId`         | string PK | ULID                   |
| `idempotencyKey`    | string    | deduplicação           |
| `apiKeyId`          | string    | escopo da idempotência |
| `status`            | string    | estado do job          |
| `to`                | string    | E.164                  |
| `text`              | string    | removido após envio    |
| `attempts`          | number    | tentativas             |
| `providerMessageId` | string    | ID do Baileys          |
| `errorCode`         | string    | erro sanitizado        |
| `errorMessage`      | string    | mensagem sanitizada    |
| `createdAt`         | string    | ISO                    |
| `updatedAt`         | string    | ISO                    |
| `ttl`               | number    | expiração de 30 dias   |

Índices:

| Índice                   | Chave                  | Uso            |
| ------------------------ | ---------------------- | -------------- |
| `status-createdAt-index` | `status` + `createdAt` | listagem admin |

A idempotência é composta por `apiKeyId + idempotencyKey` e usa um item dedicado na tabela `state`:

```text
PK = IDEMPOTENCY
SK = <apiKeyId>#<idempotencyKey>
messageId
createdAt
ttl
```

A criação usa `TransactWriteItems`:

1. `Put` do job com `attribute_not_exists(messageId)`.
2. `Put` do item de idempotência com `attribute_not_exists(PK) AND attribute_not_exists(SK)`.

Se a transação falhar por condição de idempotência, o handler busca o `messageId` existente e retorna o job já criado. Isso elimina a corrida de duas requisições simultâneas com a mesma chave.

### Tabela `state`

| PK             | SK                            | Uso                       |
| -------------- | ----------------------------- | ------------------------- |
| `CONNECTION`   | `status`                      | estado da conexão         |
| `PAIRING`      | `qr`                          | QR atual + TTL            |
| `AUTH`         | `creds`                       | credenciais Baileys       |
| `AUTH`         | `key#<type>#<id>`             | chaves Signal             |
| `LOCK`         | `worker`                      | lock do worker            |
| `LOCK`         | `pairing`                     | lock do pareamento        |
| `LOCK`         | `socket`                      | socket único              |
| `PACING`       | `outbound`                    | próximo envio permitido   |
| `UNREAD`       | `<jid>`                       | chaves não lidas recentes |
| `IDEMPOTENCY`  | `<apiKeyId>#<idempotencyKey>` | unicidade atômica         |
| `CONNECT_LINK` | `<sha256 do token>`           | links de conexão          |

TTL:

| Item           | TTL                          |
| -------------- | ---------------------------- |
| `PAIRING#qr`   | 60s                          |
| `LOCK#*`       | conforme heartbeat           |
| `UNREAD#*`     | 7 dias                       |
| `CONNECT_LINK` | expiração + 7 dias (limpeza) |

### Tabela `api_keys`

Modelo espelhado de `Atlas-Hub-V2/backend/src/shared/api-token`:

| Atributo     | Uso                     |
| ------------ | ----------------------- |
| `tokenHash`  | PK, SHA-256             |
| `tokenId`    | ULID                    |
| `name`       | nome                    |
| `ownerId`    | usuário Cognito         |
| `ownerEmail` | e-mail do owner         |
| `permission` | `read` ou `write`       |
| `prefix`     | primeiros 12 caracteres |
| `createdAt`  | criação                 |
| `expiresAt`  | expiração opcional      |
| `lastUsedAt` | último uso              |
| `revokedAt`  | revogação               |

Índice `ownerId-createdAt-index` para listagem por owner.

### Tabela `audit`

| Atributo     | Uso                                                                                                                        |
| ------------ | -------------------------------------------------------------------------------------------------------------------------- |
| `auditId`    | PK, ULID                                                                                                                   |
| `action`     | `CONNECTION_DELETE`, `CONNECTION_PAIR`, `API_KEY_CREATE`, `API_KEY_REVOKE`, `JOB_RESOLVE`, `JOB_REQUEUE`, `MESSAGE_REVEAL` |
| `actorId`    | usuário Cognito                                                                                                            |
| `actorEmail` | e-mail do ator                                                                                                             |
| `targetId`   | ID do recurso                                                                                                              |
| `createdAt`  | ISO                                                                                                                        |
| `metadata`   | dados sem segredos                                                                                                         |
| `ttl`        | 180 dias                                                                                                                   |

Índice `actorId-createdAt-index` para auditoria por administrador.

## 5. SQS

Fila FIFO:

```text
atlas-hub-wpp-connector-outbound-${stage}.fifo
```

DLQ:

```text
atlas-hub-wpp-connector-outbound-dlq-${stage}.fifo
```

Configuração:

| Item                     | Valor                            |
| ------------------------ | -------------------------------- |
| `MessageGroupId`         | `outbound`                       |
| `MessageDeduplicationId` | `messageId#<attempts>`           |
| `VisibilityTimeout`      | 960s                             |
| `maxReceiveCount`        | 20                               |
| Retenção                 | 4 dias                           |
| Conteúdo do corpo        | somente `{ "messageId": "..." }` |

`maxReceiveCount: 20` evita DLQ indevida quando o WhatsApp está temporariamente não pareado ou reconectando.

## 6. Idempotência

- Chave composta: `apiKeyId + idempotencyKey`.
- Item dedicado em `state` + `TransactWriteItems`.
- Se a chave já existir, retornar o job existente.
- A SQS usa `messageId#<attempts>` como deduplicação, permitindo requeue após falha.
- O worker verifica o status antes de enviar.
- Sem `idempotencyKey`, cada requisição cria um job novo.
- O item de idempotência tem TTL de 30 dias.

## 7. Status e transições

```text
QUEUED -> PROCESSING -> SENDING -> SENT
                    \-> RETRYING -> PROCESSING
                    \-> FAILED
                    \-> UNKNOWN -> SENT | FAILED (manual)
```

- `SENDING` antes de chamar o Baileys.
- Se o worker cair em `SENDING`, o retry marca `UNKNOWN` e não reenvia automaticamente.
- `POST /admin/jobs/{id}/resolve` decide o destino de `UNKNOWN`.
- Toda transição manual é auditada.
