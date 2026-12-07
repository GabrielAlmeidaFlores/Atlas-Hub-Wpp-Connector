# Atlas Hub WPP Connector

API de integração entre os webhooks dos boards do **Atlas Hub** e o conector de **WhatsApp**.

**Status:** Fases 1–8 implementadas. Stack `dev` e admin no Amplify ativos; validação de login, homologação real e envio controlado pendentes.

## Ambiente dev

- API: `https://kdabqy5c7a.execute-api.sa-east-1.amazonaws.com/dev`
- Admin: `https://dev.d20o4ue1800qgn.amplifyapp.com`
- Região: `sa-east-1`

## Objetivo

Receber eventos de cards enviados pelas integrações webhook do Atlas Hub, validar a assinatura HMAC, normalizar o evento e encaminhá-lo para o fluxo de WhatsApp do Atlas.

O projeto foi separado do Atlas Hub para manter o conector independente, com ciclo de deploy, IAM, filas e escalabilidade próprios.

## Escopo desta primeira fase

- Estrutura Serverless/TypeScript.
- Health check público.
- Base de resposta HTTP, logger estruturado e validação com Zod.
- Configuração rígida de TypeScript, ESLint e Prettier.
- Documentação operacional e regras para agentes.
- Pipeline de qualidade.

Fora desta fase:

- integração com provider de WhatsApp;
- templates de mensagem;
- filas e retries de envio;
- persistência de conversas;
- painel de atendimento;
- API de automações.

## Arquitetura planejada

```text
Atlas Hub
  Board Integration Webhook
          |
          | POST /webhooks/atlas
          | HMAC SHA-256
          v
Atlas Hub WPP Connector
  API Gateway -> Lambda
          |
          +--> validação de assinatura
          +--> normalização do evento
          +--> idempotência por deliveryId
          +--> fila de processamento
          +--> provider de WhatsApp
```

A infraestrutura será provisionada com Serverless Framework, seguindo os padrões do Atlas Hub:

- AWS Lambda;
- API Gateway;
- região `sa-east-1`;
- stages `dev` e `prod`;
- esbuild;
- tags padronizadas;
- IAM de menor privilégio por função.

## Contrato com o Atlas Hub

O Atlas envia um `POST HTTPS` com o corpo JSON bruto e os headers:

```text
Content-Type: application/json
X-Atlas-Event: CARD_CREATED | CARD_UPDATED | CARD_MOVED_TO_COLUMN | CARD_ARCHIVED | CARD_REMOVED
X-Atlas-Delivery: <deliveryId>
X-Atlas-Timestamp: <ISO-8601>
X-Atlas-Signature: sha256=<hmac>
```

A assinatura é calculada sobre o **corpo bruto**, usando o segredo gerado na criação da integração no Atlas:

```text
hmac = HMAC_SHA256(rawBody, integrationSecret)
```

O conector deverá:

- ler o corpo bruto antes de qualquer parse;
- validar a assinatura em tempo constante;
- usar `deliveryId` para idempotência;
- nunca logar o corpo completo, segredo, URL assinada ou dados pessoais.

### Exemplo de payload

```json
{
  "schemaVersion": 1,
  "event": "CARD_UPDATED",
  "deliveryId": "2026-12-02T12:00:00.000Z-sha256",
  "integrationId": "uuid",
  "occurredAt": "2026-12-02T12:00:00.000Z",
  "board": {
    "id": "uuid",
    "name": "Leads"
  },
  "card": {
    "id": "uuid",
    "title": "Lead de exemplo",
    "columnId": "uuid",
    "columnName": "Novo"
  }
}
```

## Endpoints

| Método | Rota              | Status       | Descrição                        |
| ------ | ----------------- | ------------ | -------------------------------- |
| GET    | `/health`         | Implementado | Health check público             |
| POST   | `/webhooks/atlas` | Planejado    | Recebe eventos de cards do Atlas |
| POST   | `/messages`       | Planejado    | Envio manual de mensagem         |
| GET    | `/messages/{id}`  | Planejado    | Consulta de status               |

## Documentação de planejamento

O plano completo do conector, worker, painel admin e ambiente local está em [`docs/implementation-plan`](./docs/implementation-plan/README.md).

Principais documentos:

- [`00-CONTEXT-AND-DECISIONS.md`](./docs/implementation-plan/00-CONTEXT-AND-DECISIONS.md)
- [`01-ARCHITECTURE.md`](./docs/implementation-plan/01-ARCHITECTURE.md)
- [`02-LOCAL-DEVELOPMENT.md`](./docs/implementation-plan/02-LOCAL-DEVELOPMENT.md)
- [`03-API-AND-DATA.md`](./docs/implementation-plan/03-API-AND-DATA.md)
- [`04-BAILEYS-WORKER-AND-QR.md`](./docs/implementation-plan/04-BAILEYS-WORKER-AND-QR.md)
- [`05-ADMIN-PANEL-AND-AUTH.md`](./docs/implementation-plan/05-ADMIN-PANEL-AND-AUTH.md)
- [`06-SECURITY-AND-RISKS.md`](./docs/implementation-plan/06-SECURITY-AND-RISKS.md)
- [`07-TESTING-AND-ROLLOUT.md`](./docs/implementation-plan/07-TESTING-AND-ROLLOUT.md)
- [`08-IMPLEMENTATION-BACKLOG.md`](./docs/implementation-plan/08-IMPLEMENTATION-BACKLOG.md)
- [`09-PLAN-REVIEW.md`](./docs/implementation-plan/09-PLAN-REVIEW.md)
- [`10-DETAILED-TASKS.md`](./docs/implementation-plan/10-DETAILED-TASKS.md)
- [`11-RE-REVIEW.md`](./docs/implementation-plan/11-RE-REVIEW.md)
- [`12-APPROVAL-CONDITIONS.md`](./docs/implementation-plan/12-APPROVAL-CONDITIONS.md)
- [`13-PHASE1-VALIDATION.md`](./docs/implementation-plan/13-PHASE1-VALIDATION.md)
- [`14-PHASE2-VALIDATION.md`](./docs/implementation-plan/14-PHASE2-VALIDATION.md)
- [`15-PHASE3-VALIDATION.md`](./docs/implementation-plan/15-PHASE3-VALIDATION.md)
- [`16-PHASE4-VALIDATION.md`](./docs/implementation-plan/16-PHASE4-VALIDATION.md)
- [`17-PHASE5-VALIDATION.md`](./docs/implementation-plan/17-PHASE5-VALIDATION.md)
- [`18-PHASE6-VALIDATION.md`](./docs/implementation-plan/18-PHASE6-VALIDATION.md)
- [`19-PHASE7-VALIDATION.md`](./docs/implementation-plan/19-PHASE7-VALIDATION.md)
- [`20-PHASE8-VALIDATION.md`](./docs/implementation-plan/20-PHASE8-VALIDATION.md)
- [`21-QR-SSM-AND-ADMIN-E2E-PLAN.md`](./docs/implementation-plan/21-QR-SSM-AND-ADMIN-E2E-PLAN.md)
- [`22-QR-SSM-AND-ADMIN-E2E-VALIDATION.md`](./docs/implementation-plan/22-QR-SSM-AND-ADMIN-E2E-VALIDATION.md)
- [`23-ATLAS-DESIGN-SYSTEM-ADMIN.md`](./docs/implementation-plan/23-ATLAS-DESIGN-SYSTEM-ADMIN.md)
- [`24-PAIRING-QR-TTL-DECISION.md`](./docs/implementation-plan/24-PAIRING-QR-TTL-DECISION.md)
- [`25-IAC-VALIDATION.md`](./docs/implementation-plan/25-IAC-VALIDATION.md)
- [`26-DEPLOY-DEV-VALIDATION.md`](./docs/implementation-plan/26-DEPLOY-DEV-VALIDATION.md)

O histórico de mudanças fica em [`CHANGELOG.md`](./CHANGELOG.md).

## Estrutura

