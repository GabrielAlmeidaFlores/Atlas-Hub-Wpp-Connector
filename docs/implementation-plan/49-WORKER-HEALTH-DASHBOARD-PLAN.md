# 49 — Plano: painel de saúde do worker

**Status:** planejamento. Nenhum código de aplicação alterado.
**Repositório:** `project/Atlas-Hub-Wpp-Connector`.
**Escopo:** visualização rápida e detalhada da saúde do worker de mensagens em PRD, janela das últimas 5 horas.
**Regra:** toda mudança deve atualizar `CHANGELOG.md` e este diretório de implementation-plan.

## 1. Objetivo

Dar visibilidade rápida e explicável sobre a saúde do worker de mensagens, respondendo:

- o worker está saudável agora?
- se não está, por quê?
- houve falhas nas últimas 5 horas?
- quais jobs não foram processados com sucesso?
- quais itens estão presos ou na DLQ?
- como abrir os detalhes de cada falha?

A interface deve ser intuitiva, visualmente consistente com o admin atual e separada em componentes por responsabilidade.

## 2. Contexto atual

O dashboard (`frontend/src/pages/DashboardPage.tsx`) já mostra:

- status da conexão;
- fila visível;
- DLQ;
- status do conector.

APIs existentes:

```text
GET /admin/connection
GET /admin/queue
GET /admin/dlq
GET /admin/jobs?status=ALL
```

Alarmes existentes em PRD:

```text
atlas-hub-wpp-connector-dlq-visible-prod
atlas-hub-wpp-connector-webhook-dlq-visible-prod
atlas-hub-wpp-connector-queue-age-prod
atlas-hub-wpp-connector-worker-errors-prod
```

O backend ainda não consulta CloudWatch Metrics nem CloudWatch Alarms. O frontend não possui biblioteca de gráficos, então o plano evita adicionar dependência nova.

## 3. Experiência proposta

### 3.1 Dashboard

Adicionar uma seção **Saúde do worker** no topo do dashboard, compacta:

- faixa de status geral: `Saudável`, `Atenção` ou `Crítico`;
- resumo em uma frase explicando o motivo;
- 4 KPIs: execuções, taxa de sucesso, falhas e fila/idade;
- mini checklist com os checks principais;
- botão **Ver detalhes** para `/worker`.

### 3.2 Página `/worker`

Nova página dedicada, com os seguintes componentes independentes:

1. **WorkerStatusBanner**
   - status geral;
   - janela “Últimas 5 horas”;
   - horário da última atualização;
   - botão Atualizar com loading;
   - auto-refresh a cada 60 segundos.

2. **WorkerHealthChecks**
   - lista de verificações com ícone de sucesso/atenção/erro;
   - cada item com título, valor e explicação em português;
   - exemplos:
     - `Erros do worker: 0 nas últimas 5h`;
     - `Fila: 2 mensagens, mais antiga há 3 min`;
     - `DLQ: 0 mensagens`;
     - `Jobs presos: nenhum`;
     - `Conexão: pareada`;
     - `Alarmes: 4/4 OK`.

3. **WorkerKpiGrid**
   - execuções;
   - taxa de sucesso;
   - falhas;
   - retries;
   - duração média e máxima.

4. **WorkerActivityChart**
   - linha/colunas por bucket de 5 minutos;
   - execuções, erros e falhas;
   - implementação em SVG/CSS, sem nova dependência.

5. **WorkerQueuePanel**
   - visíveis, em voo, atrasadas;
   - idade da mensagem mais antiga;
   - thresholds visuais;
   - link para `/queue`.

6. **WorkerDlqPanel**
   - quantidade na DLQ de saída e de webhook;
   - itens recentes com destinatário mascarado e preview;
   - botão **Detalhes** por item;
   - link para `/dlq`.

7. **WorkerFailuresPanel**
   - jobs `FAILED` ou `UNKNOWN` atualizados nas últimas 5h;
   - tabela com status, tentativas, destinatário mascarado, erro e atualização;
   - botão **Detalhes** por linha.

