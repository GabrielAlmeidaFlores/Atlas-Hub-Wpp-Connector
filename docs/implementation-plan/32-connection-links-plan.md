# 32 — Links assinados de conexão WhatsApp

> **Revisão 2** — corrige os achados H1, H2, H3 e M1–M6 da revisão 33.
> Substitui integralmente a revisão anterior.
>
> **Revisão 3** — ajuste de produto após feedback: o link pode ser gerado com
> conexão ativa. Nesse caso ele recebe `allowReplace: true` e, ao ser usado,
> substitui a conexão atual. O botão “Gerar link” fica sempre visível no admin.

## 1. Objetivo

Permitir que um administrador gere um link de uso único, com validade configurável em horas, para que outra pessoa abra a página, pareie o WhatsApp do conector e, ao concluir, o link deixe de funcionar automaticamente.

Fluxo resumido:

```text
Admin gera link (horas)
  → token aleatório + hash no DynamoDB + expiração
  → pessoa abre GET /connect/{token}
  → página com botão "Conectar WhatsApp"
  → POST /connect/{token}/start dispara o pairing worker
  → página mostra QR com auto-refresh
  → pessoa escaneia
  → pairing worker grava PAIRED
  → GET seguinte detecta PAIRED, marca link como USED e mostra sucesso
  → novos acessos não permitem parear novamente
```

## 2. Contexto verificado

Repositório: `project/Atlas-Hub-Wpp-Connector`.

Comportamento atual relevante (verificado no código):

- `src/functions/connection-qr.ts` expõe `GET /connection/qr?token=...` e dispara o pareamento no GET.
- `src/shared/qr/access.ts` valida o token público com `isValidQrToken`.
- `src/shared/qr/token-provider.ts` lê `QR_ACCESS_TOKEN` ou SSM, com cache por cold start.
- `src/functions/pairing-worker.ts` usa Baileys, grava QR em `PAIRING/qr` e, ao abrir conexão, grava `PAIRED` em `CONNECTION/status`.
- `src/shared/connection/connection-service.ts` centraliza status, QR, `markPairing`, `clearPairing` e `isReady`.
- `src/shared/connection/pairing-trigger.ts` invoca a Lambda `pairingWorker` ou é no-op no modo local.
- `StateTable` (`${service}-state-${stage}`) tem PK `pk`, SK `sk` e TTL habilitado no atributo `ttl`.
- `StateRepository` (`src/shared/state/state-repository.ts`) expõe `get`, `put`, `delete`, `deleteByPk`, `acquireLock`, `releaseLock`, `incrementCounter`; **não** expõe listagem/query.
- `src/shared/http/response.ts` já possui `gone`, `tooManyRequests`, `serviceUnavailable`, `getCorsHeaders`; `HTTP_GONE` já existe em `src/shared/core/constants.ts`.
- Rotas admin usam `apiAuthorizer` + `requireCognito` + `requireAdminMaster`.
- `src/functions/admin-connection.ts` já expõe `GET/POST/DELETE /admin/connection`, com `AuditService`.
- `serverless.yml` ativa `provider.logs.restApi.accessLogging: true` e o formato inclui `"path":"$context.path"`.
- `MILLISECONDS_PER_HOUR` **não** existe em `src/shared/core/constants.ts` (existe `MILLISECONDS_PER_SECOND` e `MILLISECONDS_PER_DAY`).
- `local/create-infra.ts` já cria a tabela `state` e habilita TTL.
- Admin React/Vite em `admin/`; `ConnectionPage.tsx` exibe status, QR e ações.
- `admin/src/lib/api/client.ts` usa `API_BASE_URL` e `Authorization: Bearer <cognito>`.
- Plans anteriores seguem o padrão `NN-nome-plan.md`; o índice fica em `docs/implementation-plan/README.md`.

## 3. Escopo

### Incluído

- Criação, listagem e revogação de links de conexão no admin.
- Página pública de onboarding com botão explícito para iniciar o pareamento.
- Validade configurável em horas: padrão 24, mínimo 1, máximo 168.
- Uso único: invalidação ao conectar.
- Revogação dos links pendentes ao criar um novo.
- Expiração e revogação retornando `410 Gone`.
- Rate limit no fluxo público, com limite mais restrito no `start`.
- Auditoria de criação/revogação.
- UI na tela **Conexão** do admin.
- Testes unitários, de handler e de integração.
- Redação do token nos access logs.
- Atualização de documentação e changelog.

### Fora de escopo

