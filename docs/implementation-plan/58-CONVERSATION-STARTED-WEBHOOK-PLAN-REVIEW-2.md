# 58 — Segunda revisão independente do plano 55: `conversation.started`

**Plano revisado:** `docs/implementation-plan/55-CONVERSATION-STARTED-WEBHOOK-PLAN.md` (revisão 2, após `56` e `57`).
**Repositório:** `project/Atlas-Hub-Wpp-Connector`, branch `master`, commit `c7f2190` com documentação alterada no working tree.
**Data:** 2026-12-14.
**Resultado:** **REJECTED** — a revisão 2 corrigiu os achados da revisão 56, mas introduziu/ deixou em aberto dois problemas High no reconciliador que impedem aprovação.

## Escopo e limitações

Revisão adversarial somente leitura do plano 55 revisado contra o código atual do WPP Connector e o contrato de automação do board. Foram verificados os scripts/arquivos citados, os índices existentes, o contrato do board, a API de LID do Baileys e os caminhos de endpoint/metadata. Não foram executados testes, deploy ou integração real. Nenhum código ou arquivo do plano foi alterado nesta revisão.

## Achados

### F1 — High — Inbounds pendentes sem backoff esgotam o lote do reconciliador e travam a correlação

**Evidência:**

- §9.3: quando não há job candidato, o inbound fica `processed=false`/`processingStatus=PENDING` e o reconciliador tenta novamente "até a maior janela (30 dias)".
- §9.1/§9.2: todo inbound individual de contato resolvido entra como `PENDING` antes de saber se existe job. Contatos que nunca receberam mensagem do Connector (ou mensagens fora da janela) também ficam pendentes.
- §13.1: o reconciliador consulta `pendingStatus-updatedAt-index` com `CONVERSATION_RECONCILER_BATCH_LIMIT=100` e reexecuta a correlação a cada 5 minutos; não há `nextAttemptAt`, backoff, contagem máxima de tentativas nem ordenação que impeça reprocessar os mesmos itens.
- Em volume normal de WhatsApp, inbounds sem job correspondente podem ultrapassar 100 rapidamente; os primeiros 100 itens ocupam todas as execuções por 30 dias, impedindo que novos inbounds aguardando consistência eventual dos GSIs sejam processados.

**Impacto:** starvation do reconciliador; recuperação de falhas de correlação/consistência eventual não acontece para itens novos; custo de leitura/reexecução desnecessário por 30 dias.

**Remediação obrigatória:**

1. Adicionar atributo `nextAttemptAt` (epoch/ISO) aos itens `INBOUND` pendentes e índice `pendingStatus-nextAttemptAt-index` (PK `pendingStatus="PENDING"`, SK `nextAttemptAt`) ou mecanismo equivalente; consultar apenas itens com `nextAttemptAt <= now`.
2. Aplicar backoff exponencial com teto e número máximo de tentativas (`CONVERSATION_PENDING_MAX_ATTEMPTS`, por exemplo 10, com atraso máximo de 1h); ao esgotar tentativas ou passar um prazo curto de consistência, marcar `processed=true`/`correlationType=unattributed` e remover `pendingStatus` (não esperar 30 dias para inbounds sem candidato).
3. Atualizar `updatedAt`/`nextAttemptAt` em cada tentativa para não repetir os mesmos itens a cada 5 minutos.
4. Adicionar testes com mais de `BATCH_LIMIT` inbounds sem job, inbounds recentes pendentes e um inbound novo que deve ser processado sem starvation.

**Bloqueia implementação:** Sim.

### F2 — High — Consulta `NO_REPLY` em ordem decrescente e sem cursor não alcança jobs antigos

**Evidência:**

- §13.4 consulta `status-createdAt-index` com `createdAt <= now - 1h`, em ordem decrescente, com limite de lote/páginas, e ignora jobs ainda dentro da janela do endpoint.
- A cada execução a consulta recomeça pelos jobs mais recentes; com mais de `100` jobs recentes por status (janela padrão de 7 dias, portanto muitos jobs entre 1h e 7 dias), os `100` mais novos são retornados sempre, todos ignorados por estarem dentro da janela, e os jobs mais antigos nunca são alcançados.
- Não há cursor persistido, checkpoint ou deadline no job; `CONVERSATION_RECONCILER_MAX_PAGES=10` apenas amplia o problema para até 1.000 jobs recentes.
- Além disso, §12 avalia a janela do endpoint no momento do reconciler; alterar `conversationAttributionHours` muda retroativamente o prazo de jobs antigos.

