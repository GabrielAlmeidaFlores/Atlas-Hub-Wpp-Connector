# 56 — Revisão independente do plano 55: `conversation.started`

**Plano revisado:** `docs/implementation-plan/55-CONVERSATION-STARTED-WEBHOOK-PLAN.md`
**Repositório:** `project/Atlas-Hub-Wpp-Connector`
**Revisão do repositório:** branch `master`, commit `c7f2190`, com o plano 55 ainda não rastreado no working tree.
**Data da revisão:** 2026-12-14.
**Resultado:** **REJECTED** — existem achados High que impedem execução segura sem decisões e correções no plano.

## Escopo e limitações

Revisão somente leitura do plano 55 contra o código atual do WPP Connector e contra o contrato de automação de boards documentado em `project/Atlas-Hub-V2/docs/board-automations-api.md`.

Verificado por inspeção de código e configuração:

- provider Baileys e tipos de socket;
- daemon local, worker Lambda e `UnreadTracker`;
- jobs (`MessageJob`, schemas, repositórios DynamoDB/memória, GSIs e TTL);
- endpoints, webhooks de saída, fila FIFO, worker de webhook e payload;
- `deliveryTimeoutWorker`;
- `serverless.yml`, empacotamento e script de instalação do daemon;
- contrato público de automação do board (autenticação, idempotência, rate limit e mapeamento).

Não foi executado deploy, teste em AWS nem integração real com WhatsApp/board. O relatório não valida comportamento operacional; valida completude e viabilidade do plano.

## Resumo dos achados

| ID | Severidade | Título | Bloqueia? |
|---|---|---|---|
| F1 | High | Contradição entre `contactKey`, `to` e chaves DynamoDB quebra a correlação fallback | Sim |
| F2 | High | Reconciler não tem índice/caminho de consulta para jobs sem `conversationStatus` | Sim |
| F3 | High | Modelo de conversa por telefone ignora isolamento entre endpoints | Sim |
| F4 | High | Enfileiramento de webhook não transacional e payload instável com `deliveryId` fixo | Sim |
| F5 | High | `includeText=true` para inbound é incompatível com persistir apenas preview | Sim |
| F6 | High | `buildWebhookPayload` atual rotula `conversation.started` como falha | Sim |
| F7 | High | Fluxo de `metadata` omite ingestão por endpoint e arquivos centrais do job | Sim |
| F8 | High | Resolução LID→PN não está suportada por interfaces atuais nem especificada | Sim |
| F9 | Medium | Casos de deduplicação, timestamp de correlação e tipo de `messages.upsert` indefinidos | Não isoladamente |
| F10 | Medium | Ciclo de vida de `conversationStatus`, expiração e campos de ACK na conversa indefinido | Não isoladamente |
| F11 | Medium | Nomes de tabela, arquivos, variáveis de ambiente e rollback divergem do repositório | Não isoladamente |
| F12 | Medium | Estratégia de testes omite falhas críticas e regressões | Não isoladamente |
| F13 | Medium | Botão de teste de webhook pode executar automação do board com `message.sent` | Não isoladamente |
| F14 | Low | Validação de privacidade/segurança de `metadata` e logs ainda superficial | Não |

## Achados detalhados

### F1 — High — Contradição entre `contactKey`, `to` e chaves DynamoDB quebra a correlação fallback

**Evidência:**

- O plano define em §7.1 `PK: contactKey (telefone canônico E.164 em dígitos)` e `SK: META | INBOUND#<timestamp>#<messageId>`.
- O mesmo plano, em §9 passo 6, manda ler `CONVERSATION#<contactKey>/META`, chave diferente da definida em §7.1.
- Em §7.3 o plano define o GSI `to-createdAt-index` com `PK: to`, mas §9 passo 4 manda consultar esse índice por `contactKey`.
- No código atual, `sendMessageSchema` exige `to` no formato `+5515997752074` (`E164_PATTERN = /^\+[1-9]\d{7,14}$/` em `backend/src/shared/messages/schemas.ts`). `contactKey` em dígitos não é igual a `to` com `+`.
- Em §9 passo 2 a deduplicação é descrita por `(contactKey, messageId)`, mas a SK inclui `<timestamp>` antes de `<messageId>`; o mesmo `messageId` com timestamp diferente cria outro item.

