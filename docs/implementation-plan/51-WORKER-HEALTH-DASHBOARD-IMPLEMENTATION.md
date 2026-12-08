# 51 — Implementação: painel de saúde do worker

**Status:** implementado e validado localmente. Sem commit e sem deploy.
**Repositório:** `project/Atlas-Hub-Wpp-Connector`.
**Revisão de referência:** `50-WORKER-HEALTH-DASHBOARD-PLAN-REVIEW.md` (REVIEW-49-01).
**Objetivo:** entregar a visão de saúde do worker com os bloqueios da revisão corrigidos.

## 1. Correções dos findings da revisão

### H-01 — Consulta de jobs por `updatedAt`

Foi adicionado o índice `status-updatedAt-index` na tabela de jobs:

```text
Partição: status
Ordenação: updatedAt
Projeção: ALL
```

O repositório ganhou o método `listByStatusUpdatedAt`, usado para:

- jobs `FAILED`/`UNKNOWN` atualizados na janela;
- jobs `SENDING`/`PROCESSING` acima do limite;
- jobs `RETRYING` na janela.

Isso elimina a dependência de filtrar `updatedAt` em memória após consultar o índice por `createdAt`.

### H-02 — Falha parcial das fontes

O serviço trata cada fonte individualmente:

- CloudWatch Metrics;
- CloudWatch Alarms;
- fila de saída;
- DLQ de saída;
- DLQ de webhook;
- jobs;
- conexão.

Quando uma fonte falha, o check correspondente retorna `UNKNOWN`, o status geral vira `DEGRADED` e o endpoint continua respondendo `200`. Se existir cache recente, ele pode ser usado com `stale: true`.

### H-03 — IAM, env e cache

Adicionados:

- `WEBHOOK_DLQ_URL` no environment do Serverless;
- `OUTBOUND_WORKER_FUNCTION_NAME` e `ALARM_NAME_PREFIX` para métricas/alarmes;
- permissões `dynamodb:GetItem`, `PutItem`, `UpdateItem` na tabela de state;
- permissão `dynamodb:Query` na tabela de jobs e índice;
- `sqs:GetQueueAttributes` e `sqs:ReceiveMessage` nas quatro filas;
- `cloudwatch:GetMetricStatistics` e `cloudwatch:DescribeAlarms`.

O cache usa TTL de 60 segundos e não armazena texto integral nem telefone completo.

### H-04 — Autorização administrativa

O handler exige:

```text
requireCognito(event)
requireAdminMaster(event)
```

Foram adicionados testes de `403` sem autorização administrativa.

### M-01 — Validação de `hours`

`hours` é inteiro entre 1 e 24, com default 5. Valores inválidos retornam `400`.

### M-02 — Detalhes da DLQ

A resposta inclui `recentDlq` com itens da DLQ de saída e de webhook:

- `sqsMessageId`;
- `messageId` quando disponível;
- tentativas;
- fila;
- destinatário mascarado;
- status, erro e timestamps do job;
- preview do texto.

O modal de detalhes usa esses dados.

### M-03 — Thresholds e alarmes

A regra final é:

- alarme em `ALARM` => `CRITICAL`;
- métricas de erro/throttle: 1–2 => `WARN`, ≥ 3 => `FAIL`;
- DLQ > 0 => `FAIL`;
- fila > 15 min => `FAIL`, 5–15 min => `WARN`;
- jobs com falha > 3 => `FAIL`, 1–3 => `WARN`;
- jobs presos > 30 min => `FAIL`, 10–30 min => `WARN`;
- conexão desconectada => `FAIL`;
- fonte indisponível => `UNKNOWN` e status geral `DEGRADED`.

### M-04 — Rotas e navegação

Adicionados:

- rota `/worker` em `src/App.tsx`;
- item **Worker** no menu lateral;
- label da página;
- seção compacta no dashboard.

### M-05 — Localização dos componentes

Os componentes ficaram em `src/components/worker-health/` e a página em `src/pages/WorkerHealthPage.tsx`, seguindo a estrutura existente do frontend.

### M-06 — Testes de UI

O backend tem testes de regras, serviço e handler. A validação visual manual deve ser feita em dev após o deploy, cobrindo:

- status saudável;
- status atenção;
- status crítico;
- fonte indisponível;
- modal de detalhes;
- refresh manual e auto-refresh.

## 2. Backend

### Endpoint

```text
GET /admin/worker-health?hours=5
```

Resposta principal:

```text
window, status, summary, generatedAt, stale, checks,
metrics, queue, dlq, failedJobs, stuckJobs, recentDlq, alarms, connection
```

### Arquivos novos

```text
backend/src/functions/admin-worker-health.ts
backend/src/functions/admin-worker-health.test.ts
backend/src/shared/queue/queue-inspector.ts
backend/src/shared/worker-health/constants.ts
backend/src/shared/worker-health/health-rules.ts
backend/src/shared/worker-health/health-rules.test.ts
backend/src/shared/worker-health/metrics-provider.ts
backend/src/shared/worker-health/service.ts
backend/src/shared/worker-health/service.test.ts
backend/src/shared/worker-health/types.ts
```