8. **WorkerStuckJobsPanel**
   - jobs em `SENDING` ou `PROCESSING` acima do limite;
   - botão **Detalhes**;
   - indicação de possível execução travada.

9. **FailureDetailsModal**
   - messageId;
   - status;
   - tentativas;
   - destinatário mascarado;
   - endpoint, variante e estratégia;
   - `errorCode` e `errorMessage`;
   - `createdAt`, `updatedAt`, `sendStartedAt`;
   - `providerMessageId`;
   - preview do texto;
   - botão para copiar o messageId.

## 4. Wireframe

### Dashboard

```text
┌──────────────────────────────────────────────────────────────┐
│ Saúde do worker                              [Ver detalhes]  │
│ ● Saudável — sem erros, DLQ vazia e fila em dia              │
├──────────────┬──────────────┬──────────────┬─────────────────┤
│ Execuções    │ Sucesso      │ Falhas       │ Fila            │
│ 128          │ 99,2%        │ 1            │ 2 · 3 min       │
├──────────────┴──────────────┴──────────────┴─────────────────┤
│ ✓ Erros do worker  0     ✓ DLQ 0     ✓ Conexão pareada       │
└──────────────────────────────────────────────────────────────┘
```

### Página `/worker`

```text
┌──────────────────────────────────────────────────────────────┐
│ Saúde do worker                    Últimas 5h   [Atualizar]  │
│ ● Saudável — 128 execuções, 0 erros, DLQ vazia               │
├──────────────────────────────────────────────────────────────┤
│ Execuções │ Sucesso │ Falhas │ Retries │ Duração média        │
├──────────────────────────────────────────────────────────────┤
│ Atividade por 5 min                                          │
│ ▁▂▃▅▆▇█▇▆▅▃▂▁                                                 │
├───────────────────────────────┬──────────────────────────────┤
│ Por que está saudável         │ Fila e DLQ                   │
│ ✓ Erros 0                     │ Visíveis 0 · Em voo 0        │
│ ✓ DLQ 0                       │ Atrasadas 0 · Idade 0 s      │
│ ✓ Conexão pareada             │ DLQ saída 0 · webhook 0      │
│ ✓ Alarmes 4/4 OK              │                              │
├───────────────────────────────┴──────────────────────────────┤
│ Jobs com falha nas últimas 5h                                │
│ [tabela com Detalhes]                                        │
├──────────────────────────────────────────────────────────────┤
│ Jobs presos                                                  │
│ [tabela com Detalhes]                                        │
└──────────────────────────────────────────────────────────────┘
```

## 5. Contrato de API

Criar a função `adminWorkerHealth` e a rota:

```text
GET /admin/worker-health?hours=5
```

Resposta proposta:

```json
{
  "window": { "hours": 5, "from": "2026-12-08T08:00:00.000Z", "to": "2026-12-08T13:00:00.000Z" },
  "status": "HEALTHY",
  "summary": "Sem erros, DLQ vazia e fila em dia.",
  "generatedAt": "2026-12-08T13:00:10.000Z",
  "checks": [
    {
      "id": "lambda-errors",
      "label": "Erros do worker",
      "status": "PASS",
      "value": "0",
      "description": "Nenhum erro de execução nas últimas 5 horas."
    }
  ],
  "metrics": {
    "invocations": 128,
    "errors": 0,
    "throttles": 0,
    "successRate": 99.2,
    "failedJobs": 1,
    "retries": 2,
    "avgDurationMs": 16800,
    "maxDurationMs": 42100,
    "buckets": [
      { "startAt": "2026-12-08T12:55:00.000Z", "invocations": 4, "errors": 0, "failedJobs": 0 }
    ]
  },
  "queue": { "visible": 0, "inFlight": 0, "delayed": 0, "oldestMessageAgeSeconds": 0 },
  "dlq": {
    "outbound": { "visible": 0, "inFlight": 0 },
    "webhook": { "visible": 0, "inFlight": 0 }
  },
  "failedJobs": [
    {
      "messageId": "01M9...",
      "status": "FAILED",
      "attempts": 3,
      "to": "***2074",
      "errorCode": "SEND_ERROR",
      "errorMessage": "Connection Failure",
      "endpointId": "01M8...",
      "variantId": "v2",
      "strategy": "round_robin",
      "createdAt": "...",
      "updatedAt": "..."
    }
  ],
  "stuckJobs": [],
  "alarms": [
    { "name": "atlas-hub-wpp-connector-worker-errors-prod", "state": "OK", "reason": "..." }
  ],
  "connection": { "status": "PAIRED", "lastConnectedAt": "...", "phone": "***2074" }
}
```