**Impacto:** o fallback por telefone não encontra jobs reais, pois consulta `to = contactKey` com representações diferentes. A leitura da conversa usa uma chave que não existe na gravação. Reconexões/append podem duplicar inbound por diferença de timestamp.

**Remediação obrigatória:**

1. Definir uma única chave canônica de telefone e uma regra explícita de conversão (`+55...` ↔ `55...`).
2. Se o índice continuar com PK `to`, consultar com o formato exato de `to` ou gravar um atributo normalizado (`toNormalized`) e indexá-lo. A opção mais segura é índice por `toNormalized` em dígitos, preenchido na criação do job e retrocompatível via backfill.
3. Corrigir §9 para a mesma PK/SK definida em §7.1.
4. Deduplicar por `messageId` de forma independente do timestamp (por exemplo, item `INBOUND#<messageId>` ou item de deduplicação separado).

### F2 — High — Reconciler não tem índice/caminho de consulta para jobs sem `conversationStatus`

**Evidência:**

- O plano §13 item 1 exige buscar jobs em seis status com `conversationStatus` ausente e data anterior à janela.
- Em `backend/serverless.yml`, a tabela de jobs possui apenas `status-createdAt-index`, `status-updatedAt-index` e `providerMessageId-index`.
- O plano adiciona `to-createdAt-index` na tabela de jobs e `conversationStatus-updatedAt-index` apenas na tabela de conversas. Nenhum dos dois permite listar todos os jobs sem `conversationStatus`; `to-createdAt-index` exige um telefone específico.
- O índice de conversas tem PK `conversationStatus` e SK `updatedAt`; não permite consultar por `activeConversationExpiresAt`, necessário para expirar conversas.
- O plano usa `NO_REPLY` tanto em `conversationStatus` de conversa (§7.1) quanto em job (§7.2), sem definir onde esse estado vive nem como é derivado.

**Impacto:** o critério de aceite 7 (`NO_REPLY` após a janela) não é implementável de forma eficiente; a alternativa seria scan completo da tabela de jobs, caro e sujeito a timeout na Lambda. A expiração de conversas também exigiria scan.

**Remediação obrigatória:**

1. Escolher e especificar o mecanismo de busca: por exemplo, reutilizar `status-createdAt-index` por status elegível com corte de data e paginação para jobs antigos, filtrando `conversationStatus` ausente; ou criar GSI esparso próprio com atributo controlado.
2. Definir o atributo/índice de expiração de conversa (por exemplo, `activeConversationExpiresAt-index` ou consulta por status + ordenação de expiração).
3. Definir em qual entidade `NO_REPLY` é persistido e remover a ambiguidade em §7.1/§7.2/§13.
4. Incluir testes com paginação, lote cheio e itens antigos sem os novos campos.

### F3 — High — Modelo de conversa por telefone ignora isolamento entre endpoints

**Evidência:**

- O plano usa `PK: contactKey` apenas (§7.1); não inclui `endpointId` na chave nem no estado da conversa.
- `Conversation META` guarda um único `lastOutboundEndpointId`, `lastOutboundJobId` e `conversationId` (§7.1).
- O mesmo telefone pode receber mensagens por endpoints distintos no Connector; cada endpoint tem seus próprios webhooks e token de destino (`EndpointRecord.webhooks`, `backend/src/shared/endpoints/types.ts`).
- O envio do webhook usa o endpoint do job atribuído (§10.2 `source.endpointId`).

**Impacto:** se o mesmo contato receber jobs de endpoints A e B, uma conversa ativa de A suprime o `conversation.started` de B; ou a resposta é atribuída ao último job global e direcionada ao webhook de um endpoint diferente do esperado. É uma decisão de produto não resolvida que altera chave, índice e correlação.

**Remediação obrigatória:**

- Decidir explicitamente se a conversa é global por telefone ou por `(endpointId, contactKey)`.
- Recomendação: separar por endpoint quando houver mais de um endpoint ativo, ou documentar formalmente que a conversa é global e qual endpoint recebe o evento em caso de colisão. Se global, ainda é necessário definir o critério de escolha do endpoint e testar o cenário multiendpoint.

### F4 — High — Enfileiramento de webhook não transacional e payload instável com `deliveryId` fixo

**Evidência:**

