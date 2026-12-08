# 45 — Plano: confirmação de ações sensíveis, fallback de webhook e loading obrigatório

**Status:** implementado. A confirmação de ações sensíveis e o fallback de webhook já foram publicados; loading e lint ainda estão sem commit.
**Repositório:** `project/Atlas-Hub-Wpp-Connector`.
**Escopo:** endurecimento operacional do painel admin e resiliência do webhook interno entre endpoints.
**Regra de processo:** toda mudança deve atualizar `CHANGELOG.md` e este diretório de implementation-plan. A regra foi formalizada no `AGENTS.md`.

## 1. Motivo

Três problemas motivaram as mudanças.

### 1.1 Rotação acidental de token

A rotação de token de endpoint no painel admin era uma ação de um clique, sem confirmação. Em produção, um token do endpoint `leads-incorporadores` foi rotacionado acidentalmente, exigindo atualização imediata da integração consumidora no Atlas Hub e validação manual do novo token.

Ação sensível sem confirmação cria risco de:

- quebra imediata de integrações que usam o token antigo;
- falha silenciosa em webhooks de entrada;
- necessidade de intervenção manual em produção.

### 1.2 Webhook de status rejeitado por falta de `leadName`

O endpoint `status-grupo-atlas` exige `body.message.leadName`. O payload do webhook de saída omitia esse campo quando o job não tinha `leadName`, resultando em `HTTP 400` permanente e perda da notificação de status no grupo. O envio ao lead não era afetado, mas o grupo deixava de receber a atualização.

### 1.3 Botões de ação sem loading padrão

O painel tinha botões que executavam requests sem indicar carregamento, permitindo clique duplo e falta de feedback. Não havia regra automatizada para impedir que novos botões fossem adicionados sem loading.

## 2. Decisões

1. **Confirmação obrigatória para ações sensíveis** usando o `ConfirmDialog` já existente no design system, com título, descrição do impacto e botões Cancelar/Confirmar.
2. **Fallback de nome no payload do webhook**, preservando o contrato do `status-grupo-atlas` e evitando perda de notificações.
3. **Loading padrão via `isLoading`** em `Button`, `IconButton` e `NavButton`, com spinner e bloqueio durante a execução.
4. **Controle de ações concorrentes por chave** com o hook `useBusyKeys`, evitando que uma ação apague o loading de outra.
5. **Regra de lint customizada** `wpp/require-action-button-loading` para impedir regressão.
6. **Testes da regra** com `RuleTester` para validar os casos cobertos.
7. **Documentação obrigatória por mudança**, formalizada no `AGENTS.md` e aplicada neste documento.

### 2.1 Alternativas descartadas

- Usar `window.confirm`: não oferece descrição do impacto nem segue o design system.
- Remover `body.message.leadName` dos `requiredPaths` do `status-grupo-atlas`: os templates continuariam referenciando o campo e falhariam na renderização.
- Exigir `leadName` na entrada do endpoint `leads-incorporadores`: poderia bloquear leads válidos sem nome.
- Desabilitar globalmente todos os botões durante qualquer ação: simples, mas piora a UX e não resolve o problema de feedback por ação.

## 3. O que foi feito

### 3.1 Confirmação de ações sensíveis

O `ConfirmDialog` passou a ser usado em:

- rotação de token de endpoint;
- exclusão de endpoint;
- teste de webhook;
- marcação de job como `SENT`/`FAILED`;
- reenfileiramento de job;
- revelação de conteúdo de mensagem;
- remoção de conexão;
- revogação de link de conexão;
- geração de link de conexão;
- revogação de API key.

Arquivos principais:

- `frontend/src/pages/EndpointsPage.tsx`
- `frontend/src/pages/JobsPage.tsx`
- `frontend/src/pages/ConnectionPage.tsx`
- `frontend/src/pages/ApiKeysPage.tsx`

### 3.2 Fallback de `leadName` nos webhooks

`buildWebhookPayload` agora sempre envia `message.leadName`:

- usa o nome real quando o job possui `leadName`;
- usa `Lead sem nome` quando o campo está ausente.

Arquivos:

- `backend/src/shared/core/constants.ts` — constante `WEBHOOK_LEAD_NAME_FALLBACK`;
- `backend/src/shared/webhooks/payload.ts` — resolução do fallback;
- `backend/src/shared/webhooks/webhooks.test.ts` — teste do caso sem nome.

### 3.3 Loading obrigatório em botões de ação

Foi criado o hook `frontend/src/lib/use-busy-keys.ts` para rastrear múltiplas ações em andamento por chave. Cada página usa chaves independentes por item e ação.

Botões atualizados:

- `QueuePage`: atualizar;
- `JobsPage`: atualizar, marcar `SENT`/`FAILED`, reenfileirar e revelar;
- `ApiKeysPage`: revogar e copiar chave;
- `ConnectionPage`: atualizar, apagar conexão, copiar link, revogar link e copiar link criado;
- `EndpointsPage`: atualizar, histórico, rotacionar token, excluir endpoint, copiar token e executar dry-run;
- `Layout`: logout via `NavButton`.

Componentes:

- `IconButton` agora aceita `isLoading`, repassa ao `Button` e oculta o ícone durante o carregamento;
- `NavButton` agora aceita `isLoading`, exibe spinner e bloqueia o botão durante a ação.

### 3.4 Regra de lint customizada

Arquivo: `frontend/eslint-rules/require-action-button-loading.js`.

A regra exige `isLoading` em `Button`, `IconButton` e `NavButton` quando:

- o `onClick` referencia função `async` declarada no arquivo;
- o `onClick` usa `useCallback(async …)`;
- o `onClick` é um arrow/function `async`;
- o handler executa chamada `void <call>()`;
- o botão é `type="submit"`.

Botões que apenas alteram estado local (`abrir modal`, `editar`, `resetar`, `fechar`) não são sinalizados.

A regra está registrada em `frontend/eslint.config.mjs` como `wpp/require-action-button-loading`.

### 3.5 Testes da regra

Arquivo: `frontend/eslint-rules/require-action-button-loading.test.js`.

Casos cobertos:

- handler assíncrono por identificador;
- arrow assíncrono inline;
- `useCallback(async …)`;
- botão `type="submit"`;
- `IconButton`;
- `NavButton`;
- chamada `void` em `navigator.clipboard.writeText`;
- botão síncrono ignorado;
- botão com `isLoading` ignorado.

`frontend/vitest.config.ts` passou a incluir `eslint-rules/**/*.test.js`.

## 4. Validação

Executado no frontend:

```text
eslint (com a regra)   OK — 0 erros
prettier               OK
tsc + vite build       OK
vitest                 OK — 13 testes (2 do client + 11 da regra)
```

Validação manual da regra com arquivo temporário:

- botão assíncrono sem `isLoading` foi sinalizado;
- botão síncrono não foi sinalizado;
- `type="submit"` foi sinalizado;
- `IconButton` foi sinalizado;
- `NavButton` passou a ser sinalizado após inclusão no conjunto;
- chamada `void navigator.clipboard.writeText(...)` passou a ser sinalizada após ajuste.

Validação do fallback em produção:

- token novo autenticou no endpoint `leads-incorporadores`;
- token antigo retornou `401`;
- evento `TEST` retornou `200 IGNORED`;
- condição válida sem telefone retornou `400`, sem enfileirar mensagem;
- nenhum job novo foi criado durante a validação.

## 5. Riscos e limitações

- A regra analisa apenas chamadas diretas no mesmo arquivo. Handlers assíncronos importados de outro módulo ou chamadas transitivas não são detectados.
- `type="submit"` é tratado como ação por definição; formulários síncronos também exigirão `isLoading`.
- A regra depende do nome do componente (`Button`, `IconButton`, `NavButton`). Componentes com alias ou nomes diferentes não são cobertos.
- O loading é visual e não substitui idempotência ou proteção no backend.

## 6. Rollback

- Reverter os arquivos de página remove os estados de loading e volta ao comportamento anterior.
- Reverter `frontend/eslint-rules/` e a entrada em `eslint.config.mjs` desativa a regra.
- Reverter `payload.ts` e a constante remove o fallback e restaura a omissão de `leadName`.

## 7. Arquivos afetados

```text
AGENTS.md
CHANGELOG.md
docs/implementation-plan/README.md
docs/implementation-plan/45-ADMIN-SAFETY-AND-ACTION-LOADING.md
backend/src/shared/core/constants.ts
backend/src/shared/webhooks/payload.ts
backend/src/shared/webhooks/webhooks.test.ts
frontend/eslint.config.mjs
frontend/eslint-rules/require-action-button-loading.js
frontend/eslint-rules/require-action-button-loading.test.js
frontend/vitest.config.ts
frontend/src/lib/use-busy-keys.ts
frontend/src/components/ui/icon-button/index.tsx
frontend/src/components/ui/nav-button/index.tsx
frontend/src/components/Layout.tsx
frontend/src/pages/ApiKeysPage.tsx
frontend/src/pages/ConnectionPage.tsx
frontend/src/pages/EndpointsPage.tsx
frontend/src/pages/JobsPage.tsx
frontend/src/pages/QueuePage.tsx
```
