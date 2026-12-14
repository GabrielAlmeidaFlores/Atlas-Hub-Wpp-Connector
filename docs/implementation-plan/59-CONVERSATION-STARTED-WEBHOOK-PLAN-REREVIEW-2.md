# 59 — Segunda re-revisão do plano 55: `conversation.started` (revisão 3)

**Plano revisado:** `docs/implementation-plan/55-CONVERSATION-STARTED-WEBHOOK-PLAN.md` (revisão 3).
**Revisões anteriores:** `56-CONVERSATION-STARTED-WEBHOOK-PLAN-REVIEW.md`, `57-CONVERSATION-STARTED-WEBHOOK-PLAN-REREVIEW.md`, `58-CONVERSATION-STARTED-WEBHOOK-PLAN-REVIEW-2.md`.
**Repositório:** `project/Atlas-Hub-Wpp-Connector`, branch `master`, commit `c7f2190` com documentação alterada no working tree.
**Data:** 2026-12-14.
**Resultado:** **APPROVED** — os achados High/Medium/Low da revisão 58 foram endereçados no plano; não há bloqueios remanescentes.

## Escopo e limitações

Re-revisão documental do plano 55 revisão 3 contra o código atual e o contrato do board automation. Não foram executados testes, deploy ou integração real. Nenhum código de aplicação foi alterado.

## Verificação dos achados da revisão 58

| ID | Severidade | Status | Evidência da correção no plano revisado |
|---|---|---|---|
| F1 | High | Resolvido | §7.1/§9/§13.1 adicionam `attemptCount` e `nextAttemptAt` aos inbounds pendentes, GSI `pendingStatus-nextAttemptAt-index` (PK `pendingStatus`, SK `nextAttemptAt`) e consulta apenas `nextAttemptAt <= now`; backoff exponencial com `CONVERSATION_PENDING_RETRY_BASE_SECONDS=30`/`MAX_SECONDS=3600` e limite `CONVERSATION_PENDING_MAX_ATTEMPTS=10`; ao esgotar, `processed=true`/`unattributed` e remoção dos atributos pendentes. §17 inclui teste de starvation com mais de `BATCH_LIMIT` inbounds sem job. |
| F2 | High | Resolvido | §7.2/§7.3 adicionam `conversationAttributionHours` (snapshot da janela no job), `conversationDeadlineAt` e GSI esparso `conversationNoReplyIndex` (PK `conversationNoReplyCandidate="JOB"`, SK `conversationDeadlineAt`); deadline é calculado em `markAccepted`/`markSent` e removido em transições de conversa/falha; §13.4 consulta apenas `deadline <= now` em ordem crescente, sem jobs recentes; backfill dedicado `backfill-conversation-deadlines.ts`; §17 testa jobs recentes em volume e antigos vencidos. |
| F3 | Medium | Resolvido | §11.1/§14/§17 definem `metadataPath` com `endpointPathSchema` (raiz obrigatória), exemplos `body.metadata`/`body.lead.meta`, rejeição de path sem raiz e comportamento para ausente/inválido/dry-run; `EndpointMappingResult.metadata` explicitado. |
| F4 | Medium | Resolvido | §7.1/§9/§13.2 definem `nextAttemptAt` + backoff (`CONVERSATION_OUTBOX_MAX_ATTEMPTS=20`, base 30s/max 3600s), estado terminal `outboxStatus="FAILED"` com `failedAt` e log estruturado `outbox_failed`; §16 define metric filters e alarmes (`ConversationOutboxFailedAlarm`, `ConversationReconcilerErrorAlarm`, `ConversationPendingBacklogAlarm`) com `OpsAlarmTopic`. §17 cobre backoff/FAILED/alarme. |
| F5 | Low | Resolvido | §12/§14/§17 definem `conversationAttributionHours` opcional como `undefined` (herda `CONVERSATION_ATTRIBUTION_WINDOW_HOURS`; UI mostra efetivo/placeholder 168, sem gravar 168 no create) e corrigem o símbolo para `publicEndpoint` em `admin-endpoints.ts`. |
| F6 | Low | Resolvido | §17 adiciona cenários de starvation/backoff de inbounds, outbox FAILED, deadline com volume de jobs recentes, snapshot de janela/edição do endpoint e validação de `metadataPath`; §19/§20/§21 atualizados. |

## Consistência do plano revisado

- **Pendentes:** `PENDING` + `nextAttemptAt` no GSI; listener/transação/reconciler removem `processingStatus`, `nextAttemptAt` ao processar; nenhum fluxo mantém item pendente 30 dias reprocessando a cada 5 min.
- **NO_REPLY:** deadline snapshotado no job e GSI esparso; `markAccepted`/`markSent` criam candidato; transições para `ACTIVE`/`EXPIRED`/`NO_REPLY`/`FAILED`/`INVALID_RECIPIENT` removem candidato; reconciler limpa candidatos não elegíveis; backfill necessário antes do rollout.
- **Outbox:** `PENDING` due por `nextAttemptAt`, backoff, `FAILED` terminal com alarme; `FAILED` não é reconsultado como `PENDING`.
- **Metadata:** `metadataPath` em `body.…`, validação Zod e dry-run definidos.
- **Rollout/testes:** ambos os backfills, GSIs `ACTIVE`, alarmes e comandos de qualidade listados em §17/§21.

## Observações não bloqueantes

- Confirmar em dev a latência de backfill dos GSIs de `JobsTable` e a ausência de throttling na partição `"JOB"` do `conversationNoReplyIndex`; se houver hotspot, adotar particionamento por bucket de dia (já registrado como risco §18).
- Confirmar comprimento/validade do token `autm_...` e URL pública do API Gateway nas regras de webhook existentes.
- O plano continua sem código; a implementação deve seguir `implementation-impact-analysis` e `implementation-standards-enforcement` antes de alterar arquivos.

## Próximo estágio

Plano aprovado para implementação por fases. Nenhum commit ou deploy deve ocorrer sem autorização explícita.