**Impacto:** critério de aceite 7 (`NO_REPLY` após a janela) falha silenciosamente em produção quando o volume de jobs recentes excede o lote; jobs ficam sem `conversationStatus` indefinidamente.

**Remediação obrigatória:**

- Definir um mecanismo determinístico de progresso:
  - **Recomendado:** gravar no job, na criação/aceite, `conversationAttributionDeadlineAt` calculado a partir da janela do endpoint e indexá-lo em GSI dedicado (por exemplo PK `conversationNoReplyCandidate="JOB"` ou por status, SK `conversationAttributionDeadlineAt`), consultando apenas deadlines vencidos; ou
  - usar consulta ascendente (mais antigos primeiro) com cursor/checkpoint persistido no state, garantindo que itens ignorados por ainda estarem na janela não bloqueiem os vencidos.
- Snapshotar a janela efetiva no job para que mudança de configuração do endpoint não altere o prazo de jobs já existentes, ou documentar e testar explicitamente a política de reavaliação.
- Adicionar teste com mais de `BATCH_LIMIT * MAX_PAGES` jobs recentes dentro da janela e jobs antigos vencidos, verificando que os antigos são marcados em execuções sucessivas.

**Bloqueia implementação:** Sim.

### F3 — Medium — `metadataPath` usa exemplo incompatível com a sintaxe de paths do endpoint

**Evidência:**

- §11.1 exemplifica `metadataPath` como `metadata` ou `lead.meta`.
- Em `backend/src/shared/endpoints/path.ts`, `readPath` exige que o primeiro segmento seja um root reconhecido (`body`, `headers`, `query`, `env`, `endpoint`, `now`); `metadata` sem `body.` retorna `undefined`.
- `EndpointMapping` atual (`backend/src/shared/endpoints/types.ts`/`validation.ts`) usa `endpointPathSchema` com raiz `body.` (ex.: `body.lead.name`).

**Impacto:** se implementado como no exemplo, `metadataPath` nunca resolve metadata; configuração do admin induz erro.

**Remediação:**

- Definir `metadataPath` como `endpointPathSchema.optional()` (raiz obrigatória, ex.: `body.metadata` ou `body.lead.meta`) e corrigir exemplos/documentação/testes.
- Definir explicitamente o comportamento do dry-run/teste de endpoint com metadata presente e inválida (`VALIDATION_ERROR`) e o formato em `EndpointMappingResult`.

### F4 — Medium — Contrato de retry do outbox não define backoff, limite de tentativas nem alarmes de backlog

**Evidência:**

- §9/§13.2 mantêm item OUTBOX `PENDING` em falha de `WebhookQueue.publish`, incrementando `attempts`, sem definir backoff/limite máximo nem alarme de itens pendentes/idade.
- §21 fala apenas em "monitorar" contadores; o projeto já usa alarmes CloudWatch (`WebhookDlqVisibleAlarm`, `OutboundAgeAlarm` em `backend/serverless.yml`).
- Reconciler busca `outboxStatus-updatedAt-index` a cada 5 minutos; SQS indisponível por período longo gera retries repetidos sem critério de escalonamento/visibilidade operacional.

**Remediação:**

- Definir `nextAttemptAt`/backoff para outbox ou justificar retry fixo de 5 min com limite; adicionar métricas/alarmes CloudWatch para `PENDING` count/idade e erros do reconciler (e para inbounds pendentes/unattributed), com ação no tópico existente de alarmes.
- Incluir teste/lógica de tentativa máxima ou documentar que o TTL de 30 dias é o limite e que o alarme cobre falha prolongada.

### F5 — Low — Ambiguidade de default de `conversationAttributionHours` e símbolo administrativo

**Evidência:**

- §12 diz que `conversationAttributionHours` ausente usa o global (`CONVERSATION_ATTRIBUTION_WINDOW_HOURS`); §14 diz "campo opcional ... (default 168)" e exige persistir/exibir no endpoint. Não fica definido se o endpoint grava `undefined` (herda global) ou resolve e grava 168 no create.
- §14 cita `toPublicEndpoint`; o símbolo real em `backend/src/functions/admin-endpoints.ts` é `publicEndpoint`.

**Remediação:** definir que campo ausente é `undefined` e resolve para o global em runtime (ou persistir default explícito, com uma única regra), atualizar testes de endpoint/UI; corrigir o nome do símbolo na lista de tarefas.