- `WebhookService.dispatch` (`backend/src/shared/webhooks/service.ts`) captura o erro de `queue.publish`, apenas registra log e retorna `void`; o chamador não sabe que houve falha.
- O plano §9.6 grava a conversa como `ACTIVE` antes de enfileirar e diz que erros ficam `processed=false` para o reconciliador. Porém, no reprocessamento, o ramo "conversa ACTIVE" (§9 passo 6) apenas atualiza `lastInboundAt` e `inboundMessageCount` e não emite novamente o webhook. Não há estado de outbox por webhook nem indicação de como o reconciliador reenfileira.
- O payload atual recebe `occurredAt` calculado em `new Date(this.now()).toISOString()` (`WebhookService.dispatch`); o plano cria `conversationStartedAt = agora`. Um reprocessamento posterior gera payload diferente para o mesmo `deliveryId`.
- O board automation define `deliveryId` como chave de idempotência; pela doc `docs/board-automations-api.md`, mesma chave + payload diferente retorna `409 IDEMPOTENCY_KEY_REUSED`. O worker do Connector trata qualquer `409` como retry (`isRetryableStatus` em `backend/src/shared/webhooks/worker.ts`), levando a tentativas inúteis até DLQ.

**Impacto:** perda silenciosa de `conversation.started` quando o publish SQS falha, ou envenenamento de retry no board por payload divergente.

**Remediação obrigatória:**

1. Definir um outbox explícito por `(conversationId, webhookId)` com estado (`PENDING`, `ENQUEUED`, `FAILED`), tentativas e payload persistido ou entradas determinísticas.
2. Garantir que qualquer reenvio use o mesmo payload lógico (mesmo `occurredAt`/`conversationStartedAt`/demais campos) para o mesmo `deliveryId`.
3. Alterar o fluxo para registrar falha de enqueue de forma recuperável, e não apenas logar; reconciliador deve buscar outbox pendente, não apenas inbound `processed=false`.
4. Tratar `409` do board de forma diferenciada: `IDEMPOTENCY_IN_PROGRESS` é retry; `IDEMPOTENCY_KEY_REUSED` é permanente/operacional (alerta/log), não retry cego.

### F5 — High — `includeText=true` para inbound é incompatível com persistir apenas preview

**Evidência:**

- Decisão 7 e §7.1 determinam persistir apenas metadados e `inboundTextPreview` (e §10.2 diz preview limitado a 200 caracteres).
- §10.2 também determina: "texto completo inbound só é incluído se `includeText=true`".
- O payload de exemplo não mostra campo de texto completo inbound.
- A fila FIFO publica o payload já montado no momento do inbound; retries de SQS reusam esse payload. Mas o reconciliador, após reinício/perda, só terá o preview persistido em DynamoDB.

**Impacto:** o requisito `includeText=true` não é garantido para inbound; implementadores precisam adivinhar onde o texto completo vive, ou o texto completo é perdido em retries/reprocessamento. Também há risco de contradizer a política de privacidade adotada.

**Remediação obrigatória:**

- Escolher uma alternativa explícita:
  - **Recomendada para privacidade:** `includeText` continua controlando somente `message.text` (outbound); inbound no payload expõe apenas `inboundTextPreview`, e o plano deixa isso documentado.
  - Se texto completo inbound for requisito real, definir onde ele é armazenado (TTL, criptografia/acesso), o campo do payload, o tamanho máximo, e o comportamento quando o evento for reprocessado após persistência/expiração. Considerar o limite de 256 KB da mensagem SQS.

### F6 — High — `buildWebhookPayload` atual rotula `conversation.started` como falha

**Evidência:**

- `resolveStatusLabel` em `backend/src/shared/webhooks/payload.ts` decide o label pelo evento (`message.accepted`/`message.sent`, `message.delivered`, `message.read`) e depois por `job.errorCode`; para qualquer outro evento, retorna `WEBHOOK_STATUS_LABEL_FAILED` (`Falha no envio`).
- Um evento novo `conversation.started` com job `DELIVERED` cairia no fallback e seria enviado com `status: "DELIVERED"` e `statusLabel: "Falha no envio"`, a menos que o código seja alterado.
- O plano §10.2 manda reutilizar `buildWebhookPayload` e mostra exemplo com `status: DELIVERED`/`statusLabel: Mensagem entregue ao destinatário`, mas não inclui tarefa de alterar `resolveStatusLabel` nem define a semântica de `status`/`statusLabel` para esse evento.

