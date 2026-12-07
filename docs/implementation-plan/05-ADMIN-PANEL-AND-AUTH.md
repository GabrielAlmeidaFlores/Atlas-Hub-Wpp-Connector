# 05 — Painel admin, Cognito e API keys

## 1. Objetivo do painel

Permitir que administradores:

- vejam o status da conexão;
- gerem um novo QR Code;
- apaguem a conexão atual;
- vejam mensagens na fila;
- vejam mensagens na DLQ;
- listem jobs, resolvam `UNKNOWN`, reprocessem jobs com falha e revelem texto com auditoria;
- criem, listem e revoguem API keys.

## 2. Stack

- React 18
- Vite
- TypeScript
- React Router
- AWS Amplify Auth (`aws-amplify`)
- Tailwind CSS
- Vitest + Testing Library
- MSW para mocks

Mesmo padrão visual e técnico do frontend do Atlas Hub.

## 3. Estrutura

```text
admin/
  src/
    app/
    components/
    features/
      auth/
      connection/
      queue/
      dlq/
      jobs/
      api-keys/
    lib/
      auth/
      api/
      cognito.ts
    router/
    styles/
  index.html
  package.json
  tsconfig.json
  vite.config.ts
  eslint.config.mjs
  .env.example
amplify.yml
```

## 4. Páginas

| Rota          | Função                                                             |
| ------------- | ------------------------------------------------------------------ |
| `/login`      | login Cognito/local                                                |
| `/`           | dashboard e status da conexão                                      |
| `/connection` | QR, pareamento e exclusão                                          |
| `/queue`      | fila atual                                                         |
| `/dlq`        | mensagens em DLQ                                                   |
| `/jobs`       | jobs, status, resolução de `UNKNOWN`, requeue e revelação auditada |
| `/api-keys`   | lista, criação e revogação                                         |

## 5. Cognito

### Produção

- User Pool próprio: `atlas-hub-wpp-connector-admin-${stage}`.
- App Client próprio do admin.
- Grupo `ADMIN_MASTER`, espelhando o Atlas Hub.
- Authorizer Cognito no API Gateway.
- Lambda admin valida `cognito:groups` contém `ADMIN_MASTER`.
- Token usado: **ID token** do Cognito, igual ao frontend do Atlas Hub.
- Sem auto-registro público; usuários criados por administrador.
- MFA fora do escopo da primeira fase; revisar antes de ampliar o acesso admin.

### Desenvolvimento local

- `VITE_AUTH_MODE=local`.
- Provider local envia `LOCAL_ADMIN_TOKEN`.
- Backend com `AUTH_MODE=local` aceita o token e injeta contexto `ADMIN_MASTER`.
- Cognito real é usado apenas em AWS.
- `LOCAL_ADMIN_TOKEN` só existe em `.env.local`, nunca em stage AWS.

### Variáveis

```text
VITE_AUTH_MODE=cognito
VITE_COGNITO_USER_POOL_ID=...
VITE_COGNITO_CLIENT_ID=...
VITE_COGNITO_REGION=sa-east-1
VITE_API_BASE_URL=https://.../prod
```

## 6. Amplify Hosting

`amplify.yml` na raiz:

```yaml
version: 1
frontend:
  phases:
    preBuild:
      commands:
        - cd admin
        - npm ci
    build:
      commands:
        - npm run build
  artifacts:
    baseDirectory: admin/dist
    files:
      - '**/*'
  cache:
    paths:
      - admin/node_modules/**/*
```

### SPA rewrite

Configurar no Amplify Hosting:

```text
Source: </^[^.]+$|\.(?!(css|gif|ico|jpg|js|png|txt|svg|woff|woff2|ttf|map|json)$)([^.]+$)/>
Target: /index.html
Type: 200 (Rewrite)
```

Sem isso, rotas como `/queue` retornam 404 em produção.

### Variáveis no Amplify