## 6. Regras de saúde

Status geral:

- `CRITICAL` se qualquer item crítico falhar;
- `DEGRADED` se houver apenas itens de atenção;
- `HEALTHY` se todos os checks passarem.

| Check                   | Saudável             | Atenção        | Crítico                  |
| ----------------------- | -------------------- | -------------- | ------------------------ |
| Erros Lambda            | 0                    | 1–2 no período | ≥ 3 ou alarme em `ALARM` |
| Throttles               | 0                    | ≥ 1            | ≥ 3                      |
| DLQ saída/webhook       | 0                    | —              | ≥ 1                      |
| Idade da fila           | < 300 s              | 300–900 s      | > 900 s                  |
| Jobs presos             | nenhum               | 1 com > 10 min | 1 com > 30 min           |
| Jobs `FAILED`/`UNKNOWN` | 0                    | 1–3            | > 3                      |
| Retries                 | 0                    | ≥ 1            | —                        |
| Conexão                 | `PAIRED`/`CONNECTED` | `PAIRING`      | `UNPAIRED`/`LOGGED_OUT`  |
| Alarmes                 | todos `OK`           | —              | qualquer `ALARM`         |

Cada check deve retornar uma descrição pronta para o usuário explicando o valor e o motivo.

## 7. Fontes de dados

| Dado                                           | Fonte                                                   |
| ---------------------------------------------- | ------------------------------------------------------- |
| Invocações, erros, throttles, duração, buckets | CloudWatch Metrics — Lambda `outboundWorker`            |
| Alarmes                                        | CloudWatch `DescribeAlarms`                             |
| Fila e DLQ de saída                            | SQS `GetQueueAttributes` (já existe em `OutboundQueue`) |
| Fila e DLQ de webhook                          | SQS `GetQueueAttributes`                                |
| Jobs com falha/presos                          | DynamoDB `JobsTable`, índice `status-createdAt-index`   |
| Conexão                                        | `ConnectionService` (DynamoDB state)                    |
| Pacing/cooldown                                | `StateTable` — `PACING/outbound`                        |

### 7.1 Estratégia para jobs

Para não criar GSI novo:

- consultar `FAILED`, `UNKNOWN`, `SENDING` e `PROCESSING` no índice por status;
- filtrar em memória por `updatedAt >= from` (falhas) ou por idade (presos);
- limitar a quantidade por status;
- mascarar o destinatário.

### 7.2 Cache

CloudWatch Metrics pode adicionar latência. Planejar cache de 30 segundos na tabela de state:

```text
pk = WORKER_HEALTH
sk = summary
```

O endpoint retorna o cache quando estiver dentro da janela e recalcula após expirar.

## 8. Componentes e arquivos

### Frontend