- Pareamento por código (`requestPairingCode`) no mesmo celular.
- Vínculo do link a um número esperado (`expectedPhone`).
- Múltiplos links ativos simultâneos.
- QR customizado com a marca Atlas.
- Envio automático do link por WhatsApp/e-mail.
- Alteração do `GET /connection/qr` existente.
- Multi-tenant / múltiplas conexões simultâneas.
- Notificação em tempo real (WebSocket).

## 4. Requisitos

### Funcionais

- RF1: Admin autenticado com `ADMIN_MASTER` cria link informando horas.
- RF2: Validade padrão 24h; `expiresInHours` entre 1 e 168.
- RF3: A criação retorna `linkPath` e `expiresAt`; o token só é conhecido na criação.
- RF4: Criar um novo link revoga todos os `PENDING` anteriores.
- RF5: `GET /connect/{token}` não dispara pareamento; exibe botão.
- RF6: `POST /connect/{token}/start` dispara o pareamento e exibe espera/QR.
- RF7: Enquanto `PAIRING`, a página mostra QR atualizado com auto-refresh.
- RF8: Ao detectar `PAIRED`/`CONNECTED`, o link vira `USED` e a página mostra sucesso.
- RF9: Link `USED`, `EXPIRED` ou `REVOKED` retorna `410` e não permite parear.
- RF10: Admin lista links com status efetivo, criador, criação e expiração.
- RF11: Admin revoga link pendente.
- RF12: Admin copia a URL completa do link recém-criado.
- RF13: Criar link com conexão `PAIRED`/`CONNECTED` é permitido; o link recebe `allowReplace: true` e, ao ser usado, substitui a conexão atual.

### Não funcionais

- RNF1: Token de 256 bits, persistido apenas como SHA-256.
- RNF2: Nenhum token em logs de aplicação **nem nos access logs do API Gateway**.
- RNF3: Respostas públicas com `Cache-Control: no-store`, `Referrer-Policy: no-referrer`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY` e CSP com `connect-src 'self'`.
- RNF4: Rate limit por IP no `GET` (60/min) e no `POST /start` (10/min).
- RNF5: Listagem limitada a 50 links por chamada.
- RNF6: Nenhuma alteração de comportamento no QR público existente.
- RNF7: Toda validação de entrada com Zod na borda.
- RNF8: `npm run lint`, `npm run build`, `npm test`, `npm run format:check`, `npm run package:dev` e `npm run package:prod` devem passar.
- RNF9: Admin com `npm run lint`, `npm run build` e `npm test` passando.

## 5. Decisões

| Tema                     | Decisão                                                            |
| ------------------------ | ------------------------------------------------------------------ |
| Transporte do token      | token opaco `cl_<base64url(32 bytes)>`                             |
| Persistência             | hash SHA-256 como `linkId`, na tabela `state`                      |
| Chave do item            | `pk = CONNECT_LINK`, `sk = <linkId>`                               |
| Listagem                 | `Query` por `pk = CONNECT_LINK` (sem `Scan`)                       |
| Validade padrão          | 24h                                                                |
| Validade mínima / máxima | 1h / 168h                                                          |
| Invalidação              | uso único; `USED` ao detectar conexão                              |
| Novo link                | revoga `PENDING` anteriores                                        |
| Vínculo de número        | não (decisão do produto)                                           |
| Pareamento               | QR em outro dispositivo                                            |
| Disparo do pairing       | somente `POST .../start`, nunca no `GET`                           |
| Conexão já ativa         | link com `allowReplace: true`; ao usar, substitui a conexão        |
| Access logs              | remover `$context.path` do formato; manter `$context.resourcePath` |
| Rate limit               | 60/min no GET; 10/min no POST start                                |
| UI                       | tela **Conexão** existente                                         |

## 6. Comportamento alvo

### 6.1 Estados do link

```text
PENDING ──(PAIRED/CONNECTED)──► USED
   │
   ├──(now > expiresAt)──► EXPIRED
   └──(admin revoga)─────► REVOKED