**Impacto:** payloads de conversa podem chegar ao board com rótulo incorreto e enganoso; critério de aceite 4 fica ambíguo.

**Remediação obrigatória:**

- Especificar que `statusLabel` passa a derivar do `job.status` (ou adicionar caso explícito para `conversation.started`), cobrindo `ACCEPTED`, `SERVER_ACK`, `DELIVERED`, `READ`, `DELIVERY_UNKNOWN`, `SENT` legado e falhas.
- Definir se `error` aparece no payload de conversa quando o job está `DELIVERY_UNKNOWN`.
- Adicionar testes unitários de `buildWebhookPayload` para `conversation.started` em todos os status elegíveis.

### F7 — High — Fluxo de `metadata` omite arquivos e caminho de ingestão por endpoint

**Evidência:**

- O plano §14 diz aceitar `metadata` no `POST /messages` e em `sendMessageSchema`; §11 diz persistir no job.
- A lista de arquivos (§15) inclui `backend/src/shared/messages/types.ts`, `schemas.ts`, `job-repository.ts`, `dynamo-job-repository.ts` e `memory-job-repository.ts`, mas omite:
  - `backend/src/shared/messages/create-message.ts` (monta `CreateQueuedJobInput` e chama `jobs.createQueued`);
  - `backend/src/functions/messages-create.ts` (faz parse do body e chama `enqueueMessage`);
  - `backend/src/functions/webhook-ingest.ts` (caminho de ingestão por endpoint `/hooks/{slug}`, que também chama `enqueueMessage`).
- O fluxo por endpoint usa `EndpointMapping` (`to`, `leadName`, `text`, `variants`, `selection`, `idempotencyKey`) e `webhook-ingest.ts` não repassa metadata; o plano não define como o board/caller envia `metadata` nesse caminho.
- Em caso de `idempotencyKey` repetida, `createMessage`/`webhook-ingest` retornam o job existente sem comparar `metadata`; o plano não define se metadata divergente deve ser ignorado, rejeitado ou consolidado.

**Impacto:** `metadata.cardId`, que é essencial para `card.update`/`card.move`/`card.upsert` existente, não chega aos jobs criados pelo endpoint principal de integração; a implementação esquece arquivos obrigatórios e o comportamento de idempotência fica indefinido.

**Remediação obrigatória:**

1. Definir o contrato de `metadata` para `POST /messages` e para `/hooks/{slug}` (por exemplo, campo `metadataPath` no `EndpointMapping` ou campo reservado no payload).
2. Atualizar a lista de arquivos com `create-message.ts`, `messages-create.ts`, `webhook-ingest.ts`, `shared/endpoints/types.ts`, `validation.ts`, `mapping.ts` e testes correspondentes.
3. Definir o comportamento em duplicidade de `idempotencyKey` com metadata diferente.
4. Especificar validação Zod de profundidade, tamanho, tipos e chaves proibidas, e testes para ambos os caminhos.

### F8 — High — Resolução LID→PN não está suportada por interfaces atuais nem especificada

**Evidência:**

- O plano §6 diz resolver LID via "mapa LID↔PN já presente na sessão/histórico", mas não identifica API, símbolo, namespace ou arquivo.
- `WhatsAppSocket` (`backend/src/providers/whatsapp/types.ts`) não expõe nenhum método de resolução LID/PN.
- O provider atual (`backend/src/providers/baileys/provider.ts`) mapeia apenas `key.remoteJid`, `key.id` e `key.fromMe`; não lê `remoteJidAlt`/`participantAlt` nem expõe `socket.signalRepository.lidMapping`.
- O Baileys 7.0.0 instalado possui `signalRepository.lidMapping.getPNForLID` (`backend/node_modules/@whiskeysockets/baileys/lib/Signal/lid-mapping.d.ts`), mas essa capability não está no contrato do provider nem na lista de arquivos do plano (`backend/src/providers/baileys/auth-state.ts` também não está listado).
- O `auth-state.ts` atual já persiste chaves no namespace `lid-mapping`, mas não há leitura/escrita específica documentada no plano.

**Impacto:** mensagens de contatos identificados por LID não podem ser correlacionadas nem ter telefone resolvido; dependendo da proporção de LIDs, parte relevante dos eventos vira `UNATTRIBUTED`.

