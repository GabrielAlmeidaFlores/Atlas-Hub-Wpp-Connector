# 55 — Plano: confirmação de entrega (`DELIVERED`), webhook `message.delivered` e movimentação de card no board

**Status:** revisão 5 — inclui o webhook genérico de mensagem recebida (`message.received`) com roteamento abstrato pelo último endpoint do contato, além de entrega confirmada + `card.move`.
**Data:** 2026-12-15; revisões 2026-12-14 conforme decisões do usuário.
**Repositório:** `project/Atlas-Hub-Wpp-Connector`.
**Escopo:** validar entrega real da mensagem via ACK do WhatsApp e, somente após confirmação `DELIVERED`/`READ`, emitir `message.delivered` para o endpoint de automação do board de Leads de PRD, que move o card de "Pendente Contato" para "Contato Feito".

> Nota histórica: as revisões `56`–`59` avaliaram a versão anterior deste plano, centrada em `conversation.started` (mensagem inbound). A decisão final do produto combina o fluxo de entrega confirmada (`message.delivered`, `card.move`) com o evento genérico de mensagem recebida (`message.received`) descrito na §19. `conversation.started` continua fora do escopo; o evento genérico de recebimento é `message.received`.

## 1. Objetivo e fluxo desejado

```text
1. Card do lead já existe no board de Leads de PRD, na coluna "Pendente Contato"
2. Quem envia a mensagem chama o WPP Connector com metadata.cardId do card
3. Connector envia pelo WhatsApp; status inicial = ACCEPTED (NÃO é entregue)
4. WhatsApp entrega no aparelho do contato e envia ACK de entrega (DELIVERY_ACK)
5. Connector marca o job como DELIVERED (ou READ, que também confirma entrega)
6. Connector emite webhook message.delivered com body.message.metadata.cardId
7. Webhook chama POST https://<api-prd>/automations/{automationId}
   Authorization: Bearer autm_...
   Idempotência configurada em body.deliveryId
8. Automação do board executa card.move:
   cardId   ← body.message.metadata.cardId (obrigatório)
   columnId ← columnId fixo da coluna "Contato Feito" em PRD
9. Card sai de "Pendente Contato" e vai para "Contato Feito"
```

O Connector continua genérico: ele apenas confirma a entrega e emite o evento; a ação no board fica na automação do board.

## 2. Decisões fechadas

| # | Decisão |
|---|---|
| 1 | “Entregue de fato” = status `DELIVERED` ou `READ` (o `READ` implica entrega). `ACCEPTED`/`SERVER_ACK` não contam como entregue |
| 2 | Automação do board só dispara em `message.delivered`, nunca em `message.accepted`/`message.sent` |
| 3 | `message.delivered` é emitido uma única vez por job na primeira confirmação de entrega (`DELIVERED` ou `READ` direto); ACKs duplicados/atrasados não repetem |
| 4 | `DELIVERY_UNKNOWN` significa “entrega não confirmada”, não falha definitiva; ACK tardio `DELIVERED`/`READ` deve promover o job e emitir `message.delivered` |
| 5 | Timeout de ACK não dispara `message.failed`; apenas `FAILED`/`INVALID_RECIPIENT` disparam `message.failed` |
| 6 | Webhook `message.delivered` carrega `message.metadata` opcional persistido no job (ex.: `cardId`) |
| 7 | Webhook é persistido em outbox no `StateTable` antes do publish SQS; falha de publish/reconexão não perde o evento; retry/DLQ/idempotência por `deliveryId` |
| 8 | Board automation configurada com ação `card.move`, `cardId ← body.message.metadata.cardId` e `columnId` fixo da coluna "Contato Feito" de PRD; idempotência `body.deliveryId` |
| 9 | Card precisa existir antes do envio; board automation só encontra card por `cardId`, não por telefone |
| 10 | Retenção/configuração: outbox TTL 30 dias; limites de metadata 4 KB/profundidade 3; chaves sensíveis proibidas |
| 11 | `conversation.started` e captura de inbound não fazem parte da v1 |

## 3. Comportamento atual verificado no repositório