```text
.
├── .github/workflows/quality.yml
├── amplify.yml
├── AGENTS.md
├── CHANGELOG.md
├── README.md
├── docs/
├── backend/
│   ├── src/
│   │   ├── functions/
│   │   ├── shared/
│   │   └── worker/
│   ├── local/
│   ├── plugins/
│   ├── esbuild-plugins/
│   ├── eslint-rules/
│   ├── .env.local.example
│   ├── eslint.config.mjs
│   ├── package.json
│   ├── serverless.yml
│   ├── tsconfig.json
│   ├── vitest.config.ts
│   └── vitest.integration.config.ts
└── frontend/
    ├── src/
    ├── public/
    ├── package.json
    ├── vite.config.ts
    ├── tailwind.config.ts
    ├── tsconfig.json
    └── vitest.config.ts
```
```

## Requisitos

- Node.js 22+
- npm
- AWS CLI configurado com profile `atlas-hub`
- Serverless Framework 3
- Conta AWS `228228361045`
- Região `sa-east-1`

## Instalação

Backend:

```bash
cd backend
npm ci
cp .env.local.example .env.local
```

Frontend:

```bash
cd frontend
npm ci
cp .env.example .env.local
```

## Variáveis de ambiente

| Variável                | Obrigatória       | Descrição                                            |
| ----------------------- | ----------------- | ---------------------------------------------------- |
| `STAGE`                 | Não               | Stage do Serverless; padrão `dev`                    |
| `LOG_LEVEL`             | Não               | `DEBUG`, `INFO`, `WARN` ou `ERROR`; padrão `INFO`    |
| `CORS_ORIGINS`          | Não               | Origens permitidas separadas por vírgula; padrão `*` |
| `OPS_ALERT_EMAIL`       | Não               | E-mail opcional para assinatura dos alarmes SNS      |
| `ATLAS_WEBHOOK_SECRET`  | Sim para webhooks | Segredo HMAC da integração do Atlas                  |
| `AUTH_MODE`             | Não               | `cognito` em AWS; `local` no ambiente local          |
| `DYNAMODB_ENDPOINT`     | Local             | Endpoint do DynamoDB Local                           |
| `SQS_ENDPOINT`          | Local             | Endpoint do ElasticMQ                                |
| `JOBS_TABLE_NAME`       | Não               | Nome da tabela de jobs                               |
| `STATE_TABLE_NAME`      | Não               | Nome da tabela de estado                             |
| `API_KEYS_TABLE_NAME`   | Não               | Nome da tabela de API keys                           |
| `AUDIT_TABLE_NAME`      | Não               | Nome da tabela de auditoria                          |
| `OUTBOUND_QUEUE_URL`    | Não               | URL da fila FIFO de saída                            |
| `DLQ_URL`               | Não               | URL da DLQ                                           |
| `LOCAL_API_KEY`         | Local             | API key criada pelo seed local                       |
| `LOCAL_ADMIN_TOKEN`     | Local             | Token do admin no modo local                         |
| `QR_ACCESS_TOKEN`       | Local             | Token local da rota pública de QR                    |
| `QR_SSM_PARAMETER_NAME` | Não               | Parâmetro SSM `SecureString` do token público de QR  |
| `SEND_POLICY_ENABLED`   | Não               | Ativa warm-up e quotas de envio; padrão `false`      |
| `SEND_POLICY_SHADOW`    | Não               | Calcula bloqueios sem bloquear; padrão `true`       |

Nunca commitar `.env.local` ou secrets reais.

## Desenvolvimento local

Subir a infraestrutura local:

```bash
cd backend
npm run local:infra
npm run local:tables
npm run local:seed
```

Subir a API:

```bash
cd backend
npm run dev
```

A API local sobe em `http://localhost:3200`.

## Painel admin (`frontend/`)

O admin usa a mesma identidade visual e os mesmos componentes do frontend do Atlas Hub:

- tokens navy/gold e radius 0;
- fonte Roboto e Montserrat;
- componentes de `PageHeader`, `StatCard`, `DataTable`, `Modal`, `Select`, `EmptyState`, `ConfirmDialog` e toasts;
- shell com sidebar, logo e header;
- login no padrão `AuthShell`.

Detalhes em [`23-ATLAS-DESIGN-SYSTEM-ADMIN.md`](./docs/implementation-plan/23-ATLAS-DESIGN-SYSTEM-ADMIN.md).

Health check:

```bash
curl http://localhost:3200/dev/health
```

Resetar tabelas e filas:

```bash
cd backend
npm run local:reset
```

Derrubar containers:

```bash
cd backend
npm run local:down
```

## Scripts

| Backend (`cd backend`)        | Descrição                               |
| ----------------------------- | --------------------------------------- |
| `npm run dev`                 | Serverless Offline                      |
| `npm run local:infra`         | Sobe DynamoDB Local e ElasticMQ         |
| `npm run local:down`          | Derruba os containers locais            |
| `npm run local:tables`        | Cria/valida tabelas e filas             |
| `npm run local:seed`          | Cria a API key local                    |
| `npm run local:reset`         | Remove e recria a infra local           |
| `npm run pairing:dev`         | Pareamento local via Baileys            |
| `npm run pairing:reset`       | Remove locks/QR do pareamento local     |
| `npm run build` / `typecheck` | TypeScript estrito                      |
| `npm run lint`                | ESLint com zero warnings                |
| `npm run format`              | Prettier                                |
| `npm run format:check`        | Verificação de formatação               |
| `npm test`                    | Testes Vitest                           |
| `npm run test:integration`    | Testes contra DynamoDB/ElasticMQ locais |
| `npm run test:coverage`       | Cobertura                               |
| `npm run package:dev`         | Gera pacote do stage dev                |
| `npm run deploy:dev`          | Deploy em dev                           |
| `npm run deploy:prod`         | Deploy em produção                      |