- `VITE_AUTH_MODE`
- `VITE_COGNITO_USER_POOL_ID`
- `VITE_COGNITO_CLIENT_ID`
- `VITE_COGNITO_REGION`
- `VITE_API_BASE_URL`

Separar apps/branches para `dev` e `prod`.

## 7. API keys

### Modelo escolhido

API keys customizadas no DynamoDB, validadas por Lambda authorizer no API Gateway, espelhando `Atlas-Hub-V2/backend/src/shared/api-token`.

Motivos:

- funcionam no ambiente local;
- permitem criação/revogação pelo painel;
- permitem permissão `read`/`write`;
- permitem auditoria de último uso;
- não dependem da API de gerenciamento do API Gateway.

### Formato

```text
wpp_<32 bytes base64url>
```

### Armazenamento

| Atributo     | Uso                     |
| ------------ | ----------------------- |
| `tokenHash`  | PK, SHA-256             |
| `tokenId`    | ULID                    |
| `name`       | nome                    |
| `ownerId`    | usuário Cognito         |
| `ownerEmail` | e-mail                  |
| `permission` | `read` ou `write`       |
| `prefix`     | primeiros 12 caracteres |
| `createdAt`  | criação                 |
| `expiresAt`  | expiração opcional      |
| `lastUsedAt` | último uso              |
| `revokedAt`  | revogação               |

A chave em texto puro é retornada uma única vez na criação.

### Validação

1. Authorizer lê `Authorization: Bearer <key>`.
2. Se começar com `wpp_`, calcula SHA-256.
3. Busca por `tokenHash`.
4. Verifica revogação e expiração.
5. Verifica permissão necessária.
6. Atualiza `lastUsedAt` com throttle de 60s.
7. Retorna política IAM para o API Gateway.
8. Injeta no contexto `authType`, `tokenId`, `ownerId`, `email` e `permission`.

### Permissões

- `read`: `GET /messages/{id}`.
- `write`: `POST /messages` e `GET /messages/{id}`.
- Rotas admin nunca aceitam API key; exigem Cognito.

### Criação e revogação

- `POST /admin/api-keys`: cria, retorna a chave uma vez.
- `GET /admin/api-keys`: lista chaves do owner autenticado.
- `DELETE /admin/api-keys/{keyId}`: revoga (soft delete); `keyId` é o `tokenId` interno.
- Nome: 1–80 caracteres.
- Expiração: 1–3650 dias ou `null`.
- Limite inicial: 20 chaves ativas por owner.

## 8. Auditoria

Toda ação administrativa deve gerar registro em `audit`:

- `action`: `CONNECTION_DELETE`, `CONNECTION_PAIR`, `API_KEY_CREATE`, `API_KEY_REVOKE`, `JOB_RESOLVE`.
- `actorId`, `actorEmail`.
- `targetId`.
- `createdAt`.
- `metadata` sem segredos.

Guardar em CloudWatch e/ou tabela DynamoDB `audit` com TTL de 180 dias. Nunca registrar chave em texto puro nem QR.

## 9. Segurança do painel

- Cognito obrigatório em produção.
- Grupo `ADMIN_MASTER` obrigatório.
- Sessão curta e logout explícito.
- Nenhum segredo no frontend.
- API keys nunca exibidas depois da criação.
- QR acessível por endpoint autenticado; token público é opcional.
- `Cache-Control: no-store` em páginas sensíveis.
- Logs sem tokens.
- Cabeçalhos de segurança no Amplify: CSP, X-Frame-Options, nosniff, Referrer-Policy.

## 10. Critérios de aceite

- Login Cognito funciona em dev/prod.
- Login local funciona com `VITE_AUTH_MODE=local`.
- Dashboard mostra status da conexão.
- QR é renderizado e atualizado.
- É possível apagar a conexão.
- Fila e DLQ exibem contagens, mensagens e texto para admin.
- Jobs `UNKNOWN` podem ser resolvidos.
- API key é criada, exibida uma vez e revogada.
- Toda ação admin gera auditoria.
- Nenhuma chave aparece em logs.