- `backend/src/worker/queue/processor.ts`: após `sendMessage` retornar `messageId`, marca o job como `ACCEPTED` e dispara `message.accepted`. `ACCEPTED` não prova entrega.
- `backend/src/worker/delivery/ack-service.ts`: recebe `messages.update`; `DELIVERY_ACK` → `DELIVERED` (`message.delivered`); `READ`/`PLAYED` → `READ` (`message.read`); `ERROR` → `FAILED` (`message.failed`).
- `DELIVERY_UNKNOWN` é tratado como falha final em `isFinalFailure` e ranqueado acima de `DELIVERED`/`READ` em `STATUS_RANK`; ACK tardio de entrega é ignorado hoje.
- `backend/src/shared/messages/dynamo-job-repository.ts`: condições de `markDelivered`/`markRead` não incluem `DELIVERY_UNKNOWN`; updates de `DELIVERED`/`READ` não removem `errorCode`/`errorMessage` de timeout.
- `backend/src/functions/delivery-timeout-worker.ts`: após 30 min sem ACK marca `DELIVERY_UNKNOWN` e dispara `message.failed` (comportamento enganoso para “não confirmado”).
- `backend/src/providers/baileys/provider.ts`: escuta `messages.update`; não escuta `message-receipt.update`, que também traz recibos (`receiptTimestamp`, `deliveredDeviceJid`, `readTimestamp`, `playedTimestamp`).
- `backend/src/shared/messages/types.ts`/`schemas.ts`/`create-message.ts`: `MessageJob` não tem `metadata`; `POST /messages` e `webhook-ingest.ts` não aceitam/transportam metadata.
- `backend/src/shared/webhooks/payload.ts`: payload do webhook não tem `message.metadata`; `resolveStatusLabel` decide label pelo evento e cobre `ACCEPTED`/`DELIVERED`/`READ`/falhas.
- `backend/src/shared/webhooks/service.ts`: `dispatch` captura erro de `queue.publish`, apenas loga e retorna `void`; falha de publish pode perder o evento.
- `backend/src/shared/webhooks/worker.ts`: envia `Authorization: Bearer <secret>`, retry para `409/429/5xx/timeout`; todos os `409` são retry.
- `backend/src/shared/webhooks/queue.ts`: FIFO com `MessageDeduplicationId = deliveryId`; `deliveryId = <messageId>:<event>:<webhookId>`.
- `backend/src/shared/state/*`: `StateTable` tem TTL `ttl`; `listByPk` permite consultar itens por PK.
- Board automation (`project/Atlas-Hub-V2/docs/board-automations-api.md`): aceita Bearer `autm_...`, `Idempotency-Key` por header ou `idempotencyConfig.bodyPath`, ação `card.move` exige `cardId` e `columnId`; `404 CARD_NOT_FOUND` para card inexistente/arquivado; `409 IDEMPOTENCY_KEY_REUSED` para mesma chave com payload diferente; `409 IDEMPOTENCY_IN_PROGRESS` para execução em andamento.
- Endpoints (`backend/src/shared/endpoints/*`): paths exigem raiz (`body.`, `headers.`, etc.); `endpointPathSchema` pode validar `metadataPath`.

## 4. Escopo

### Incluído

- Semântica de entrega: `DELIVERED`/`READ` como única confirmação real.
- Aceitação de ACK tardio após `DELIVERY_UNKNOWN` e emissão única de `message.delivered`.
- `READ` direto como confirmação de entrega (sem `DELIVERED` anterior) sem duplicar eventos.
- Escuta de `message-receipt.update` além de `messages.update` no provider/daemon/Lambda.
- Timeout sem disparar `message.failed` para `DELIVERY_UNKNOWN`; métricas de não confirmados.
- `metadata` opcional no envio/job (`POST /messages` e `/hooks/{slug}` via `metadataPath`).
- `message.metadata` no payload do webhook e labels corretos.
- Outbox durável no `StateTable` para webhooks, com reconciliador de publish.
- Tratamento de `409` do board (`IDEMPOTENCY_IN_PROGRESS` retry; `IDEMPOTENCY_KEY_REUSED` permanente).
- Configuração documentada da automação `card.move` no board de Leads de PRD.
- UI/admin, docs, testes e rollout.

### Fora do escopo

- `conversation.started` e correlação conversacional/inbound por conversa (o recebimento genérico é tratado na §19).
- Localizar card por telefone; o board automation só usa `cardId`.
- Criar card no board a partir do Connector.
- Responder mensagens automaticamente.
- Garantir entrega quando não há ACK (WhatsApp não oferece consulta de status por API).
- Reenvio automático de mensagens sem confirmação (decisão operacional futura).

## 5. Semântica de entrega e regras de confirmação

| Status | Significado | Conta como entregue? | Dispara `message.delivered`? |
|---|---|---|---|
| `ACCEPTED` | Protocolo/WhatsApp aceitou o envio; retornou `messageId` | Não | Não |
| `SERVER_ACK` | Servidor do WhatsApp recebeu | Não | Não |
| `DELIVERED` | ACK de entrega ao aparelho do contato | Sim | Sim (uma vez) |
| `READ` | Lido pelo contato; implica entrega | Sim | Sim se ainda não confirmado; além de `message.read` |
| `DELIVERY_UNKNOWN` | Passou o timeout sem confirmação | Não | Não (pode ser promovido depois) |
| `FAILED` | Erro de envio/entrega | Não | Não |
| `INVALID_RECIPIENT` | Número inválido/sem WhatsApp | Não | Não |
| `SENT` (legado/grupo) | Aceito; sem prova de entrega individual | Não | Não (grupo sem ACK individual confiável na v1) |

Regras:

- Jobs de grupo (`to` terminado em `@g.us`) não disparam `message.delivered` na v1; permanecem `SENT` no fallback de timeout como hoje.
- “Entregue” para integração de board = `deliveredAt` definido e status `DELIVERED` ou `READ`.
- UI/API devem exibir claramente `ACCEPTED` como “aceito/aguardando confirmação”, não como entregue; `DELIVERY_UNKNOWN` como “sem confirmação de entrega”.

## 6. Processamento de ACK e confiabilidade

### 6.1 Promoção de ACK tardio e `READ` direto

Alterar `backend/src/worker/delivery/ack-service.ts` e `backend/src/shared/messages/dynamo-job-repository.ts`:

1. `STATUS_RANK`: apenas `FAILED` e `INVALID_RECIPIENT` são terminais/falha final; `DELIVERY_UNKNOWN` passa a ter rank de “não confirmado” abaixo de `DELIVERED`/`READ` (ex.: `ACCEPTED/SENT=1`, `SERVER_ACK=2`, `DELIVERY_UNKNOWN=2`, `DELIVERED=3`, `READ=4`, `FAILED/INVALID_RECIPIENT=5`).
2. `isFinalFailure` remove `DELIVERY_UNKNOWN`; `applyMessageAck` aceita transições `DELIVERY_UNKNOWN → DELIVERED` e `DELIVERY_UNKNOWN → READ`.
3. Condições DynamoDB:
   - `CONDITION_DELIVERED` inclui `DELIVERY_UNKNOWN` e permanece válida para `ACCEPTED`/`SERVER_ACK`/`SENT`;
   - `CONDITION_READ` inclui `DELIVERY_UNKNOWN` além dos estados atuais;
   - `UPDATE_DELIVERED`/`UPDATE_READ` removem `errorCode`, `errorMessage` (limpa texto de timeout) além de `textPreview`;
   - `markDeliveryUnknown` continua valendo só para `ACCEPTED`/`SERVER_ACK`; não sobrescreve estados já confirmados.
4. Emissão de evento:
   - primeira transição para `DELIVERED` (de qualquer estado não confirmado): dispatch `message.delivered` com o job atualizado (`status=DELIVERED`, `deliveredAt`);
   - transição direta para `READ` quando `job.deliveredAt` ainda não existe: definir `deliveredAt=updatedAt`, dispatch `message.delivered` uma vez com o job atualizado (`status=READ`, `deliveredAt`) e depois dispatch `message.read` (comportamento atual preservado);
   - `READ` após `DELIVERED` (job já tinha `deliveredAt`): apenas `message.read`, sem novo `message.delivered`;
   - `DELIVERED`/`READ` duplicados ou stale (`targetRank <= rank atual`): ignorados;
   - `FAILED`/`INVALID_RECIPIENT` permanecem terminais.
5. `deliveryId` do `message.delivered` continua `<jobId>:message.delivered:<webhookId>`; a idempotência do outbox/board evita duplicidade em concorrência entre `messages.update` e `message-receipt.update`.

### 6.2 Captura de recibos (`message-receipt.update`)

- Estender `WhatsAppSocket.onMessagesUpdate` (ou adicionar `onMessageReceipts` que reutilize o mesmo listener de ACK) para escutar `message-receipt.update` no provider Baileys.
- Mapear cada `MessageUserReceiptUpdate` para `WhatsAppMessageUpdate`:
  - `receipt.readTimestamp` > 0 ou `receipt.playedTimestamp` > 0 → `WHATSAPP_ACK_READ`;
  - `receipt.receiptTimestamp` > 0 ou `receipt.deliveredDeviceJid.length > 0` → `WHATSAPP_ACK_DELIVERY`;
  - demais casos → ignorar.
- Callback não pode lançar exceção nem bloquear o socket; erros logados com `providerMessageId`/`messageId` sem telefone.
- Testes unitários do mapper e integração do listener no daemon e no Lambda fallback.

### 6.3 Timeout de ACK

- `deliveryTimeoutWorker` continua marcando `ACCEPTED`/`SERVER_ACK` antigos como `DELIVERY_UNKNOWN` (timeout configurável por `DELIVERY_ACK_TIMEOUT_SECONDS`, default atual 1800s), mas **não dispara `message.failed`** para `DELIVERY_UNKNOWN`; apenas incrementa métrica/log `delivery_unknown`.
- `message.failed` fica reservado para `FAILED` e `INVALID_RECIPIENT` reais.
- O job em `DELIVERY_UNKNOWN` não é reenviado automaticamente (continua terminal para envio), mas pode ser promovido por ACK tardio conforme §6.1.
- Logs/métricas: contagem de `DELIVERY_UNKNOWN`, tempo entre `acceptedAt` e `deliveredAt`, jobs `ACCEPTED` sem confirmação.

### 6.4 Limitação de captura

- A confirmação depende do socket do WhatsApp receber `messages.update`/`message-receipt.update`. O daemon local persistente é a fonte confiável; o Lambda fallback só escuta durante o batch.
- Se o daemon estiver offline no momento do ACK, o evento pode não ser capturado; o job fica `ACCEPTED`/`DELIVERY_UNKNOWN` e o card não se move. Mitigações operacionais: manter o daemon sempre ativo (launchd `KeepAlive`), monitorar heartbeat e alertas de heartbeat/daemon; não presumir entrega sem ACK.

## 7. Metadata opcional no envio e no endpoint

### 7.1 Contrato

`POST /messages`:

```json
{
  "to": "+5515997752074",
  "text": "Olá...",
  "idempotencyKey": "lead-123",
  "metadata": {
    "cardId": "uuid-do-card-no-board",
    "leadId": "123"
  }
}
```

Endpoint `/hooks/{slug}`: adicionar campo opcional `metadataPath` ao `EndpointMapping`, validado com `endpointPathSchema` (raiz obrigatória; exemplos válidos `body.metadata` ou `body.lead.meta`; `metadata` sem raiz é inválido).

Regras:

- `metadataPath` ausente no endpoint: job sem metadata;
- path presente e inexistente no payload: job sem metadata;
- path presente com valor existente que não passe em `metadataSchema`: `VALIDATION_ERROR` com path do campo, inclusive no dry-run/teste;
- valor copiado para `EndpointMappingResult.metadata` e repassado por `webhook-ingest.ts` ao `enqueueMessage`.

### 7.2 Validação `metadataSchema` (Zod)

- objeto JSON simples; profundidade máxima 3; JSON serializado máximo 4096 bytes;
- valores permitidos: string, number finito, boolean, null, array/objeto dentro do limite de profundidade;
- rejeitar (case-insensitive, em qualquer nível) chaves `token`, `secret`, `password`, `apikey`, `api_key`, `authorization`, `credential`, `credentials`;
- persistir no job (`MessageJob.metadata`) em `buildJobItem`/repositórios memória e DynamoDB;
- em `idempotencyKey` repetida, retornar o job existente e ignorar nova metadata (documentar/testar nos dois caminhos).

### 7.3 Dados de entrada no job

Adicionar `metadata?: Record<string, unknown>` em `MessageJob`, `CreateQueuedJobInput`, `EnqueueMessageInput`, `sendMessageSchema`, `webhook-ingest.ts`, `messages-create.ts`, `create-message.ts`, `dynamo-job-repository.ts`, `memory-job-repository.ts` e `messageJobSchema`.

## 8. Webhook `message.delivered` e payload

- Evento já existente `message.delivered`; adicionar `message.metadata` ao payload de `buildWebhookPayload` quando o job tiver metadata.
- `statusLabel` deve ser coerente com `job.status`/evento:
  - `message.delivered` com status `DELIVERED`: “Mensagem entregue ao destinatário”;
  - `message.delivered` com status `READ` (READ direto): “Mensagem lida pelo destinatário”;
  - manter labels existentes para `message.accepted`/`message.sent`/`message.read`/`message.failed`/`INVALID_RECIPIENT`/`DELIVERY_UNKNOWN`; adicionar `WEBHOOK_STATUS_LABEL_SERVER_ACK`.
- Payload mínimo esperado:

```json
{
  "event": "message.delivered",
  "deliveryId": "<jobId>:message.delivered:<webhookId>",
  "version": 1,
  "occurredAt": "2026-12-15T12:00:00.000Z",
  "source": { "endpointId": "...", "slug": "...", "name": "..." },
  "message": {
    "messageId": "01J...",
    "providerMessageId": "3EB0...",
    "status": "DELIVERED",
    "statusLabel": "Mensagem entregue ao destinatário",
    "to": "+5515997752074",
    "leadName": "Maria Bella",
    "textPreview": "...",
    "metadata": { "cardId": "uuid-do-card-no-board" },
    "attempts": 1,
    "acceptedAt": "...",
    "deliveredAt": "..."
  }
}
```

- `message.text` (outbound) continua controlado por `includeText`; `message.to` por `includeRecipient`; `metadata` só aparece se existir.
- Nunca logar `metadata` completa com dados sensíveis, header de autorização, token `autm_` ou texto completo.

## 9. Outbox durável, retry e idempotência

### 9.1 Outbox no StateTable

Para evitar perda quando `queue.publish` falha, `WebhookService.dispatch` (ou novo método `dispatchDurable`) passa a persistir cada entrega antes de publicar:

- item no `StateTable`: `pk="WEBHOOK_OUTBOX"`, `sk=<deliveryId>`, `ttl=<now+30 dias em epoch seconds>`;
- campos: `deliveryId`, `endpointId`, `webhookId`, `event`, `payload` (payload completo imutável), `status` (`PENDING`/`FAILED`), `attempts`, `nextAttemptAt`, `lastError?`, `createdAt`, `updatedAt`, `failedAt?`;
- criação condicional (`attribute_not_exists(pk)`), para que uma segunda chamada com mesmo `deliveryId` não sobrescreva payload já persistido;
- após persistir, tentar `WebhookQueue.publish`; em sucesso atualizar/remover item do outbox (ou marcar `PUBLISHED` e remover); em falha manter `PENDING`, incrementar `attempts`, `lastError` sanitizado e `nextAttemptAt = now + backoff(attempts)` (`WEBHOOK_OUTBOX_RETRY_BASE_SECONDS=30`, `WEBHOOK_OUTBOX_RETRY_MAX_SECONDS=3600`);
- após `WEBHOOK_OUTBOX_MAX_ATTEMPTS=20`, marcar `status=FAILED`, `failedAt`, log estruturado/alerta; não publicar mais automaticamente.

### 9.2 Reconciliador de outbox

- Nova Lambda `webhookOutboxReconciler` agendada a cada 5 minutos (`rate(5 minutes)`), role mínimo: `StateTable` Query/GetItem/PutItem/DeleteItem/UpdateItem, `EndpointsTable` GetItem, `WebhookQueue` SendMessage.
- Consulta `StateRepository.listByPk("WEBHOOK_OUTBOX")`, filtra `status=PENDING` e `nextAttemptAt <= now` (ordem de `nextAttemptAt`; lotes/páginas limitados `WEBHOOK_OUTBOX_BATCH_LIMIT=100`, `WEBHOOK_OUTBOX_MAX_PAGES=10`), republica exatamente o `payload` armazenado; sucesso remove o item; falha aplica o mesmo backoff/FAILED.
- Itens `FAILED` não são reconsultados como pendentes; geram métrica/alarme para intervenção.