| Frontend (`cd frontend`)      | Descrição                               |
| ----------------------------- | --------------------------------------- |
| `npm run dev`                 | Painel admin em `localhost:5173`        |
| `npm run build`               | Build do painel admin                   |
| `npm run lint`                | ESLint com zero warnings                |
| `npm test`                    | Testes Vitest                           |

## Qualidade

O projeto usa:

- TypeScript estrito com `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noUnusedLocals`, `noUnusedParameters`, `noImplicitReturns` e `verbatimModuleSyntax`.
- ESLint 9 flat config com `typescript-eslint` strict e stylistic.
- Prettier.
- Vitest.
- CI de lint, typecheck, testes e package.

### Regras ESLint customizadas

O projeto mantém um plugin local em `eslint-rules/index.mjs` com cinco regras próprias, aplicadas como erro em todo o código de produção:

| Regra                                | Efeito                                                                                        |
| ------------------------------------ | --------------------------------------------------------------------------------------------- |
| `atlas/no-magic-numbers`             | Bloqueia números literais fora de constantes nomeadas; `0` e `1` são permitidos.              |
| `atlas/no-magic-strings`             | Bloqueia strings literais fora de constantes nomeadas, fontes de import e chaves estruturais. |
| `atlas/require-named-conditions`     | Exige que comparações, negações e validações fiquem em variáveis booleanas nomeadas.          |
| `atlas/no-inline-function-arguments` | Exige atribuir funções a variáveis antes de passá-las como argumento de outra função.         |
| `atlas/no-relative-imports`          | Bloqueia imports relativos (`./` e `../`) e exige o alias `@/...`.                            |

Convenções obrigatórias:

```ts
const MAX_RETRIES = 3;
const STATUS_ACTIVE = 'ACTIVE';

const isActive = status === STATUS_ACTIVE;
if (isActive) {
  const increment = (value: number): number => value + 1;
  const values = [1, 2, 3].map(increment);
}
```

Exceções: `backend/src/**/*.test.ts` e arquivos de configuração ficam liberados das regras de magic numbers, magic strings, condições nomeadas e funções inline. A regra de imports relativos vale para todo o código em `backend/src/` e `frontend/src/`. Detalhes em [`docs/ESLINT-RULES.md`](./docs/ESLINT-RULES.md).

### Alias de importação

Todo import dentro de `backend/src/` deve usar o alias `@/`, que aponta para `backend/src/`:

```ts
import { SERVICE_NAME } from '@/shared/core/constants';
import { ok } from '@/shared/http/response';
```

O alias é resolvido em três lugares:

- `tsconfig.json` via `compilerOptions.paths`;
- `vitest.config.ts` via `resolve.alias`;
- bundle do Serverless via `esbuild-plugins/source-alias.cjs`.

## Deploy

O deploy usa o profile AWS local `atlas-hub`:

```bash
cd backend && AWS_PROFILE=atlas-hub npm run deploy:dev
cd backend && AWS_PROFILE=atlas-hub npm run deploy:prod
```

Antes do deploy de produção:

1. revisar o PR;
2. confirmar variáveis no Secrets Manager;
3. executar o pipeline de qualidade;
4. validar o health check em dev;
5. definir janela e rollback.

## Segurança

- Segredo HMAC nunca deve ser exposto em logs ou respostas.
- Assinatura deve ser comparada em tempo constante.
- Corpo bruto deve ser preservado antes do parse.
- `deliveryId` deve ser usado para deduplicação.
- Dados pessoais não devem ser logados.
- IAM deve ser por função e com menor privilégio.
- Nenhum `.env`, token ou chave deve ser commitado.

## Roadmap

1. Implementar `POST /webhooks/atlas` com validação HMAC.
2. Adicionar idempotência por `deliveryId`.
3. Persistir eventos e status de processamento.
4. Adicionar fila SQS e retry.
5. Integrar o provider de WhatsApp.
6. Adicionar templates e regras de mensagem.
7. Adicionar observabilidade e alarmes.
8. Adicionar painel operacional.

## Documentação para agentes

As regras obrigatórias estão em [`AGENTS.md`](./AGENTS.md).
