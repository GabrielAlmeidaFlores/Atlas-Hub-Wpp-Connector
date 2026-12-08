# 50 — Revisão independente do plano 49: painel de saúde do worker

**Plano revisado:** `docs/implementation-plan/49-WORKER-HEALTH-DASHBOARD-PLAN.md`.
**Revisão:** REVIEW-49-01.
**Repositório:** `project/Atlas-Hub-Wpp-Connector`.
**Revisão do repositório:** `830e171` em `master`, com o plano 49 ainda não commitado.
**Escopo da revisão:** aderência ao pedido, consistência interna, viabilidade, segurança, contratos, consultas de dados, testes, operação e documentação.
**Limitações:** não houve implementação; CloudWatch não foi consultado em runtime; custo/latência reais não foram medidos.

## Resultado geral

**REJECTED**

O plano tem boa estrutura visual e cobre os componentes de interface pedidos, mas ainda não é executável com segurança. Há lacunas que afetam o requisito central de “últimas 5 horas” e a confiabilidade do diagnóstico:

- a consulta de jobs por `updatedAt` não é suportada pelo índice atual;
- falhas parciais de CloudWatch/SQS não têm comportamento definido;
- IAM e variáveis de ambiente estão incompletos;
- autorização administrativa não está explícita;
- o contrato de detalhes da DLQ não existe;
- há contradição entre thresholds e alarmes.

## Findings

### H-01 — Consulta de jobs por janela de tempo está incorreta

**Severidade:** High
**Bloqueia implementação:** sim

**Evidência:**

- Plano 49, seção 7.1, propõe consultar `FAILED`, `UNKNOWN`, `SENDING` e `PROCESSING` pelo índice por status e filtrar `updatedAt` em memória.
- `backend/src/shared/messages/dynamo-job-repository.ts:375-397` usa o índice `status-createdAt-index`, com `Limit` e ordenação por `createdAt` decrescente.
- Não existe índice por `updatedAt`.
- `MemoryJobRepository.listByStatus` também ordena por `createdAt` (`backend/src/shared/messages/memory-job-repository.ts:231-245`).

**Impacto:**

Jobs criados há mais tempo, mas que falharam ou ficaram presos nas últimas 5 horas, podem ficar fora do `limit` por status e nunca aparecer no painel. Isso viola os requisitos de “últimas 5 horas”, “itens que falharam” e “jobs presos”.

**Remediação exigida:**

- Criar um índice `status-updatedAt-index` (ou equivalente) com `status` como partição e `updatedAt` como ordenação; atualizar `serverless.yml`, repositórios Dynamo e memória, interfaces e testes.
- Alternativa aceitável, se documentada: consulta paginada com critério explícito de parada, custo estimado e garantia de cobertura; não basta filtrar em memória após um `Limit`.
- Adicionar teste com job antigo atualizado recentemente para provar que ele aparece na janela.

### H-02 — Falhas parciais de CloudWatch/SQS/DynamoDB não têm comportamento definido

**Severidade:** High
**Bloqueia implementação:** sim

**Evidência:**

- Plano 49 agrega CloudWatch Metrics, CloudWatch Alarms, SQS, DynamoDB e conexão (seções 5–7), mas não define timeout, erro parcial, fallback ou status quando uma fonte falha.
- Os handlers admin atuais usam `try/catch` e retornam `500` em erro inesperado, por exemplo `backend/src/functions/admin-jobs.ts`.
- O plano não define `Promise.allSettled`, orçamento de tempo por fonte ou uso do cache em caso de falha.

**Impacto:**

Uma falha transitória no CloudWatch pode derrubar o dashboard inteiro ou fazer o painel declarar “saudável” sem dados suficientes. Isso compromete a confiança no diagnóstico.

**Remediação exigida:**

- Definir timeout por fonte e `Promise.allSettled`.
- Adicionar estados `UNKNOWN`/`WARN` por check.
- Definir resposta `200` com `status: DEGRADED` e motivo quando uma fonte falhar, ou `503` explícito; escolher e documentar.
- Usar cache anterior dentro da validade como fallback e indicar `stale: true`.
- Testar cada fonte falhando isoladamente.

### H-03 — IAM e variáveis de ambiente estão incompletos

**Severidade:** High
**Bloqueia implementação:** sim

**Evidência:**