### 9.3 Tratamento do board

- `WebhookQueue` FIFO/DLQ e worker existentes continuam responsáveis pelo HTTP; `409`:
  - `IDEMPOTENCY_IN_PROGRESS` → retry normal;
  - `IDEMPOTENCY_KEY_REUSED` → permanente (`WEBHOOK_SEND_PERMANENT`, sem retry);
  - demais `409`, `429`, `5xx`, timeout → retry;
- worker deve ler o código de erro do corpo JSON do 409 sem logar o corpo completo;
- `404 CARD_NOT_FOUND` e `400 VALIDATION_ERROR` (ex.: `cardId` ausente) são permanentes: log/alerta operacional, sem retry infinito;
- `403` (token inválido/automação desativada/board arquivado) é permanente: alertar configuração.
- O payload persistido no outbox é imutável; retries reutilizam o mesmo `deliveryId`/payload, compatível com idempotência do board.

## 10. Integração com o board de Leads (PRD)

### 10.1 Configuração do endpoint no Connector (PRD)

```text
URL: https://<api-board-prd>/automations/<automationId>
Secret/API key: autm_<token da automação>
Evento: message.delivered
includeRecipient: true (recomendado para auditoria)
includeText: false (padrão; não é necessário para mover card)
```

O token `autm_...` deve atender `ENDPOINT_WEBHOOK_SECRET_MIN_LENGTH=16` e `MAX_LENGTH=256`; a URL pública do API Gateway deve passar em `isAllowedWebhookUrl`.

### 10.2 Configuração da automação no board de PRD

```text
Ação: card.move
Idempotência: source=body, bodyPath=deliveryId
Mapeamentos:
  cardId   ← body.message.metadata.cardId   (required=true)
  columnId ← fixed <columnId da coluna "Contato Feito" em PRD> (required=true)
  position ← opcional (fixo 0 ou omitido)
```

Pré-condições:

- o card precisa existir no board de PRD e estar na coluna "Pendente Contato" antes do envio;
- quem cria o card no board deve obter o `cardId` e enviá-lo no campo `metadata.cardId` ao Connector;
- `card.update`/`card.move`/`card.upsert` do board não localizam card por telefone; sem `cardId` a automação falha com `VALIDATION_ERROR` e o card não se move;
- IDs de coluna, tokens e URLs de PRD não devem ser usados em dev (e vice-versa).

### 10.3 Efeitos esperados

- Sucesso: `200` do board → card movido; log `message.delivered` + `deliveryId`/`messageId`/status HTTP.
- Sem `metadata.cardId`: nenhuma movimentação; alerta operacional.
- Entrega não confirmada (`ACCEPTED`/`SERVER_ACK`/`DELIVERY_UNKNOWN`) ou falha: card permanece em "Pendente Contato".
- Replay/retry do mesmo `deliveryId`: board retorna resposta idempotente sem duplicar a movimentação.

## 11. UI, API administrativa e documentação

### Mensagens/Jobs

- Adicionar `metadata` em `POST /messages` e via `metadataPath` no endpoint.
- Exibir na tela de Jobs: status com semântica clara (`Aceito/aguardando confirmação`, `Entregue`, `Lido`, `Sem confirmação de entrega`, `Falha`), `acceptedAt`, `deliveredAt`, `readAt`, `errorCode`/`errorMessage`.
- Admin jobs (`toJobView`) pode expor `metadata`/`deliveredAt`/`readAt`; não expor em logs.

### Endpoints

- Adicionar `metadataPath` no editor de endpoints (`EndpointMapping`, validação, UI, dry-run) com exemplos `body.metadata`/`body.lead.meta`.
- Exibir instrução da integração `message.delivered` → `card.move` do board e aviso de que o botão **Testar webhook** é um POST real; para URLs `/automations/` exigir confirmação e enviar payload de exemplo compatível (`event=message.delivered`, `metadata.cardId` fictício) em vez de `message.sent` silencioso.

### Documentação (obrigatória)

- Atualizar `CHANGELOG.md` registrando a mudança de semântica de entrega e o fluxo de movimentação.
- Criar/atualizar runbook `docs/runbooks/DELIVERED-CARD-MOVE.md` com configuração do endpoint PRD, automação `card.move`, coluna/columnId, diagnóstico de `blocked`/`CARD_NOT_FOUND`/`IDEMPOTENCY_KEY_REUSED`, métricas e procedimento de retry manual.
- Documentar `metadata`/`metadataPath`, payload `message.delivered`, status de entrega e a limitação de captura de ACK (daemon online).
- Atualizar `.env.local.example` e `.env.worker.example` com novas variáveis.

## 12. Infraestrutura e configuração