### Arquivos alterados

```text
backend/package.json
backend/package-lock.json
backend/serverless.yml
backend/src/shared/core/constants.ts
backend/src/shared/core/env.ts
backend/src/shared/messages/types.ts
backend/src/shared/messages/job-repository.ts
backend/src/shared/messages/dynamo-job-repository.ts
backend/src/shared/messages/memory-job-repository.ts
backend/src/shared/messages/memory-job-repository.test.ts
```

### Dependência adicionada

```text
@aws-sdk/client-cloudwatch
```

## 3. Frontend

### Página e componentes

```text
frontend/src/pages/WorkerHealthPage.tsx
frontend/src/components/worker-health/WorkerStatusBanner.tsx
frontend/src/components/worker-health/WorkerHealthChecks.tsx
frontend/src/components/worker-health/WorkerKpiGrid.tsx
frontend/src/components/worker-health/WorkerActivityChart.tsx
frontend/src/components/worker-health/WorkerQueuePanel.tsx
frontend/src/components/worker-health/WorkerDlqPanel.tsx
frontend/src/components/worker-health/WorkerFailuresPanel.tsx
frontend/src/components/worker-health/WorkerStuckJobsPanel.tsx
frontend/src/components/worker-health/WorkerJobsTable.tsx
frontend/src/components/worker-health/FailureDetailsModal.tsx
frontend/src/components/worker-health/WorkerHealthSummaryCard.tsx
frontend/src/components/worker-health/format.ts
frontend/src/lib/use-worker-health.ts
```

### Integração

```text
frontend/src/App.tsx
frontend/src/components/Layout.tsx
frontend/src/pages/DashboardPage.tsx
frontend/src/lib/api/types.ts
```

### Comportamento

- dashboard mostra uma seção compacta com status, motivo, execuções, sucesso e falhas;
- `/worker` mostra a visão completa;
- atualização manual com loading;
- auto-refresh a cada 60 segundos;
- detalhes por job e por item de DLQ;
- telefones são mascarados;
- texto completo não é exibido.

## 4. Validação

```text
backend lint                 OK
backend build                OK
backend testes               OK — 228 testes / 44 arquivos
backend prettier             OK
frontend lint                OK
frontend build               OK
frontend testes              OK — 13 testes
serverless package dev       OK
```

## 5. Pendências antes de produção

- Publicar em dev.
- Validar visualmente os estados saudável/atenção/crítico.
- Validar o GSI `status-updatedAt-index` em uma tabela com volume.
- Publicar em PRD.
- Confirmar o endpoint `/admin/worker-health` no API Gateway de PRD.

## 6. Rollback

- Remover a rota e a função `adminWorkerHealth`.
- Remover o papel IAM e as envs adicionadas.
- Remover o GSI `status-updatedAt-index`.
- Reverter os componentes do frontend e a seção do dashboard.
- Reverter a dependência `@aws-sdk/client-cloudwatch`.

## 7. Limitações

- Métricas do CloudWatch têm latência de alguns minutos.
- O painel usa uma janela móvel de 5 horas.
- O cache pode servir dados com até 60 segundos de atraso.
- Detalhes de DLQ dependem de `ReceiveMessage` com visibility timeout zero; não removem mensagens.
- A validação de UI ainda é manual.

## 9. Correções pós-review

Após a revisão de código, foram corrigidos:

- `dynamodb:BatchGetItem` no papel da função para enriquecer itens da DLQ;
- `recentDlqAvailable` para diferenciar DLQ vazia de falha ao carregar detalhes;
- log de falha ao carregar detalhes da DLQ;
- `maxDurationMs` passou a usar `Maximum`, não `Average`;
- idade de item da DLQ passou a interpretar `SentTimestamp` como epoch em milissegundos;
- `failedJobs` e `retries` passaram a ser preenchidos mesmo sem CloudWatch;
- card de falhas do dashboard deixou de esconder o valor quando `metrics.available=false`;
- alarmes fora de `OK` passaram a gerar `WARN` (exceto `ALARM`, que continua `FAIL`);
- listas de falhas e jobs presos passaram a indicar truncamento;
- detalhes parciais da DLQ agora exibem aviso mesmo quando há itens de uma das filas;
- períodos sem tráfego passaram a usar `hasTraffic=false` e a UI mostra “—”, em vez de 100% de sucesso.

## 10. Arquivos de documentação

```text
CHANGELOG.md
docs/implementation-plan/README.md
docs/implementation-plan/49-WORKER-HEALTH-DASHBOARD-PLAN.md
docs/implementation-plan/50-WORKER-HEALTH-DASHBOARD-PLAN-REVIEW.md
docs/implementation-plan/51-WORKER-HEALTH-DASHBOARD-IMPLEMENTATION.md
```