- Plano 49, seção 7.2, propõe cache na `StateTable`, mas a seção 9 concede apenas `dynamodb:GetItem` e `dynamodb:Query`. Cache exige `PutItem`/`UpdateItem` (e possivelmente `DeleteItem`).
- `backend/serverless.yml:100-102` define `OUTBOUND_QUEUE_URL`, `DLQ_URL` e `WEBHOOK_QUEUE_URL`, mas **não** define `WEBHOOK_DLQ_URL`.
- `backend/src/shared/core/env.ts:135-137` espera `WEBHOOK_DLQ_URL`.
- Plano 49 inclui contagem de DLQ de webhook no contrato (seção 5).

**Impacto:**

O cache falharia ao gravar; a DLQ de webhook ficaria sem URL e a contagem poderia falhar ou retornar vazio. A função não teria permissões completas para o contrato prometido.

**Remediação exigida:**

- Adicionar `dynamodb:PutItem`/`UpdateItem` para a tabela de state, com condição/TTL definidos.
- Adicionar `WEBHOOK_DLQ_URL` ao environment da função e ao `serverless.yml`.
- Incluir os ARNs das quatro filas no IAM.
- Adicionar verificação de infraestrutura/documentação do diff de IAM.

### H-04 — Autorização administrativa não está explícita

**Severidade:** High
**Bloqueia implementação:** sim

**Evidência:**

- Plano 49, seção 9, menciona apenas “autorizer Cognito”.
- Os handlers administrativos existentes exigem `requireCognito` **e** `requireAdminMaster`, por exemplo `backend/src/functions/admin-jobs.ts` e `backend/src/functions/admin-queue.ts`.
- O painel expõe erros, destinatários mascarados e estado operacional.

**Impacto:**

A implementação pode aceitar qualquer usuário Cognito autenticado, ampliando o acesso a dados operacionais.

**Remediação exigida:**

- Especificar `requireCognito` + `requireAdminMaster` no handler.
- Adicionar testes de `401` sem token e `403` sem grupo `ADMIN_MASTER`.

### M-01 — Parâmetro `hours` sem validação nem limite

**Severidade:** Medium
**Bloqueia implementação:** sim, para evitar custo/abuso

**Evidência:**

- Plano 49 define `GET /admin/worker-health?hours=5` sem faixa, tipo ou validação.
- CloudWatch `GetMetricStatistics` pode gerar custo e latência com janelas grandes.

**Impacto:**

Requisições com `hours` arbitrário podem causar custo excessivo, timeout ou resposta inválida.

**Remediação exigida:**

- Validar `hours` como inteiro, com faixa explícita (por exemplo 1–24 ou 1–168).
- Alinhar `from`/`to` ao período de 300 s e rejeitar valores inválidos com `400`.
- Adicionar testes de limite.

### M-02 — Contrato de detalhes da DLQ está incompleto

**Severidade:** Medium
**Bloqueia implementação:** sim

**Evidência:**

- Plano 49 promete `WorkerDlqPanel` com itens recentes e botão **Detalhes**.
- O contrato da seção 5 traz apenas contagens em `dlq` (`visible`, `inFlight`).
- `backend/src/functions/admin-queue.ts` retorna para DLQ: `messageId`, `sqsMessageId`, `approximateReceiveCount`, `status`, `to` mascarado, `textPreview` e `textLength`.
- O modal planejado inclui `errorCode`, `errorMessage`, timestamps, endpoint e variante, que não existem nesse retorno.

**Impacto:**

O painel não tem de onde obter os detalhes prometidos para itens de DLQ.

**Remediação exigida:**

- Incluir `recentDlq` no contrato do health endpoint, ou definir uma extensão explícita de `/admin/dlq`.
- Incluir campos necessários ao modal, com mascaramento de telefone e sem texto completo.
- Adicionar teste de contrato.

### M-03 — Thresholds de erro contradizem o alarme existente

**Severidade:** Medium
**Bloqueia implementação:** sim

**Evidência:**

- Plano 49, seção 6, classifica 1–2 erros como “atenção” e ≥ 3 como “crítico”.
- `backend/serverless.yml:803-819` define o alarme `worker-errors` com threshold `1` e `GreaterThanOrEqualToThreshold`.
- O plano também afirma que qualquer alarme em `ALARM` é crítico.

**Impacto:**

Um único erro produz simultaneamente “atenção” pela métrica e “crítico” pelo alarme. O status exibido fica ambíguo.