```

### 6.2 Precedência de `resolve`

Ordem explícita e testável:

1. Token malformado ou item inexistente → `INVALID`.
2. Status armazenado `REVOKED` → `REVOKED` (sempre vence).
3. Status armazenado `EXPIRED` → `EXPIRED` (sempre vence).
4. Status armazenado `USED`:
   - conexão `PAIRED`/`CONNECTED` → `CONNECTED` (página de sucesso);
   - caso contrário → `USED` (`410`).
5. Status armazenado `PENDING`:
   - `now >= expiresAt` → persiste `EXPIRED`, retorna `EXPIRED`;
   - conexão `PAIRED`/`CONNECTED` e `allowReplace = false` → persiste `USED`, retorna `CONNECTED`;
   - conexão `PAIRED`/`CONNECTED` e `allowReplace = true` → retorna `VALID` (o `start` substitui a conexão);
   - caso contrário → `VALID`.

Regra: `REVOKED` e `EXPIRED` nunca são “resgatados” por uma conexão ativa.

### 6.3 Cenários

| Cenário                                     | Resultado                                               |
| ------------------------------------------- | ------------------------------------------------------- |
| Criar link com conexão `PAIRED`/`CONNECTED` | `201` com `allowReplace: true`; uso substitui a conexão |
| Link válido, conexão `UNPAIRED`             | página com botão “Conectar WhatsApp”                    |
| Link válido, `POST .../start`               | pareamento iniciado; página de espera/QR                |
| Link válido, conexão `PAIRING` com QR       | página com QR e auto-refresh                            |
| Link válido, conexão `PAIRING` sem QR       | página “Gerando QR…” com auto-refresh                   |
| `POST .../start` com conexão já `PAIRING`   | não re-dispara; apenas página de espera                 |
| Conexão vira `PAIRED`                       | link marcado `USED`; página de sucesso                  |
| Link expirado                               | `410`                                                   |
| Link revogado                               | `410`                                                   |
| Link usado                                  | `410` (se conexão ainda ativa, sucesso)                 |
| Token inválido/desconhecido                 | `410` sem revelar detalhes                              |
| Rate limit excedido                         | `429`                                                   |
| Novo link criado                            | `PENDING` anteriores viram `REVOKED`                    |
| Admin revoga                                | `REVOKED`; acessos seguintes `410`                      |
| Falha ao invocar pairing worker             | status volta a `UNPAIRED`; `503` com página de erro     |

### 6.4 Contratos

`POST /admin/connection/links`

Request:

```json
{ "expiresInHours": 24 }
```

Response `201`:

```json
{
  "linkId": "<sha256-hex>",
  "linkPath": "/connect/cl_<token>",
  "expiresAt": "2026-12-04T19:00:00.000Z",
  "allowReplace": true
}
```

````

`GET /admin/connection/links`

Response `200`:

```json
{
  "items": [
    {
      "linkId": "<sha256-hex>",
      "status": "PENDING",
      "createdBy": "<userId>",
      "createdByEmail": "<email>",
      "createdAt": "2026-12-03T19:00:00.000Z",
      "expiresAt": "2026-12-04T19:00:00.000Z"
    }
  ]
}
````

`DELETE /admin/connection/links/{linkId}`

- Valida `linkId` com `^[a-f0-9]{64}$`; inválido → `400`.
- Response `200`: `{ "ok": true }`.
- Inexistente → `404`.

`GET /connect/{token}`

- `200` HTML (botão, espera ou QR)
- `410` HTML (inválido, expirado, revogado, usado)
- `429` JSON (rate limit)

`POST /connect/{token}/start`

- `200` HTML (espera/QR ou conectado)
- `410` HTML
- `429` JSON
- `503` HTML (falha ao iniciar pareamento)

## 7. Arquitetura e design

### 7.1 Camadas

- `src/shared/connection/link-*`: regras de link, tokens, validação, tipos e página HTML.
- `src/functions/connect-link.ts`: borda HTTP pública.
- `src/functions/admin-connection.ts`: borda admin existente.
- `src/shared/state/*`: persistência na tabela `state`.
- `admin/src/pages/ConnectionPage.tsx`: UI.

### 7.2 Decisões de implementação

- Não criar tabela nova. O volume é baixo e a tabela `state` já tem TTL.
- Modelar `pk = CONNECT_LINK`, `sk = <linkId>` e listar com `Query` por partição, evitando `Scan` na tabela que contém credenciais `AUTH/creds`.
- Hash do token é o `linkId`; o token em claro nunca é persistido.
- `resolve` recebe `ConnectionSnapshot`; a borda decide a página.
- `POST /start` chama `markPairing()` e `PairingTrigger.trigger()`, exceto quando o status já for `PAIRING`.
- O link não é marcado `USED` no `start`, apenas ao detectar conexão.
- `create` no handler admin verifica a conexão; se `PAIRED`/`CONNECTED`, grava `allowReplace: true` e o `start` substitui a conexão.
- Rate limit usa `incrementCounter`.
- Access log global passa a omitir `$context.path`.