**Remediação obrigatória:**

- Especificar no plano uma interface no provider (`resolvePhoneFromLid`/equivalente) e a implementação concreta usando `signalRepository.lidMapping.getPNForLID` e/ou `remoteJidAlt`, incluindo fallback quando não resolvido e persistência do mapeamento.
- Adicionar `providers/baileys/auth-state.ts` (se alterado) e os testes de LID à lista de arquivos e fases.
- Definir se o mapeamento LID↔PN usa a tabela de state existente (namespace `lid-mapping`) ou tabela de conversas, com TTL e cuidado de privacidade.

## Achados Medium e Low

### F9 — Medium — Casos de deduplicação, timestamp e tipo de `messages.upsert` indefinidos

**Evidência:** §9 usa `outboundAt`/`outboundAcceptedAt`, mas `MessageJob` tem `createdAt`, `sendStartedAt`, `acceptedAt`, `updatedAt` e o legado `SENT` pode não ter `acceptedAt`; o plano não define a ordem de fallback nem tolerância de clock. O tipo `notify`/`append` de `messages.upsert` não é propagado pelo contrato atual de `WhatsAppSocket.onMessagesUpsert(listener(messages))`. O `messageTimestamp` do Baileys pode vir em tipos diferentes e não há regra de normalização. A consulta por `providerMessageId-index` é eventualmente consistente e uma resposta imediata pode não encontrar o job recém-aceito. A deduplicação por timestamp já foi citada em F1.

**Remediação:** definir `outboundAt = acceptedAt ?? sendStartedAt ?? createdAt` com tolerância; alterar a interface do listener para receber `type`; normalizar timestamp para ISO/epoch; definir retry/fallback quando o índice por `providerMessageId` ainda não propagou; preservar comportamento do `UnreadTracker` (regressão testada).

### F10 — Medium — Ciclo de vida de conversa, expiração e campos de ACK indefinido

**Evidência:** §7.1 lista `deliveredAt`, `readAt`, `lastOutbound*` em META, mas nenhuma fase/tarefa especifica quem os atualiza (ack-service, processor, worker daemon) nem quando META é criada para jobs sem inbound. §9.6, no ramo de conversa ACTIVE, atualiza `lastInboundAt`/`inboundMessageCount`, mas não `activeConversationExpiresAt`; §12 fala "expira após 7 dias sem atividade", sem dizer se é janela fixa ou deslizante. `FINISHED` aparece no enum de conversa e não é usado em nenhum fluxo. Expiração altera conversa para EXPIRED, mas os campos de job associados não são definidos.

**Remediação:** definir máquina de estados (incluindo quem transiciona cada estado e em qual arquivo/serviço), se a janela ativa é deslizante (e então renovar `activeConversationExpiresAt` a cada inbound), remover estados não usados ou documentar seu uso, e definir atualização de campos de entrega/leitura.

### F11 — Medium — Infraestrutura, nomes e arquivos divergem do repositório; falta rollout/rollback

**Evidência:**

- O plano usa `AtlasWppConnectorConversations-${stage}` (§7.1/§16), mas o padrão real é `atlas-hub-wpp-connector-<área>-${stage}` (`backend/serverless.yml`: `TableName: ${self:service}-jobs-${self:provider.stage}`, `service: atlas-hub-wpp-connector`; prefixos em `backend/src/shared/core/constants.ts` e `backend/src/shared/core/env.ts`).
- A lista de arquivos inclui `backend/src/shared/core/tables.ts`, que não existe; tabelas são resolvidas por constantes de prefixo em `constants.ts` e `env.ts`.
- A lista omite `backend/src/shared/messages/create-message.ts`, `backend/src/functions/messages-create.ts`, `backend/src/functions/webhook-ingest.ts`, `backend/src/functions/admin-jobs.ts` (para expor campos de conversa em `toJobView`), `backend/src/functions/admin-endpoints.ts`/`backend/src/shared/endpoints/service.ts` (se o campo `conversationAttributionHours` precisar entrar no record/view), `backend/src/worker/daemon-main.ts`, `backend/src/worker/daemon.ts` (dependências do daemon), `backend/package.json` e `scripts/worker-local-install.sh` (build empacotado do daemon é separado em `package.json` e no instalador launchd).
- O TTL da nova tabela está descrito como `expiresAt` (§7.1) sem tipo/unidade; a tabela de jobs usa `ttl` em epoch seconds (`TimeToLiveSpecification` em `serverless.yml`).
- O GSI de inbound pendente é chamado de `pending-updatedAt-index`, mas não se define o atributo de partição/ordenação (um booleano não funciona como PK de GSI).
- Não há ordem de deploy/migração (criar tabela/GSI e esperar backfill antes de ativar código que consulta o índice), compatibilidade entre daemon antigo/novo, plano de rollback das funções/daemon nem atualização de `CHANGELOG.md`/runbook/documentação de integração.

