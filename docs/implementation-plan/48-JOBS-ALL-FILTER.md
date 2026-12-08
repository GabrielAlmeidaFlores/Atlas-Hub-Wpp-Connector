# 48 — Filtro “Todos” na página de Jobs

**Status:** implementado e validado localmente. Ainda não publicado.
**Repositório:** `project/Atlas-Hub-Wpp-Connector`.
**Escopo:** listagem de jobs no painel admin e contrato `GET /admin/jobs`.
**Regra:** toda mudança deve atualizar `CHANGELOG.md` e este diretório de implementation-plan.

## 1. Motivo

A página de Jobs abria com o filtro `UNKNOWN`. Jobs em `RETRYING`, `FAILED`, `QUEUED` e outros estados ficavam ocultos até o usuário trocar o filtro manualmente. Isso dificultou a visualização do job `01M9AX1SHPDEW000TKJDNNAXP7`, que estava em `RETRYING` por causa do erro de timing humano.

## 2. Decisão

Adicionar a opção **Todos** (`ALL`) e torná-la o filtro inicial da página.

No backend, `GET /admin/jobs` passou a aceitar `status=ALL` e a omitir o status também resolve para `ALL`.

Para montar a lista completa sem criar um novo índice no DynamoDB, o handler consulta os sete status no índice `status-createdAt-index`, mescla os resultados, ordena por `createdAt` decrescente e aplica o limite.

## 3. O que mudou

### Frontend

`frontend/src/pages/JobsPage.tsx`:

- opção `{ value: 'ALL', label: 'Todos' }`;
- estado inicial `ALL`;
- requisição `GET /admin/jobs?status=ALL&limit=50`.

### Backend

`backend/src/shared/core/constants.ts`:

- constante `JOB_STATUS_FILTER_ALL = 'ALL'`.

`backend/src/functions/admin-jobs.ts`:

- `parseStatus` aceita `ALL` e trata status omitido como `ALL`;
- `listStatus` consulta cada status;
- `toItems` achata os resultados;
- `compareByCreatedAtDesc` ordena por `createdAt` decrescente;
- a lista final é limitada pelo `limit` recebido.

### Teste

`backend/src/functions/admin-jobs.test.ts`:

- teste `lists all jobs when status is ALL`, com jobs em `QUEUED` e `FAILED`, validando a ordem por `createdAt`.

## 4. Comportamento e limitações

- `ALL` executa sete queries, uma por status. É aceitável para a tela administrativa e evita alteração de schema/índice.
- O filtro `ALL` não retorna `nextCursor`. A página atual não usa paginação; os filtros por status continuam com cursor.
- A ordenação é feita em memória após a mesclagem, limitada ao `limit` de cada status.

## 5. Validação

```text
vitest admin-jobs.test.ts   OK — 6 testes
eslint backend              OK
tsc --noEmit                OK
vitest backend (suíte)      OK — 216 testes / 41 arquivos
eslint frontend             OK
tsc + vite build            OK
vitest frontend             OK — 13 testes
```

## 6. Rollback

- Remover a opção `ALL` do frontend e voltar o estado inicial para `UNKNOWN`.
- Remover o branch `ALL` do handler e a constante `JOB_STATUS_FILTER_ALL`.
- Remover o teste novo.

## 7. Arquivos afetados

```text
CHANGELOG.md
docs/implementation-plan/README.md
docs/implementation-plan/48-JOBS-ALL-FILTER.md
backend/src/shared/core/constants.ts
backend/src/functions/admin-jobs.ts
backend/src/functions/admin-jobs.test.ts
frontend/src/pages/JobsPage.tsx
```