**Remediação exigida:**

- Definir precedência: alarme em `ALARM` vence a métrica, ou alinhar os thresholds.
- Documentar a regra final na tabela de saúde e testá-la.

### M-04 — Rotas, navegação e integração do dashboard não estão nas tarefas

**Severidade:** Medium
**Bloqueia implementação:** sim

**Evidência:**

- Plano 49 lista `WorkerHealthPage.tsx` e componentes, mas não inclui alterações em `frontend/src/App.tsx` nem em `frontend/src/components/Layout.tsx`.
- O router atual está em `frontend/src/App.tsx`; o menu e os labels estão em `Layout.tsx:22-40`.

**Impacto:**

A página `/worker` não existirá na navegação e não será acessível.

**Remediação exigida:**

- Adicionar tarefas explícitas para rota, item de menu, label e estado ativo.
- Adicionar tarefa de integração da seção compacta no `DashboardPage`, incluindo loading/erro.

### M-05 — Convenção `src/features` não existe no frontend atual

**Severidade:** Medium
**Bloqueia implementação:** sim, até decisão de localização

**Evidência:**

- Plano 49 propõe `frontend/src/features/worker-health/...`.
- O frontend atual tem `src/components`, `src/pages`, `src/lib`, `src/stores`, `src/styles` e `src/test`; não há `src/features`.

**Impacto:**

Introduz uma nova convenção estrutural sem justificativa, contrariando a organização existente.

**Remediação exigida:**

- Mover o plano para `src/components/worker-health` ou `src/pages/worker-health`, ou justificar formalmente a nova convenção.
- Atualizar imports e o índice de estrutura no `AGENTS.md` se a convenção mudar.

### M-06 — Estratégia de teste de UI é insuficiente

**Severidade:** Medium
**Não bloqueia se houver validação manual documentada**

**Evidência:**

- Plano 49, seção 11, cobre “lint, build e testes existentes” e deixa testes de UI condicionais.
- O frontend não possui React Testing Library nem testes de componentes; só há teste do client HTTP.

**Impacto:**

Os requisitos de status, modal, refresh e auto-refresh não têm verificação automatizada nem plano manual detalhado.

**Remediação recomendada:**

- Definir roteiro manual de aceite por estado (saudável, atenção, crítico, fonte indisponível).
- Ou adicionar testes de componentes com infraestrutura justificada.

### L-01 — Definição de `successRate` ausente

**Severidade:** Low
**Evidência:** o contrato retorna `successRate`, mas não define se é `SENT / terminal`, `SENT / invocations` ou outra fórmula; `Invocations` inclui batches e retries.

**Remediação:** documentar a fórmula e testar com casos de retry/batch.

### L-02 — Estado sem tráfego não está nas regras

**Severidade:** Low
**Evidência:** plano cita risco de heartbeat isolado, mas a tabela de saúde não define o estado “sem invocações porque a fila está vazia”. `successRate` pode dividir por zero.

**Remediação:** representar como neutro/saudável e exibir “sem tráfego no período”.

### L-03 — Sem plano de rollback

**Severidade:** Low
**Evidência:** plano 49 tem fases de publicação, mas não descreve rollback da rota, componentes e IAM.

**Remediação:** documentar reversão de deploy e remoção segura da nova função/rota.

### L-04 — Paginação/limite de falhas e presos não especificado

**Severidade:** Low
**Evidência:** contrato retorna arrays sem limite/cursor; o plano não define truncamento.

**Remediação:** definir limite, ordenação e mensagem de “há mais itens”; linkar para Jobs/DLQ.

### L-05 — Alinhamento temporal do CloudWatch não especificado

**Severidade:** Low
**Evidência:** plano usa período de 300 s, mas não define alinhamento de `startTime`/`endTime`, tratamento de datapoints ausentes ou timezone.

**Remediação:** alinhar ao múltiplo de 300 s e documentar o tratamento de lacunas.

## Requisitos e rastreabilidade