**Remediação:** alinhar nomes ao padrão `atlas-hub-wpp-connector-*`, adicionar prefixo/env em `constants.ts`, `env.ts`, `serverless.yml` e IAM por função; completar a lista de arquivos; definir atributo TTL e atributos dos GSIs; incluir fase de rollout com backfill do GSI, verificação das novas permissões e rollback. Atualizar `CHANGELOG.md` e documentação operacional/API conforme AGENTS.md.

### F12 — Medium — Estratégia de testes omite falhas críticas e regressões

**Evidência:** §17 cobre captura, correlação, payload e integração dev, mas não cobre:

- falha de `queue.publish`/reprocessamento pelo reconciliador e estabilidade do payload para idempotência;
- `409 IDEMPOTENCY_KEY_REUSED` vs `409 IDEMPOTENCY_IN_PROGRESS` no board;
- dois endpoints para o mesmo contato;
- LID não resolvido e persistência `UNATTRIBUTED`;
- paginação/volume do reconciliador e itens antigos sem `conversationStatus`;
- validação de `metadata` nos dois caminhos de envio (limites/profundidade/chaves proibidas) e duplicidade de `idempotencyKey`;
- `messages.upsert` tipo `append`/offline, reconexão com timestamp diferente, `UnreadTracker` preservado;
- `buildWebhookPayload` para `conversation.started` em `ACCEPTED`/`READ`/`DELIVERY_UNKNOWN`;
- expiração deslizante/fixa da conversa ativa e novo `conversation.started`;
- botão de teste de webhook apontando para automação do board;
- comandos de definição de pronto do AGENTS.md (`backend`: lint, build, test, format:check, package:dev; `frontend`: lint, build, test).

**Remediação:** adicionar esses casos à matriz de testes, com testes unitários, de handler e integração; transformar a validação em dev em roteiro reproduzível com limpeza dos dados de teste; incluir os comandos reais de qualidade nas fases.

### F13 — Medium — Botão de teste de webhook pode executar automação do board com `message.sent`

**Evidência:** `WebhookService.test` (`backend/src/shared/webhooks/service.ts`) monta um job fake e sempre envia `ENDPOINT_WEBHOOK_EVENT_SENT`; `EndpointsPage.tsx` chama esse endpoint real ao clicar em testar. Se o webhook configurado apontar para `POST /automations/{automationId}`, o clique envia um POST autenticado ao board com payload `message.sent`, podendo executar a automação (ou falhar por campos ausentes) e consumir rate limit/idempotência. O plano §14 manda exibir instruções de integração, mas não trata esse comportamento.

**Remediação:** bloquear/avisar teste para URLs de automação, ou gerar payload de teste compatível com o evento selecionado (`conversation.started` com campos de exemplo) e deixar claro que é um POST real; adicionar teste de UI/handler e documentar.

### F14 — Low — Privacidade e validação de `metadata` ainda superficiais

**Evidência:** §11 proíbe apenas chaves `token`, `secret` e `password`, mas metadata arbitrária pode conter `authorization`, `apiKey`, CPF, e-mail ou segredos; o plano também não detalha que campos de log do listener/reconciler podem conter telefone/JID (PII), apesar de AGENTS.md proibir PII em logs. Não há definição de validação de tipos/arrays/strings de metadata além de profundidade e 4 KB.

**Remediação:** definir schema Zod estrito para metadata (tipos permitidos, listas de chaves proibidas mais amplas, rejeição ou truncamento), documentar campos permitidos no payload e garantir logs apenas com identificadores internos/mascaramento; incluir revisão de logs nos testes.

## Matriz de rastreabilidade