```text
src/pages/DashboardPage.tsx                         — seção compacta
src/pages/WorkerHealthPage.tsx                      — página /worker
src/features/worker-health/WorkerStatusBanner.tsx
src/features/worker-health/WorkerHealthChecks.tsx
src/features/worker-health/WorkerKpiGrid.tsx
src/features/worker-health/WorkerActivityChart.tsx
src/features/worker-health/WorkerQueuePanel.tsx
src/features/worker-health/WorkerDlqPanel.tsx
src/features/worker-health/WorkerFailuresPanel.tsx
src/features/worker-health/WorkerStuckJobsPanel.tsx
src/features/worker-health/FailureDetailsModal.tsx
src/features/worker-health/useWorkerHealth.ts
src/features/worker-health/types.ts
src/lib/api/types.ts                                — tipos da resposta
```

Reutilizar:

```text
PageHeader, Card, CardHeader, StatCard, Badge, Alert,
DataTable, EmptyState, Skeleton, Button, Modal, useConfirm
```

### Backend

```text
src/functions/admin-worker-health.ts
src/shared/worker-health/service.ts
src/shared/worker-health/health-rules.ts
src/shared/worker-health/cloudwatch-client.ts
src/shared/worker-health/types.ts
src/shared/worker-health/service.test.ts
src/functions/admin-worker-health.test.ts
```

## 9. IAM e infraestrutura

Nova função `adminWorkerHealth` com role dedicada:

```text
cloudwatch:GetMetricStatistics
cloudwatch:DescribeAlarms
sqs:GetQueueAttributes
dynamodb:GetItem
dynamodb:Query
```

Recursos:

- 4 filas SQS;
- `JobsTable` e índice `status-createdAt-index`;
- `StateTable`;
- CloudWatch metrics/alarms do prefixo do serviço.

Adicionar a rota no `serverless.yml` com autorizer Cognito e timeout de 20 s.

## 10. Fases de implementação

1. **Backend**: tipos, cliente CloudWatch, regras de saúde, serviço e endpoint com testes.
2. **Frontend**: hook, página `/worker`, componentes separados e seção compacta no dashboard.
3. **Detalhes**: modal de falha, DLQ e jobs presos.
4. **Polimento**: skeletons, empty states, auto-refresh, acessibilidade e responsividade.
5. **Publicação**: dev, validação visual e PRD.

## 11. Testes

- Regras de saúde com tabela de casos (saudável, atenção, crítico).
- Serviço com dependências injetadas de métricas/fila/jobs.
- Handler com auth e validação de `hours`.
- Frontend: lint, build e testes existentes; testes de formatação de status se houver infraestrutura.
- Validação manual em dev com dados reais e depois em PRD.

## 12. Riscos e limitações

- Métricas do CloudWatch têm latência de alguns minutos; o painel é quase tempo real, não instantâneo.
- A janela de 5 horas é móvel; comparações históricas ficam fora do escopo inicial.
- Jobs são consultados pelo índice de status; pode haver custo/latência se o volume crescer muito.
- O modal não deve expor texto completo nem telefone completo; usar preview e máscara.
- Não usar o heartbeat isoladamente para declarar unhealthy: worker event-driven pode ficar sem execuções quando a fila está vazia.

## 13. Critérios de aceite

- Dashboard mostra status geral com motivo em uma frase.
- `/worker` mostra métricas, checks, fila, DLQ, falhas e jobs presos em componentes separados.
- Cada falha e item de DLQ possui botão **Detalhes** com modal.
- Status saudável/atenção/crítico é explicado por checks objetivos.
- Atualização manual tem loading; auto-refresh funciona.
- Nenhum telefone completo ou conteúdo integral de mensagem é exposto.
- `lint`, `build` e `test` passam em backend e frontend.

## 14. Fora do escopo inicial

- Histórico além de 5 horas.
- Comparação entre ambientes.
- Ações de reprocessamento dentro do painel de saúde.
- Gráficos avançados com biblioteca externa.
- Métricas do `pairingWorker` e do `webhookWorker` além dos checks básicos de fila/DLQ.

## 15. Arquivos de documentação

```text
CHANGELOG.md
docs/implementation-plan/README.md
docs/implementation-plan/49-WORKER-HEALTH-DASHBOARD-PLAN.md
```