- `backend/serverless.yml`:
  - nova Lambda `webhookOutboxReconciler` (`rate(5 minutes)`, timeout 120s, memória compatível) e role mínimo (`StateTable` leitura/escrita, `EndpointsTable` leitura, `WebhookQueue` SendMessage);
  - env/provider: `WEBHOOK_OUTBOX_MAX_ATTEMPTS` (20), `WEBHOOK_OUTBOX_RETRY_BASE_SECONDS` (30), `WEBHOOK_OUTBOX_RETRY_MAX_SECONDS` (3600), `WEBHOOK_OUTBOX_BATCH_LIMIT` (100), `WEBHOOK_OUTBOX_MAX_PAGES` (10), `DELIVERY_ACK_TIMEOUT_SECONDS` (default 1800);
  - métricas de log/alarmes CloudWatch no `OpsAlarmTopic`: `WebhookOutboxFailedAlarm`, `WebhookOutboxPendingAgeAlarm`, `DeliveryUnknownBacklogAlarm` (e manter `WebhookDlqVisibleAlarm`);
  - IAM existente de `OutboundWorkerLambdaRole`/`MessagesCreateLambdaRole`/`Endpoint` roles precisa apenas de `StateTable` para outbox no worker (`OutboundWorkerLambdaRole` já acessa StateTable; validar); webhook worker continua com role existente; `webhookOutboxReconciler` recebe role própria;
  - `deliveryTimeoutWorker` não precisa de novas permissões; continua usando `JobsTable`/`EndpointsTable`/`StateTable`/`WebhookQueue`.
- Daemon local: `daemon-main.ts`/`worker/index.ts` instanciam `WebhookService` com outbox e o listener de recibos; `worker:daemon:build`/`scripts/worker-local-install.sh` já empacotam `daemon-main.ts`; validar `.env.worker` com novas variáveis.

## 13. Arquivos previstos

```text
backend/src/providers/whatsapp/types.ts
backend/src/providers/baileys/provider.ts
backend/src/shared/core/constants.ts
backend/src/shared/core/env.ts
backend/src/shared/messages/types.ts
backend/src/shared/messages/schemas.ts
backend/src/shared/messages/create-message.ts
backend/src/shared/messages/job-repository.ts
backend/src/shared/messages/dynamo-job-repository.ts
backend/src/shared/messages/memory-job-repository.ts
backend/src/functions/messages-create.ts
backend/src/functions/webhook-ingest.ts
backend/src/shared/endpoints/types.ts
backend/src/shared/endpoints/validation.ts
backend/src/shared/endpoints/mapping.ts
backend/src/shared/endpoints/service.ts
backend/src/functions/admin-endpoints.ts
backend/src/functions/admin-jobs.ts
backend/src/shared/webhooks/types.ts
backend/src/shared/webhooks/payload.ts
backend/src/shared/webhooks/service.ts
backend/src/shared/webhooks/worker.ts
backend/src/shared/webhooks/queue.ts
backend/src/shared/webhooks/outbox.ts
backend/src/shared/webhooks/outbox-repository.ts
backend/src/shared/state/state-repository.ts
backend/src/shared/state/dynamo-state-repository.ts
backend/src/worker/delivery/ack-service.ts
backend/src/worker/queue/processor.ts
backend/src/worker/daemon.ts
backend/src/worker/daemon-main.ts
backend/src/worker/index.ts
backend/src/functions/delivery-timeout-worker.ts
backend/src/functions/webhook-outbox-reconciler.ts
backend/serverless.yml
backend/.env.local.example
backend/.env.worker.example
frontend/src/pages/JobsPage.tsx
frontend/src/pages/EndpointsPage.tsx
frontend/src/lib/api/types.ts
docs/runbooks/DELIVERED-CARD-MOVE.md
CHANGELOG.md
```

Testes novos/atualizados ficam ao lado dos módulos (`*.test.ts`, `*.integration.test.ts`) e no frontend (`*.test.tsx`).

## 14. Testes

### Semântica de entrega e ACK

- `sendMessage` retorna `messageId` → job `ACCEPTED`, não entregue; `message.delivered` não é emitido.
- `DELIVERY_ACK` (`messages.update` e `message-receipt.update`) → `DELIVERED`, `message.delivered` emitido uma vez.
- `READ` direto a partir de `ACCEPTED`/`SERVER_ACK`/`DELIVERY_UNKNOWN` → `READ`, `deliveredAt` definido, `message.delivered` emitido uma vez e `message.read` emitido.
- `READ` após `DELIVERED` → só `message.read`, sem novo `message.delivered`.
- ACK tardio `DELIVERED`/`READ` após `DELIVERY_UNKNOWN` → promove status, limpa `errorCode`/`errorMessage`, emite `message.delivered`; ACK de falha após `DELIVERED`/`READ` não rebaixa.
- ACK duplicado/stale não duplica evento (`markDelivered`/`markRead` retornam false ou rank bloqueia).
- `ERROR` → `FAILED` e `message.failed`; `INVALID_RECIPIENT` permanece terminal.
- Timeout de `ACCEPTED`/`SERVER_ACK` → `DELIVERY_UNKNOWN` sem `message.failed`; job continua promovível por ACK.
- `message-receipt.update` mapper: `receiptTimestamp`/`deliveredDeviceJid` → `DELIVERY_ACK`; `readTimestamp`/`playedTimestamp` → `READ`; campos ausentes ignorados; provider não derruba socket.
- Jobs de grupo não disparam `message.delivered` na v1.

### Payload e metadata