| Requisito/decisão | Tarefa no plano | Teste/verificação | Status |
|---|---|---|---|
| Capturar inbound real (`messages.upsert`, `fromMe=false`) | §§5, 8 | §17 captura | Parcial — F8 (LID), F9 (tipo/timestamp) |
| Validar entrega real | §3 diz que ACK/timeout já cobrem | — | Parcial — sem tarefa explícita de atualização de conversa por ACK (F10) e label F6 |
| Correlação reply + fallback 7 dias + último job elegível | §§5, 9, 12 | §17 correlação | Quebrada — F1 (chave), F2 (índice), F3 (endpoint) |
| Um `conversation.started` por conversa ativa | §§4, 9.6 | §17 concorrência | Parcial — F3, F10, F4 |
| `READ` não inicia conversa | §§5, 17 | teste explícito | Coberto |
| Reutilizar payload + bloco `conversation` | §§10.1, 10.2 | §17 payload | Parcial — F6, F5, F3 |
| Preview + texto completo só com `includeText=true` | §§7.1, 10.2 | §17 webhook | Contraditório — F5 |
| Reutilizar fila/retry/DLQ/idempotência | §10.3 | §17 webhook | Parcial — F4 (outbox/payload), F12 |
| Connector genérico; board decide ação | §§1, 10 | integração dev | Coberto em intenção; F13 no teste de webhook |
| `metadata` opcional no envio/job | §§11, 14 | §17 (parcial) | Incompleto — F7 |
| Retenção 30 dias | §§7.1, 16 | §17 TTL | Parcial — F11 (atributo/tipo/nome) |
| Reconciler `NO_REPLY` e pendências | §13 | §17 NO_REPLY | Inviável como escrito — F2 |
| UI endpoints/jobs e documentação | §14, fase 5 | — | Incompleto — F11, F12, F13 |

## Verificação de repositório

**Verificado como existente e compatível com as descrições do plano:**

- `backend/src/providers/whatsapp/types.ts`: `WhatsAppIncomingMessage` contém apenas `key`; não há campos de conteúdo/timestamp/resposta.
- `backend/src/providers/baileys/provider.ts`: `mapMessage` mapeia apenas `key`; `onMessagesUpsert` recebe apenas lista de mensagens; `onMessagesUpdate` existe para ACK.
- `backend/src/worker/daemon.ts` e `backend/src/worker/index.ts`: `messages.upsert` alimenta somente `UnreadTracker`; daemon mantém socket persistente; Lambda fallback abre socket por batch.
- `backend/src/shared/webhooks/payload.ts`, `types.ts`, `service.ts`, `queue.ts`, `worker.ts`: fila FIFO, retry/DLQ, Bearer secret e `deliveryId` determinístico existem; `resolveStatusLabel` tem o problema de F6; `dispatch` engole erro de publish (F4); worker trata 409 como retry (F4).
- `backend/src/shared/messages/types.ts`, `schemas.ts`, `create-message.ts`, `dynamo-job-repository.ts`, `memory-job-repository.ts`: `to` é E.164 com `+`; `MessageJob` não tem `metadata` nem campos de conversa; `createQueued` grava campos selecionados; `providerMessageId-index` e `status-*` existem.
- `backend/serverless.yml`: tabelas seguem `${self:service}-<área>-${stage}`; jobs têm TTL em `ttl`; `WebhookQueue` FIFO e `webhookWorker`/`deliveryTimeoutWorker` existem; schedule de 5 minutos já é usado por `deliveryTimeoutWorker`.
- `backend/src/functions/webhook-ingest.ts`: origem dos jobs de endpoint e ponto que também precisaria de metadata (F7).
- `backend/src/providers/baileys/auth-state.ts` e `backend/node_modules/@whiskeysockets/baileys/lib/Signal/lid-mapping.d.ts`: `getPNForLID` existe no Baileys, mas não está exposto pelo provider atual (F8).
- `project/Atlas-Hub-V2/docs/board-automations-api.md`: Bearer `autm_`, `Idempotency-Key` por header ou `config.bodyPath`, `body.deliveryId`, mapeamento `body.<path>` e `card.upsert` com `cardId` opcional estão coerentes com a integração proposta; a idempotência rejeita mesma chave com payload diferente (`409 IDEMPOTENCY_KEY_REUSED`), relevante em F4.