| Requisito                            | Onde está no plano             | Status                                                                             |
| ------------------------------------ | ------------------------------ | ---------------------------------------------------------------------------------- |
| Visualização rápida do worker        | Dashboard + `WorkerHealthPage` | Parcial — falta rota/nav (M-04)                                                    |
| Saber se está saudável               | `WorkerStatusBanner` + checks  | Parcial — thresholds contraditórios (M-03)                                         |
| Descrição completa do motivo         | `WorkerHealthChecks`           | Coberto                                                                            |
| Últimas 5 horas                      | métricas + jobs                | Não coberto — consulta por `updatedAt` inválida (H-01)                             |
| Itens que falharam e não processaram | `WorkerFailuresPanel` + DLQ    | Parcial — H-01 e M-02                                                              |
| Botão de detalhes                    | `FailureDetailsModal`          | Parcial — contrato da DLQ incompleto (M-02)                                        |
| Componentes separados                | seção 8                        | Coberto                                                                            |
| Interface intuitiva/padronizada      | wireframe + design system      | Parcial — falta decisão de estrutura (M-05) e critérios responsivos/acessibilidade |
| Somente planejamento                 | documento 49                   | Coberto                                                                            |

## Verificação do repositório

**Verificado:**

- `DashboardPage` atual e seus 4 KPIs.
- APIs `/admin/connection`, `/admin/queue`, `/admin/dlq`, `/admin/jobs?status=ALL`.
- Alarmes `dlq-visible`, `webhook-dlq-visible`, `queue-age`, `worker-errors`.
- Ausência de uso de CloudWatch no backend.
- Ausência de biblioteca de gráficos no frontend.
- Índice `status-createdAt-index` e comportamento de `listByStatus`.
- `src/features` inexistente no frontend.
- `WEBHOOK_QUEUE_URL` presente e `WEBHOOK_DLQ_URL` ausente no `serverless.yml`.

**Contradito pelo repositório:**

- O plano assume que filtrar `updatedAt` em memória após `listByStatus` cobre a janela de 5 horas; o índice e o `Limit` não garantem isso.
- O plano promete detalhes de DLQ que o contrato atual de `/admin/dlq` não fornece.
- O plano concede IAM de leitura, mas planeja escrever cache.

**Não verificado:**

- Custo e latência reais de CloudWatch no ambiente.
- Comportamento visual em produção.
- Disponibilidade das métricas para janelas de 5 horas em todos os cenários.

## Arquitetura e padrões

- O plano usa o design system existente, o que é adequado.
- A nova função admin segue o padrão de funções separadas por responsabilidade.
- A introdução de `src/features` não segue a estrutura atual do frontend.
- A autorização deve seguir o padrão `requireCognito` + `requireAdminMaster`.
- O cache em `StateTable` deve seguir o padrão de TTL/estado existente.
- Nenhuma dependência nova de gráfico é necessária; a decisão é adequada.

## Testes

- As regras de saúde têm boa intenção de teste unitário, mas falta tabela de casos e testes de precedência.
- Falta teste de consulta de jobs por janela de tempo.
- Faltam testes de falha parcial de fontes.
- Faltam testes de autorização.
- Faltam testes de contrato da DLQ.
- Falta verificação de UI ou roteiro manual formal.

## Riscos e documentação

- O plano reconhece latência do CloudWatch, mas não a trata como estado explícito.
- O plano não define rollback.
- O plano não nomeia a atualização de `App.tsx`/`Layout.tsx`.
- A documentação de operação (runbook do painel) não está prevista.
- A documentação de contrato da API não está prevista.

## Correções obrigatórias antes da implementação

1. Corrigir a estratégia de consulta de jobs por `updatedAt` (H-01).
2. Definir comportamento para falha parcial de fontes (H-02).
3. Completar IAM e env de webhook DLQ/cache (H-03).
4. Explicitar `requireAdminMaster` e testes de autorização (H-04).
5. Validar e limitar `hours` (M-01).
6. Definir o contrato de detalhes da DLQ (M-02).
7. Resolver a contradição de thresholds/alarme (M-03).
8. Incluir rota, menu e integração do dashboard nas tarefas (M-04).
9. Decidir a localização dos componentes (`features` vs estrutura atual) (M-05).

## Recomendações não bloqueantes

- Definir a fórmula de `successRate`.
- Tratar “sem tráfego” como estado neutro.
- Documentar rollback e runbook.
- Definir limites/paginação para falhas e jobs presos.
- Alinhar janelas do CloudWatch e documentar lacunas.
- Adicionar verificação manual de UI ou testes de componente.
- Definir TTL e invalidação do cache.

## Re-review

**Necessária.** O plano deve ser revisado novamente após as correções obrigatórias, com evidências de repositório e contratos atualizados. Não implementar antes disso.