- `POST /messages` aceita e persiste `metadata`; endpoint aceita via `metadataPath` (`body.metadata`/`body.lead.meta`); `metadataPath` sem raiz rejeitado; metadata inválida → `VALIDATION_ERROR` (inclusive dry-run).
- Limites: profundidade > 3, > 4096 bytes, tipos inválidos, chaves proibidas case-insensitive rejeitados.
- `idempotencyKey` duplicada retorna job existente ignorando nova metadata.
- Payload `message.delivered` contém `message.metadata.cardId`, `deliveredAt`, `status`/`statusLabel` coerente; `includeRecipient`/`includeText` respeitados; sem metadata não aparece campo.
- `resolveStatusLabel` cobre `SERVER_ACK`, `DELIVERED`, `READ`, `DELIVERY_UNKNOWN`, `FAILED`, `INVALID_RECIPIENT`, `SENT` legado.

### Outbox/webhook

- `WebhookService.dispatch` persiste item no `StateTable` antes do publish; publish OK remove item; publish falha mantém `PENDING` com `nextAttemptAt` futuro; retry do reconciliador republica payload idêntico e remove no sucesso.
- Criação condicional evita sobrescrever payload existente para o mesmo `deliveryId`.
- Backoff/limite: após `WEBHOOK_OUTBOX_MAX_ATTEMPTS` item vira `FAILED`, não é reconsultado; log/alarme.
- Worker: `409 IDEMPOTENCY_IN_PROGRESS` retry; `409 IDEMPOTENCY_KEY_REUSED` permanente; `404 CARD_NOT_FOUND`/`400 VALIDATION_ERROR`/`403` permanentes; 429/5xx/timeout retry; DLQ continua.
- Idempotência ponta a ponta com board dev: replay do mesmo `deliveryId` não duplica movimento.

### UI/qualidade/integração dev

- UI Jobs exibe status/labels e datas corretas; Endpoint editor valida `metadataPath`; teste de webhook para `/automations/` exige confirmação e envia payload de exemplo `message.delivered` com metadata.
- `cd backend && npm run lint && npm run build && npm test && npm run format:check && npm run package:dev`.
- `cd frontend && npm run lint && npm run build && npm test`.
- Integração dev:
  1. Criar board/automação de teste com `card.move` e card na coluna origem; configurar endpoint dev com URL da automação, token `autm_`, evento `message.delivered`, `includeRecipient=true`, idempotência `body.deliveryId`.
  2. Enviar mensagem de teste com `metadata.cardId` do card.
  3. Confirmar que enquanto `ACCEPTED` o card não move; após responder/entregar no celular de teste e chegar `DELIVERED`, webhook chega e card move para a coluna destino uma única vez.
  4. Simular `DELIVERY_UNKNOWN` e depois ACK `DELIVERED` tardio → card move ao confirmar.
  5. Reenviar mesmo `deliveryId`/payload → board retorna replay idempotente sem duplicar; simular falha 5xx e confirmar retry/DLQ/outbox.
  6. Limpar dados de teste.

## 15. Riscos e limitações

- **Sem ACK não há prova de entrega:** `ACCEPTED`/`SERVER_ACK` não confirmam; `DELIVERY_UNKNOWN` fica sem confirmação; card não move.
- **Daemon offline:** ACK pode ser perdido; manter daemon online e monitorar heartbeat; Lambda fallback só cobre o batch.
- **Timeout curto:** 30 min pode gerar `DELIVERY_UNKNOWN` para contatos offline; com promoção de ACK tardio, a entrega posterior ainda move o card quando o ACK chegar.
- **`cardId` obrigatório:** sem `metadata.cardId` a automação não localiza o card; card precisa existir antes do envio.
- **Ambiente PRD:** token/columnId/URL de PRD separados de dev; erro de configuração gera 403/400 permanentes e alerta.
- **Outbox/duplicidade:** outbox persistido + `deliveryId` idempotente evitam perda/duplicação; payload imutável evita `409 IDEMPOTENCY_KEY_REUSED`.
- **Privacidade:** metadata validada com limites/chaves proibidas, logs sem PII/texto completo/segredos, TTL 30 dias para outbox.

## 16. Critérios de aceite

1. Somente `DELIVERED`/`READ` confirmam entrega; `ACCEPTED`/`SERVER_ACK`/`DELIVERY_UNKNOWN` não disparam `message.delivered`.
2. ACK tardio após `DELIVERY_UNKNOWN` promove o job e emite `message.delivered` uma única vez.
3. `READ` direto confirma entrega sem duplicar `message.delivered`; `READ` após `DELIVERED` não repete.
4. Timeout marca `DELIVERY_UNKNOWN` sem disparar `message.failed`.
5. `message-receipt.update` é capturado e mapeado corretamente sem derrubar o socket.
6. `message.delivered` inclui `message.metadata.cardId`, `deliveredAt` e labels coerentes.
7. Outbox no `StateTable` garante entrega do webhook mesmo com falha de publish SQS; retries usam payload idêntico/`deliveryId` e não duplicam movimento no board.
8. Automação de PRD executa `card.move` de "Pendente Contato" para "Contato Feito" usando `body.message.metadata.cardId` e `columnId` fixo, com `body.deliveryId` como idempotência.
9. Erros permanentes do board (`404 CARD_NOT_FOUND`, `400`, `403`, `409 IDEMPOTENCY_KEY_REUSED`) não entram em retry infinito e geram log/alerta.
10. UI/admin/documentação/runbook/CHANGELOG atualizados; comandos de qualidade passam.
11. Integração dev validada com entrega real e replay idempotente sem duplicidade.

## 17. Fases de entrega