### 7.3 Alternativas rejeitadas

- Token assinado stateless HMAC: não permite listar/revogar e dificulta uso único explícito.
- Nova tabela DynamoDB: infraestrutura desnecessária para o volume atual.
- Disparar pairing no GET: suscetível a preview bots.
- Vincular número esperado: decisão de produto.
- `Scan` na tabela `state`: lê credenciais e é evitável com `Query`.

## 8. Modelo de dados

Item na tabela `state`:

```text
pk: CONNECT_LINK
sk: <sha256(token) hex>
value: {
  linkId: <sha256(token) hex>,
  status: PENDING | USED | EXPIRED | REVOKED,
  createdBy: <userId>,
  createdByEmail: <email>,
  createdAt: <ISO>,
  expiresAt: <ISO>,
  expiresAtEpoch: <number>,
  usedAt?: <ISO>,
  revokedAt?: <ISO>
}
ttl: expiresAtEpoch + CONNECT_LINK_TTL_GRACE_SECONDS
```

Regras:

- O token em claro não é persistido.
- `linkId` é o hash; é seguro exibir no admin.
- `get(CONNECT_LINK, linkId)` é a leitura por token.
- `listByPk(CONNECT_LINK, 50)` lista os links.
- TTL é apenas limpeza; `expiresAt` é a fonte de verdade.
- Sem migração de dados existentes.
- Itens antigos não são afetados.

## 9. Segurança e privacidade

- Token de 32 bytes aleatórios; prefixo `cl_`.
- Hash SHA-256; lookup exato.
- Token nunca em logs, auditoria ou mensagens de erro.
- **Access logs:** remover `"path":"$context.path"` do formato em `serverless.yml`. Manter `"resourcePath":"$context.resourcePath"`, que expõe apenas `/connect/{token}` sem o valor do token. Validar com `grep`/inspeção que `$context.path` não aparece no formato.
- `linkPath` retornado apenas na criação; depois só o `linkId` (hash).
- Página pública sem `Referer`, com `no-store` e `X-Frame-Options: DENY`.
- CSP: `default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'`.
- Rate limit por IP: 60/min no GET e 10/min no start.
- Token validado por charset/tamanho antes do hash.
- Como o link não é preso a um número, qualquer pessoa com o link pode conectar um número. Mitigações: validade curta, uso único, revogação dos anteriores, geração apenas por `ADMIN_MASTER`, rate limit e auditoria. Risco residual aceito explicitamente.
- Aviso na UI: o link permite trocar o número conectado e deve ser enviado apenas para pessoa de confiança.
- Auditoria de criação/revogação sem token.
- Nenhuma PII adicional coletada.

## 10. Inventário de arquivos e símbolos

### Novos arquivos

