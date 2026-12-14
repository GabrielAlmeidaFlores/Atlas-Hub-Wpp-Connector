# 57 — Re-revisão do plano 55: `conversation.started` (revisão 2)

**Plano revisado:** `docs/implementation-plan/55-CONVERSATION-STARTED-WEBHOOK-PLAN.md` (revisão 2).
**Revisão anterior:** `docs/implementation-plan/56-CONVERSATION-STARTED-WEBHOOK-PLAN-REVIEW.md`.
**Repositório:** `project/Atlas-Hub-Wpp-Connector`, branch `master`, commit `c7f2190` com alterações de documentação no working tree.
**Data:** 2026-12-14.
**Resultado:** **APPROVED** — os achados bloqueantes da revisão 56 foram endereçados no plano revisado.

## Escopo e limitações

Re-revisão documental do plano 55 revisado contra o código atual e o contrato do board automation. Não foram executados testes, deploy ou integração real, pois a etapa é somente de planejamento. Nenhum código foi alterado.

## Verificação dos achados da revisão 56

| ID | Severidade | Status | Evidência da correção no plano revisado |
|---|---|---|---|
| F1 | High | Resolvido | §7.1 fixa `PK=contactKey` em dígitos E.164, `SK=INBOUND#<messageId>` determinística; §7.3 adiciona `toNormalized` em jobs e GSI `toNormalized-createdAt-index`; §9 consulta por `contactKey` em dígitos e usa `outboundAt = acceptedAt ?? sendStartedAt ?? createdAt`; §7.3/§21 definem backfill de jobs existentes. |
| F2 | High | Resolvido | §13 usa o GSI existente `status-createdAt-index` para `NO_REPLY` com filtro de janela por endpoint, e `conversationStatus-activeExpiresAt-index` para expirar conversas; `NO_REPLY` passa a existir apenas em job, com META `ACTIVE | EXPIRED` (§7.1/§7.2). |
| F3 | High | Resolvido | §2.1 formaliza conversa global por contato, endpoint de destino = endpoint do job atribuído, supressão durante conversa ativa e novo evento após expiração; §17 inclui testes multiendpoint. |
| F4 | High | Resolvido | §7.1/§9/§10.3 definem item OUTBOX persistido com payload imutável, `outboxStatus=PENDING` e GSI de pendentes; publish SQS só é considerado concluído após sucesso; reconciliador republica exatamente o payload armazenado; worker diferencia `409 IDEMPOTENCY_IN_PROGRESS` (retry) e `409 IDEMPOTENCY_KEY_REUSED` (permanente). |
| F5 | High | Resolvido | Decisão 13/§2 e §10.2 definem que `includeText` controla apenas `message.text` outbound; inbound expõe apenas `inboundTextPreview`; §17 testa essa regra. |
| F6 | High | Resolvido | §10.2 exige que `statusLabel` derive de `job.status`, altera `resolveStatusLabel` e adiciona `WEBHOOK_STATUS_LABEL_SERVER_ACK`; §17 cobre todos os status elegíveis e falha. |
| F7 | High | Resolvido | §11 define `metadata` em `POST /messages` e `EndpointMapping.metadataPath` em `/hooks/{slug}`, validação Zod compartilhada, limites e regra de idempotência; §15 inclui `create-message.ts`, `messages-create.ts`, `webhook-ingest.ts`, `mapping.ts` e admin/UI; §17 cobre ambos os caminhos. |
| F8 | High | Resolvido | §6.2 adiciona `resolvePhoneFromLid` ao contrato do socket e usa `socket.signalRepository.lidMapping.getPNForLID` + `remoteJidAlt`/`participantAlt`; define fallback `UNATTRIBUTED#<fromJid>`; §15/§17 incluem arquivos e testes de LID. |
| F9 | Medium | Resolvido | §5 define `outboundAt` e tolerância de 120s; §7.1/§9 deduplicam por `INBOUND#<messageId>` independente de timestamp; §8.1 define `WhatsAppMessagesUpsert` com `type`; §9.3 mantém inbound pendente para consistência eventual dos GSIs; §17 cobre `append`, dedupe por `messageId` e UnreadTracker. |
| F10 | Medium | Resolvido | §7.1/§7.2/§13 definem estados de conversa e job, janela ativa deslizante renovada a cada inbound, expiração atualizando META e job, e deixam claro que ACK tem o job como fonte de verdade (META não é atualizado por ACK na v1). |
| F11 | Medium | Resolvido | §7.1/§16 usam `atlas-hub-wpp-connector-conversations-${stage}` e constantes/env no padrão do projeto; `tables.ts` foi removido da lista; arquivos omitidos foram incluídos (§15); TTL `ttl` epoch seconds; atributos de GSI esparsos definidos; §21 define rollout, backfill, deploy/daemon e rollback. |
| F12 | Medium | Resolvido | §17 ampliou testes para outbox/publish, 409, multiendpoint, LID, paginação/lotes do reconciler, metadata nos dois caminhos, label de status, botão de teste, comandos de qualidade e roteiro dev com cleanup. |
| F13 | Medium | Resolvido | §14 define que teste de webhook com `conversation.started`/URL `/automations/` envia payload de exemplo compatível e exige aviso/confirmação, sem disparar `message.sent` silenciosamente; incluído em testes. |
| F14 | Low | Resolvido | §11.2 amplia lista de chaves proibidas, define schema Zod/limites; §6.2/§10.2/§13/§18 reforçam logs sem PII/texto completo e preview limitado; metadata não é logada. |

## Verificação de consistência do plano revisado

- Chaves de conversa: §7.1 (`contactKey`/`UNATTRIBUTED#<fromJid>`, `META`, `INBOUND#<messageId>`, `OUTBOX#...`) são as mesmas usadas em §9 e §13.
- Índices: `toNormalized-createdAt-index`, `conversationStatus-activeExpiresAt-index`, `pendingStatus-updatedAt-index` e `outboxStatus-updatedAt-index` estão definidos em §7/§16 e usados no algoritmo/reconciler; o índice existente `status-createdAt-index` é usado para `NO_REPLY`.
- Idempotência: `deliveryId` fixo `<jobId>:conversation.started:<webhookId>` com payload persistido antes do publish em §7.1/§9/§10.3; o worker trata `409` de forma distinta.
- Rollout: backfill de `toNormalized` bloqueia a ativação do evento em produção, com rollback aditivo em §21.
- Rastreabilidade: decisões 1–15, escopo, fases, testes e critérios de aceite estão coerentes entre si.

## Observações não bloqueantes

- Confirmar em dev que o token `autm_...` gerado pelo board tem comprimento entre 16 e 256 caracteres (constantes `ENDPOINT_WEBHOOK_SECRET_MIN_LENGTH`/`MAX_LENGTH`) e que a URL do API Gateway passa em `isAllowedWebhookUrl`.
- Medir volume/duração do reconciliador após ativação; se necessário, promover o GSI esparso dedicado citado em §13.
- O “Testar webhook” com payload de exemplo continua sendo POST real; manter o texto de confirmação claro na UI.

## Próximo estágio

Plano aprovado para implementação por fases. Recomenda-se executar `implementation-impact-analysis` e `implementation-standards-enforcement` antes de alterar código, conforme o fluxo do projeto. Nenhum commit ou deploy deve ocorrer sem autorização explícita.