### F6 — Low — Cobertura de testes ainda não cobre os cenários de starvation e deadline

**Evidência:** §17 inclui paginação/lote cheio do reconciler, mas não cenários com mais de lote de inbounds sem job e nem de jobs recentes dentro da janela bloqueando antigos; não há teste de mudança de `conversationAttributionHours` afetando ou não jobs existentes.

**Remediação:** adicionar esses testes junto com as correções F1/F2/F3.

## Matriz de rastreabilidade (revisão 2)

| Requisito/decisão | Tarefa no plano | Teste/verificação | Status |
|---|---|---|---|
| Capturar inbound real, LID, append/notify | §§5,6,8 | §17 captura | Coberto |
| Validar entrega e conversa | §1, §3, §10.2 | §17 | Coberto (reutiliza ACK/timeout existentes) |
| Correlação reply/fallback/janela/último job | §§5,7.3,9,12 | §17 correlação | Coberto em desenho; F3 exemplo metadata à parte |
| Um `conversation.started` por conversa ativa / multiendpoint | §§2.1,9 | §17 multiendpoint/concorrência | Coberto |
| `READ` não inicia | §§5,17 | teste explícito | Coberto |
| Payload + statusLabel + preview + metadata | §10,§11 | §17 | Coberto; F3 (metadataPath) |
| Outbox/idempotência/retry/409 | §§7.1,9,10.3 | §17 | Coberto; F4 observabilidade/limite |
| Reconciler pendentes/outbox/expiração/NO_REPLY | §13 | §17 | **Não executável com segurança** — F1, F2 |
| Metadata POST/endpoint | §11,§14 | §17 | F3 (exemplo path) |
| Retenção/rollback/backfill | §§7,21 | §17 | Coberto |
| UI/docs/runbook | §14 | §17 | Coberto, ressalva F5 |

## Verificação de repositório

**Confirmado:** `readPath` exige root `body.` (`backend/src/shared/endpoints/path.ts`); `endpointPathSchema` usa paths com root; `status-createdAt-index` tem PK `status`/SK `createdAt`; `WebhookService.dispatch` atual não expõe método de publish de outbox; `publicEndpoint` é o símbolo real; Baileys `getPNForLID` retorna PN completo (`user:device@s.whatsapp.net`/hosted), exigindo normalização de device; `WebhookQueue.publish` usa `deliveryId` como deduplication id; board automation aceita `bodyPath` (`body.deliveryId` ou `deliveryId` por `readKeyFromBody`).

**Não verificado em ambiente real:** limites de volume do reconciliador em produção, permissões do perfil AWS usado pelo daemon local e existência de alarmes para os novos contadores (não há definição no plano).

## Arquitetura e padrões

A revisão 2 preserva a fronteira Connector genérico/board automation, o outbox persistido, a validação Zod de metadata e o padrão de constantes/env/tabelas do projeto. Os dois bloqueios High são de **mecanismo de varredura do reconciliador** (progresso/backoff), não de arquitetura macro.

## Testes e riscos

A cobertura melhorou substancialmente, mas não exercita starvation/volume do reconciliador nem o comportamento de deadline com configuração variável. Riscos principais: acúmulo de inbounds sem job (F1), jobs antigos nunca marcados como `NO_REPLY` (F2), configuração inválida de metadata (F3) e ausência de alarme/backpressure de outbox (F4).

## Correções obrigatórias antes de implementar

1. F1: backoff + limite de tentativas + índice `nextAttemptAt` para inbounds pendentes; não manter inbounds sem candidato pendentes por 30 dias reprocessando a cada 5 min.
2. F2: mecanismo determinístico de progresso para `NO_REPLY` (deadline/GSI dedicado ou cursor/ordenação correta), com snapshot da janela no job.
3. F3: corrigir sintaxe/exemplos de `metadataPath` (`body.metadata`) e comportamento de validação.
4. F4–F6: definir backoff/alarmes do outbox, resolver ambiguidade de default/símbolo admin e ampliar testes.

## Recomendações não bloqueantes

- Medir taxa de `unattributed` e backlog `PENDING` por endpoint; expor no painel de saúde do worker.
- Definir se o teste de webhook para automação deve usar payload de exemplo com `cardId` fictício e alertar que é POST real.

## Próximo estágio

**Re-review obrigatório** após correção do plano. O plano 55 revisão 2 ainda não está aprovado; não iniciar implementação com os achados F1/F2 abertos.