**Afirmações não confirmadas ou incorretas no plano:**

- `backend/src/shared/core/tables.ts` não existe.
- Nome da tabela `AtlasWppConnectorConversations-${stage}` não segue o padrão do projeto.
- A read key `CONVERSATION#<contactKey>/META` não corresponde à chave definida na mesma seção.
- A resolução LID "já presente na sessão" não tem implementação/interfaces atuais no provider.
- O fallback por `to-createdAt-index` consultado por `contactKey` não funciona sem normalização de `to`.

## Arquitetura e padrões

**Aderências:** a separação "Connector genérico emite evento; board automation decide ação" preserva a fronteira; reutilizar `WebhookQueue` e o worker existente evita duplicação; manter `metadata` opcional é compatível com jobs antigos; `ACK`/timeout para entrega já existe e deve ser reutilizado em vez de duplicar.

**Desvios/lacunas:** o novo módulo de conversas precisa respeitar o padrão de constantes nomeadas, `@/`, validação Zod, sem comentários e IAM mínimo por função; o plano ainda não define os arquivos de env/tabelas nem os papéis exatos. Não há justificativa formal para o novo GSI de jobs nem para a decisão multiendpoint. Não há alteração de código nesta revisão, portanto os comandos de lint/build/test não foram executados.

## Estratégia de testes — avaliação

Cobertura boa das regras nominais (texto/áudio/grupo, reply/fallback, janela, concorrência, `READ`, `NO_REPLY`, payload). Insuficiente para falhas de infraestrutura e integração: publish SQS, outbox/reconciler, idempotência com payload divergente, endpoint múltiplo, LID não resolvido, append/offline, validação de metadata nos dois ingressos, paging do reconciler, label de status e teste de webhook. A integração dev é manual e não define cleanup nem verificação de logs sem PII.

## Riscos e documentação

Riscos adicionais identificados além dos listados no plano: outbox ausente (F4), payload instável/409 permanente (F4), scan ineficiente ou reconciliação inexistente (F2), atribuição errada entre endpoints (F3), LID não resolvido (F8), perda de texto completo/incompatibilidade com `includeText` (F5), label incorreto (F6), metadata ausente no caminho de endpoint (F7), efeitos colaterais do botão de teste (F13), backfill/rollout de GSI sem ordem (F11), vazamento de PII em logs/metadata (F14).

Documentação afetada que o plano precisa citar explicitamente: `CHANGELOG.md`, documentação de endpoints/API para `metadata` e `conversationAttributionHours`, contrato do payload `conversation.started` (incluindo caminho `body.message.metadata.cardId`), guia/runbook de integração com board automation, e documentação de operação do daemon/reconciler.

## Correções obrigatórias antes de implementar

1. F1: unificar `contactKey`/`to`/chaves e corrigir deduplicação.
2. F2: viabilizar consulta de jobs/conversas no reconciler e definir onde vive `NO_REPLY`.
3. F3: decidir isolamento por endpoint e ajustar chave/correlação.
4. F4: definir outbox/estado de enfileiramento, payload determinístico e tratamento de 409.
5. F5: resolver a contradição de texto completo inbound vs preview.
6. F6: corrigir/definir status e `statusLabel` de `conversation.started`.
7. F7: completar contrato de metadata e arquivos para os dois caminhos de envio.
8. F8: especificar implementação concreta de resolução LID→PN.
9. Revisar F9–F14 e incorporar as remediações ao plano antes da implementação.

## Recomendações não bloqueantes

- Trocar `conversationId` por ULID determinístico ou documentar claramente sua geração e imutabilidade.
- Considerar um campo `conversationId` estável também no job e no inbound para rastreabilidade.
- Padronizar `inboundTextPreview` com constante nomeada (hoje existente `TEXT_PREVIEW_LENGTH = 80`; o plano propõe 200, precisa de nova constante explícita).
- Remover `FINISHED` do enum se não fizer parte da v1, ou definir a transição que o utiliza.
- Incluir no roteiro de integração dev a verificação de que o board recebe `Authorization: Bearer autm_...`, o replay idempotente e a limpeza de dados de teste.

## Próximo estágio

**Re-review obrigatório** após correção do plano 55. Antes da implementação, recomenda-se também executar `implementation-impact-analysis` e `implementation-standards-enforcement` conforme o fluxo do projeto.