1. **Semântica de entrega/ACK:** provider (`message-receipt.update`), ack-service/repositórios (ACK tardio, READ direto, emissão única), timeout sem `message.failed`, testes unitários/handlers.
2. **Metadata:** schemas Zod, `POST /messages`, `metadataPath` em endpoints, payload `message.delivered`, `resolveStatusLabel`, testes.
3. **Outbox durável:** outbox no `StateTable`, `WebhookService`, worker/409, `webhookOutboxReconciler`, IAM/serverless/alarmes, testes.
4. **UI/docs:** Jobs/Endpoints, aviso de teste, runbook, CHANGELOG, env examples.
5. **Deploy dev e validação:** automação `card.move` de teste, entrega real via celular, ACK tardio, retry/outbox, replay idempotente; limpar dados.
6. **PRD:** criar/configurar automação no board de Leads de PRD com `columnId` de "Contato Feito", token `autm_`, endpoint PRD apontando para `/automations/{automationId}`, validar com lead de teste e liberar somente após confirmação.

## 18. Rollout e rollback

- Deploy dev primeiro; confirmar métricas de ACK, ausência de `message.failed` indevido e outbox sem pendências antigas.
- PRD: configurar endpoint/automação do board de PRD; testar com um card/lead real controlado; confirmar movimento único e log de sucesso.
- Rollback: desativar/remover webhook `message.delivered` do endpoint (o Connector continua registrando status sem mover cards); reverter funções se necessário. O outbox no `StateTable` é aditivo e expira por TTL; não há migração destrutiva.
- Monitorar: `WebhookOutboxFailedAlarm`, `WebhookOutboxPendingAgeAlarm`, `DeliveryUnknownBacklogAlarm`, `WebhookDlqVisibleAlarm`, taxa de `DELIVERED/READ` sobre `ACCEPTED`, tempo médio até `DELIVERED` e erros 4xx do board.

## 19. Extensão — webhook genérico de mensagem recebida (`message.received`)

### 19.1 Evento e abstração

Adicionar `message.received` em `ENDPOINT_WEBHOOK_EVENTS`, seguindo o mesmo modelo genérico dos demais webhooks: o Connector emite o evento e o destino (ex.: automação do Atlas-Hub) decide a ação via configuração/mapping. Nenhum board/card é referenciado no Connector.

Payload genérico:

```json
{
  "event": "message.received",
  "deliveryId": "<providerMessageId>:message.received:<webhookId>",
  "version": 1,
  "occurredAt": "...",
  "source": { "endpointId": "...", "slug": "...", "name": "..." },
  "message": {
    "messageId": "<providerMessageId>",
    "providerMessageId": "<providerMessageId>",
    "status": "RECEIVED",
    "statusLabel": "Mensagem recebida do contato",
    "direction": "inbound",
    "from": "+5515997752074",
    "fromJid": "5515997752074@s.whatsapp.net",
    "messageType": "conversation",
    "receivedAt": "...",
    "textPreview": "...",
    "text": "somente quando includeText=true",
    "attempts": 1
  }
}
```

### 19.2 Captura e filtros

- Capturar `messages.upsert` no daemon persistente e no fallback Lambda.
- Processar somente `fromMe=false`, chat individual `@s.whatsapp.net`, com `key.id` válido; ignorar grupos, status, broadcast, LID não roteável e mensagens sem contato normalizável.
- Extrair `messageType`, texto/preview (`conversation`, `extendedTextMessage`, legendas de imagem/vídeo/documento) e `messageTimestamp` normalizado; falha de extração não derruba o socket.
- Deduplicação por `providerMessageId` no `StateTable` (`INBOUND_MESSAGE_DEDUPE`, TTL 30 dias).
- Processamento assíncrono no daemon; no Lambda fallback as promises de inbound são aguardadas com `Promise.allSettled` antes de encerrar o batch.

### 19.3 Roteamento abstrato

- O Connector mantém `INBOUND_CONTACT_ROUTE#<telefone>` no `StateTable` (TTL 180 dias) atualizado quando um job outbound é enfileirado por um endpoint (`/hooks/{slug}`), associando o contato ao último endpoint que falou com ele.
- Inbound de contato roteado é emitido para os webhooks desse endpoint inscritos em `message.received`; contatos sem rota são ignorados (sem broadcast para todos os endpoints).
- O envio usa o mesmo outbox durável, retry/DLQ, `Authorization: Bearer <secret>` e idempotência por `deliveryId` já usados em `message.delivered`.
- Integrações futuras podem assinar `message.received` e decidir qualquer ação no board sem alteração no Connector.

### 19.4 UI, testes e documentação

- Adicionar `message.received` às opções de eventos no editor de endpoints e ao union type do frontend.
- Atualizar `docs/runbooks/DELIVERED-CARD-MOVE.md`/documentação com a configuração de `message.received`, roteamento por último endpoint e exemplos de mapeamento no board.
- Testes: captura/filtros, normalização de contato, rota salva pelo ingest, roteamento pelo último endpoint, dedupe, `includeText`/preview, outbox/idempotência e ponta a ponta com webhook configurado.
- Critérios de aceite adicionais: `message.received` emitido uma vez por mensagem individual do contato roteado; nenhuma emissão para grupo/fromMe/status/sem rota; evento abstrato sem lógica de board no Connector.