| Arquivo                                                       | Responsabilidade                                                                                                                              |
| ------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/shared/connection/link-types.ts`                         | `ConnectLinkStatus`, `ConnectLinkRecord`, `ConnectLinkSummary`, `CreatedConnectLink`, `ResolvedConnectLink`                                   |
| `src/shared/connection/link-errors.ts`                        | `ConnectLinkNotFoundError`, `ConnectLinkRateLimitError`                                                                                       |
| `src/shared/connection/link-token.ts`                         | `generateConnectLinkToken`, `hashConnectLinkToken`, validação do formato                                                                      |
| `src/shared/connection/link-service.ts`                       | `ConnectLinkService` (create/list/revoke/resolve/consumeRateLimit)                                                                            |
| `src/shared/connection/link-validation.ts`                    | `connectLinkCreateSchema`, `connectLinkIdSchema`                                                                                              |
| `src/shared/connection/link-page.ts`                          | `renderStartPage`, `renderPairingPage`, `renderWaitingPage`, `renderConnectedPage`, `renderGonePage`, `renderErrorPage`, `connectLinkHeaders` |
| `src/functions/connect-link.ts`                               | Handler público `GET /connect/{token}` e `POST /connect/{token}/start`                                                                        |
| `src/shared/connection/link-service.test.ts`                  | Testes do serviço                                                                                                                             |
| `src/functions/connect-link.test.ts`                          | Testes do handler público                                                                                                                     |
| `docs/implementation-plan/32-CONNECTION-LINKS-PLAN.md`        | Este plano                                                                                                                                    |
| `docs/implementation-plan/33-CONNECTION-LINKS-PLAN-REVIEW.md` | Revisão que originou esta revisão 2                                                                                                           |
| `docs/implementation-plan/34-CONNECTION-LINKS-REREVIEW.md`    | Re-revisão desta revisão 2                                                                                                                    |
| `docs/runbooks/CONNECTION-LINKS.md`                           | Runbook operacional                                                                                                                           |

### Arquivos modificados

| Arquivo                                                        | Símbolo/seção                             | Modificação                                                               |
| -------------------------------------------------------------- | ----------------------------------------- | ------------------------------------------------------------------------- |
| `src/shared/core/constants.ts`                                 | constantes de connection/QR               | adicionar constantes do link                                              |
| `src/shared/state/state-repository.ts`                         | `StateRepository`                         | adicionar `listByPk(pk, maxItems?)`                                       |
| `src/shared/state/dynamo-state-repository.ts`                  | `DynamoStateRepository`                   | implementar `listByPk` com `QueryCommand`                                 |
| `src/shared/state/memory-state-repository.ts`                  | `MemoryStateRepository`                   | implementar `listByPk`                                                    |
| `src/shared/state/dynamo-state-repository.integration.test.ts` | testes                                    | cobrir `listByPk`                                                         |
| `src/shared/audit/types.ts`                                    | `AuditAction`                             | adicionar `CONNECTION_LINK_CREATE` e `CONNECTION_LINK_REVOKE`             |
| `src/functions/admin-connection.ts`                            | `createAdminConnectionHandler`            | adicionar `links`, `connections` e rotas de links                         |
| `src/functions/admin-connection.test.ts`                       | testes                                    | cobrir criação/listagem/revogação/allowReplace                            |
| `serverless.yml`                                               | `provider.logs`, `functions`, `resources` | omitir `$context.path`, nova função `connectLink`, role, rotas admin, IAM |
| `admin/src/lib/api/types.ts`                                   | tipos                                     | `ConnectLinkSummary`, `ConnectLinkCreateResponse`                         |
| `admin/src/pages/ConnectionPage.tsx`                           | componente                                | seção “Links de conexão”; desabilitar geração quando conectado            |
| `docs/implementation-plan/README.md`                           | índice                                    | incluir planos 32, 33 e 34                                                |
| `docs/implementation-plan/03-API-AND-DATA.md`                  | API                                       | documentar rotas                                                          |
| `docs/implementation-plan/06-SECURITY-AND-RISKS.md`            | segurança                                 | documentar link, access log e risco residual                              |
| `CHANGELOG.md`                                                 | histórico                                 | registrar feature                                                         |

### Arquivos que não devem mudar

- `src/functions/connection-qr.ts` e `src/shared/qr/access.ts`.
- `src/functions/pairing-worker.ts` e `src/providers/baileys/*`.
- `src/shared/connection/connection-service.ts`.
- `local/create-infra.ts`.

## 11. Constantes novas

Adicionar em `src/shared/core/constants.ts`:

```text
STATE_PK_CONNECT_LINK = 'CONNECT_LINK'
CONNECT_LINK_TOKEN_PREFIX = 'cl_'
CONNECT_LINK_TOKEN_RANDOM_BYTES = 32
CONNECT_LINK_STATUS_PENDING = 'PENDING'
CONNECT_LINK_STATUS_USED = 'USED'
CONNECT_LINK_STATUS_EXPIRED = 'EXPIRED'
CONNECT_LINK_STATUS_REVOKED = 'REVOKED'
CONNECT_LINK_STATUSES = [PENDING, USED, EXPIRED, REVOKED]
CONNECT_LINK_DEFAULT_EXPIRATION_HOURS = 24
CONNECT_LINK_MIN_EXPIRATION_HOURS = 1
CONNECT_LINK_MAX_EXPIRATION_HOURS = 168
CONNECT_LINK_TTL_GRACE_SECONDS = 604800
CONNECT_LINK_RATE_LIMIT_PER_MINUTE = 60
CONNECT_LINK_START_RATE_LIMIT_PER_MINUTE = 10
CONNECT_LINK_RATE_LIMIT_WINDOW_SECONDS = 60
CONNECT_LINK_RATE_LIMIT_PK_PREFIX = 'CONNECT_LINK_RATE#'
CONNECT_LINK_MAX_LIST = 50
CONNECT_LINK_ID_PATTERN = /^[a-f0-9]{64}$/
MILLISECONDS_PER_HOUR = 3600000
AUDIT_ACTION_CONNECTION_LINK_CREATE = 'CONNECTION_LINK_CREATE'
AUDIT_ACTION_CONNECTION_LINK_REVOKE = 'CONNECTION_LINK_REVOKE'
```

## 12. Tarefas ordenadas

### T1 — Constantes e auditoria

- Adicionar as constantes da seção 11.
- Adicionar os dois valores em `AuditAction`.
- Critério: `npm run build` passa; nenhum símbolo duplicado.

### T2 — `listByPk` no repositório de state

- Adicionar `listByPk(pk: string, maxItems?: number): Promise<readonly StateRecord[]>`.
- Dynamo: `QueryCommand` com `KeyConditionExpression: '#pk = :pk'`, paginação até `maxItems` (default 50) ou fim.
- Memory: filtrar `record.pk === pk`.
- Adicionar teste de integração.
- Critério: testes passam; retorna no máximo `maxItems`.

### T3 — Serviço de links

- Criar os arquivos da seção 10.
- Implementar:
  - `create({ expiresInHours, actor })`: revoga `PENDING`, gera token, grava item, retorna `{ linkId, token, linkPath, expiresAt }`.
  - `list({ now, connection })`: lista por `listByPk`, ordena por `createdAt` desc, calcula status efetivo.
  - `revoke(linkId, actor)`: idempotente; `ConnectLinkNotFoundError` se não existir.
  - `resolve(token, connection, now?)`: aplica a precedência da seção 6.2.
  - `consumeRateLimit(key, limit, now?)`: `incrementCounter`; erro quando passar do limite.
- Critério: testes do serviço cobrem todos os estados, precedência e limites.

### T4 — Páginas HTML públicas

- `renderStartPage(token)`: botão que faz `fetch(location.pathname.replace(/\/$/, '') + '/start', { method: 'POST' })` e recarrega.
- `renderPairingPage(svg)`: SVG + `<meta http-equiv="refresh" content="3">`.
- `renderWaitingPage()`: “Gerando QR…” + refresh.
- `renderConnectedPage()`: sucesso sem refresh.
- `renderGonePage(reason)`: mensagem genérica.
- `renderErrorPage(reason)`: erro recuperável.
- `connectLinkHeaders()`: `Content-Type: text/html; charset=utf-8`, `Cache-Control: no-store`, `Referrer-Policy: no-referrer`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, CSP com `connect-src 'self'`, `form-action 'self'`, `frame-ancestors 'none'`, `base-uri 'none'`.
- Escapar HTML do token e mensagens.
- Critério: nenhuma interpolação sem escape; CSP e headers presentes.

### T5 — Handler público

- Criar `createConnectLinkHandler(deps)` com `links`, `connections`, `pairing`.
- `htmlResult(event, statusCode, html)` usando `getCorsHeaders(event)` e os headers de `connectLinkHeaders()`.
- Rotas `GET /connect/{token}` e `POST /connect/{token}/start`.
- Rate limit por IP antes de qualquer trabalho:
  - GET: `CONNECT_LINK_RATE_LIMIT_PER_MINUTE`;
  - POST: `CONNECT_LINK_START_RATE_LIMIT_PER_MINUTE`.
- `GET` conforme seção 6.2/6.3.
- Se a persistência de `USED`/`EXPIRED` falhar, logar `warn` sem token e ainda renderizar a página terminal; a próxima leitura tenta novamente.
- `POST /start`:
  - `CONNECTED` → sucesso.
  - `VALID` + status `PAIRING` → não re-dispara; página de espera.
  - `VALID` → `markPairing()` + `pairing.trigger()`; em falha, `clearPairing()`, log sem token e `503`.
  - demais → `410`.
- Não logar token.
- Critério: testes do handler cobrem todas as transições.

### T6 — Rotas admin

- Adicionar `links` às dependências de `createAdminConnectionHandler`.
- `POST /admin/connection/links`:
  - valida com Zod;
  - `connections.getStatus()`; se `PAIRED`/`CONNECTED`, cria com `allowReplace: true`;
  - cria, audita, retorna `201`.
- `GET /admin/connection/links`: `connections.getStatus()` + `links.list({ now, connection })`.
- `DELETE /admin/connection/links/{linkId}`: valida `CONNECT_LINK_ID_PATTERN`; revoga; audita.
- Mapear `ConnectLinkNotFoundError` → `404`; `ValidationError` → `400`.
- Critério: testes admin passam; auditoria registrada.

### T7 — Infraestrutura

- `serverless.yml`:
  - remover `"path":"$context.path"` do `provider.logs.restApi.format`;
  - nova função `connectLink` com role `ConnectLinkLambdaRole`;
  - eventos `GET connect/{token}` e `POST connect/{token}/start`, `cors: true`;
  - role com `dynamodb:GetItem/PutItem/UpdateItem/DeleteItem/Query` na `StateTable` e `lambda:InvokeFunction` na `PairingWorkerLambdaFunction`;
  - eventos de links no `adminConnection`;
  - adicionar `dynamodb:Query` à `AdminConnectionLambdaRole` (já tem Get/Put/Delete/Query; confirmar).
- Critério: `npm run package:dev` e `npm run package:prod` passam; `$context.path` ausente do formato.

### T8 — Admin UI

- Adicionar tipos em `admin/src/lib/api/types.ts`.
- Em `ConnectionPage.tsx`:
  - card “Links de conexão”;
  - campo horas (default 24, min 1, max 168);
  - botão “Gerar link” desabilitado quando status `PAIRED`/`CONNECTED`, com aviso para apagar a conexão;
  - URL completa (`API_BASE_URL + linkPath`) com “Copiar”;
  - lista com status, criador, criação, expiração e “Revogar”;
  - confirmação de revogação;
  - aviso de segurança.
- Critério: `npm run lint/build/test` do admin passam.

### T9 — Documentação e changelog

- Adicionar planos 32, 33 e 34 ao índice.
- Atualizar `docs/implementation-plan/03-API-AND-DATA.md`.
- Atualizar `docs/implementation-plan/06-SECURITY-AND-RISKS.md` (access log, link sem vínculo).
- Criar `docs/runbooks/CONNECTION-LINKS.md`.
- Registrar em `CHANGELOG.md`.
- Critério: documentação consistente com os contratos.

### T10 — Validação final

- Backend: `format`, `lint`, `build`, `test`, `test:integration`, `package:dev`, `package:prod`.
- Admin: `format`, `lint`, `build`, `test`.
- Verificar `grep '\$context.path' serverless.yml` não retorna nada no formato.
- E2E local: gerar link, abrir página, iniciar pairing, expirar/revogar, substituição com conexão ativa.
- Critério: todos passam; nenhum token em logs.

## 13. Testes e verificação

### Unitários — `src/shared/connection/link-service.test.ts`

- Token tem prefixo `cl_` e `linkId = sha256(token)`.
- `create` grava `PENDING` com `expiresAt`/`ttl` corretos.
- `create` revoga `PENDING` anteriores.
- `resolve` VALID para pendente + `UNPAIRED`.
- `resolve` EXPIRED para pendente vencido e persiste `EXPIRED`.
- `resolve` USED para `USED` sem conexão; CONNECTED para `USED` com conexão.
- `resolve` REVOKED/EXPIRED vencem mesmo com conexão ativa.
- `resolve` PENDING + conexão ativa → persiste `USED` e retorna CONNECTED.
- `resolve` INVALID para token malformado/desconhecido.
- `list({ now, connection })` ordena e calcula status efetivo.
- `revoke` idempotente; `ConnectLinkNotFoundError`.
- `consumeRateLimit` respeita limites distintos (GET/start).

### Handler público — `src/functions/connect-link.test.ts`

- `GET` inválido → 410.
- `GET` válido + `UNPAIRED` → 200 com botão; pairing não chamado.
- `POST /start` válido → `markPairing` + `trigger` uma vez; 200.
- `POST /start` + `PAIRING` → não re-dispara; 200.
- `POST /start` + falha do trigger → `clearPairing` + 503.
- `GET` `PAIRING` com QR → 200 + SVG.
- `GET` `PAIRING` sem QR → 200 + “Gerando”.
- `GET` `PAIRED` → 200 + sucesso e link `USED`.
- `GET` `EXPIRED`/`REVOKED`/`USED` → 410.
- Rate limit GET/start → 429.
- Headers: CSP com `connect-src 'self'`, `X-Frame-Options: DENY`, `no-store`.

### Handler admin — `src/functions/admin-connection.test.ts`

- `POST` cria link, retorna `linkPath`, audita.
- `POST` com horas inválidas → 400.
- `POST` com conexão `PAIRED` → 201 com `allowReplace: true`.
- `GET` lista com status efetivo.
- `DELETE` revoga e audita.
- `DELETE` inexistente → 404.
- `DELETE` linkId inválido → 400.
- Sem `ADMIN_MASTER` → 403.

### Integração

- `dynamo-state-repository.integration.test.ts`: `listByPk` grava/lista/limita.
- E2E local conforme T10.

### Comandos

```bash
npm run format
npm run lint
npm run build
npm test
npm run test:integration
npm run package:dev
npm run package:prod
```

```bash
cd admin
npm run format
npm run lint
npm run build
npm test
```

## 14. Rollout e operação

- Mudança aditiva; nenhuma migração.
- Ordem: backend (incluindo access log) → admin.
- Rollback: remover rotas/função do `serverless.yml`; itens `CONNECT_LINK` podem ser removidos por `deleteByPk`/TTL.
- Monitorar: 5xx no `connectLink`, taxa de 410, 429, falhas de invocação do pairing.
- Não logar token; validar access logs.

## 15. Riscos

| Risco                                                         | Severidade | Mitigação                                                                    |
| ------------------------------------------------------------- | ---------- | ---------------------------------------------------------------------------- |
| Link sem vínculo de número permite conectar qualquer WhatsApp | Alta       | validade curta, uso único, revogar anteriores, admin-only, rate limit, aviso |
| Token em access log                                           | Alta       | remover `$context.path`; validar com grep                                    |
| Preview bots disparando pairing                               | Média      | pairing só no POST                                                           |
| `Query` por `CONNECT_LINK` com muitos itens                   | Baixa      | cap de 50; TTL                                                               |
| Corrida entre dois admins criando links                       | Baixa      | single-admin; documentado; lock futuro                                       |
| Token vazar via referrer/histórico                            | Média      | `no-referrer`, `no-store`, sem links externos                                |
| CSP bloquear fetch                                            | Média      | `connect-src 'self'` + teste de header                                       |
| Link usado continuar PENDING                                  | Baixa      | `resolve` detecta PAIRED; list calcula status                                |
| Pareamento novo desconecta número atual                       | Média      | `allowReplace` explícito + aviso na UI                                       |
| QR exige outro dispositivo                                    | Média      | documentar na página e no admin                                              |

## 16. Matriz de rastreabilidade

| Requisito        | Tarefa     | Teste                             |
| ---------------- | ---------- | --------------------------------- |
| RF1, RF2, RF3    | T3, T6, T8 | link-service, admin-connection    |
| RF4              | T3         | link-service                      |
| RF5, RF6         | T4, T5     | connect-link                      |
| RF7              | T4, T5     | connect-link                      |
| RF8, RF9         | T3, T5     | link-service + handler            |
| RF10, RF11, RF12 | T6, T8     | admin-connection + admin build    |
| RF13             | T6, T8     | admin-connection allowReplace     |
| RNF1             | T3         | link-token                        |
| RNF2             | T7, T10    | grep access log                   |
| RNF3             | T4, T5     | headers/CSP                       |
| RNF4             | T5         | rate limit tests                  |
| RNF5             | T2, T3     | listByPk + list                   |
| RNF6             | T7         | package + regressão connection-qr |
| RNF8, RNF9       | T10        | comandos                          |

## 17. Perguntas resolvidas

- Validade padrão 24h, máxima 168h.
- Uso único ao conectar.
- QR em outro dispositivo.
- Sem vínculo a número.
- Novo link revoga os pendentes.
- Conexão ativa: link com `allowReplace: true`; o uso substitui a conexão.

## 18. Perguntas em aberto

Nenhuma bloqueante. Evoluções futuras:

- `expectedPhone`.
- Pareamento por código no mesmo celular.
- GSI/tabela dedicada para volume alto.
- Envio automático do link.

## 19. Avaliação de prontidão

Status: **READY FOR REREVIEW**.

Correções aplicadas nesta revisão 2:

- H1: access log sem `$context.path`.
- H2: CSP com `connect-src 'self'`, `form-action 'self'`, `frame-ancestors 'none'`.
- H3: link com `allowReplace: true` quando conexão ativa; botão sempre visível.
- M1: `list({ now, connection })`.
- M2: precedência explícita de `resolve`.
- M3: `Query` por `pk = CONNECT_LINK` em vez de `Scan`.
- M4: `htmlResult` + `Content-Type`.
- M5: falha do trigger reverte para `UNPAIRED` e retorna `503`.
- M6: limites separados (60 GET / 10 start) e sem re-disparo em `PAIRING`.
- L1–L4: validação de `linkId`, docs de segurança, tratamento de escrita e headers.
