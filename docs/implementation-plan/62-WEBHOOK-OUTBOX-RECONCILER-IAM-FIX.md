# 62 — Correção de IAM do webhookOutboxReconciler

**Data:** 2026-12-15
**Status:** implementado no working tree; aguardando commit e deploy em dev/prod.

## Motivo

A validação de saúde dos workers dos estágios `dev` e `prod` retornou `CRITICAL` por causa do alarme `webhook-outbox-errors`. Os logs mostraram falhas recorrentes do `webhookOutboxReconciler`:

```text
AccessDeniedException: ... not authorized to perform: dynamodb:Query on resource:
.../table/atlas-hub-wpp-connector-state-<stage>/index/outboxStatus-nextAttemptAt-index
```

A role `atlas-wpp-webhookOutboxReconciler-<stage>` tinha `dynamodb:Query` apenas no ARN da tabela `StateTable`, mas o reconciler consulta o índice GSI `outboxStatus-nextAttemptAt-index`.

## Decisão e o que mudou

- `backend/serverless.yml` (`WebhookOutboxReconcilerRole`): adicionado ao `Resource` da policy o ARN de índices da `StateTable` (`!Join ['', [!GetAtt StateTable.Arn, '/index/*']]`), seguindo o mesmo padrão já usado nas demais roles que consultam índices DynamoDB.
- `CHANGELOG.md`: registrada a correção em `[Unreleased]`.

## Validação

- `cd backend && npm run lint`
- `cd backend && npm run format:check`
- `cd backend && npm run build`
- `cd backend && npm test`
- Deploy em `dev` e `prod` via pipeline; confirmar que o alarme `webhook-outbox-errors` volta para `OK`, que o `webhookOutboxReconciler` executa sem `AccessDeniedException` e que `/admin/worker-health` passa a `HEALTHY` (ou sem alarmes em `ALARM`).

## Riscos

- Baixo: ampliação restrita de `dynamodb:Query` para índices da própria `StateTable` já usada pela função.
- O alarme pode levar alguns minutos para retornar a `OK` após a próxima execução agendada bem-sucedida.

## Arquivos afetados

- `backend/serverless.yml`
- `CHANGELOG.md`
- `docs/implementation-plan/62-WEBHOOK-OUTBOX-RECONCILER-IAM-FIX.md`
