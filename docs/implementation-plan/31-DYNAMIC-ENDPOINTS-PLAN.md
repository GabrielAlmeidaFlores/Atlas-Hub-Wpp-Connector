# 31 — Endpoints dinâmicos de entrada para WhatsApp

## 1. Objetivo

Permitir criar endpoints HTTP configuráveis no WPP Connector para receber payloads de sistemas externos, validar e mapear os dados e transformá-los em mensagens WhatsApp usando o pipeline atual de jobs, fila e worker.

Fluxo resumido:

```text
POST /hooks/{slug}
  → resolve endpoint no DynamoDB
  → valida token e rate limit
  → valida payload e condições
  → extrai telefone e renderiza texto
  → cria job
  → publica na fila existente
  → worker envia pelo provider WhatsApp
```

## 2. Contexto verificado

- Repositório: `project/Atlas-Hub-Wpp-Connector`.
- Branch base da revisão: `master`.
- O conector já expõe `POST /messages`.
- `src/functions/messages-create.ts` valida `{ to, text, idempotencyKey }`, cria job e publica na fila.
- `src/shared/messages/dynamo-job-repository.ts` já suporta idempotência.
- `src/worker/index.ts` consome a fila existente e envia pelo provider WhatsApp.
- As rotas admin usam Cognito + grupo `ADMIN_MASTER`.
- As tabelas atuais são jobs, state, API keys e audit.
- `local/create-infra.ts` cria as tabelas locais.
- O admin usa React/Vite em `admin/`.

### 2.1 Validação de PRD

Board: `Leads - Incorporadores` (`ed0ddd27-086e-4c09-8efa-4da53bad2c25`).

Template: `Lead qualificado`.

Campos relevantes:

| Campo               | Tipo     | fieldId                                |
| ------------------- | -------- | -------------------------------------- |
| Nome do responsável | text     | `ab426b5f-cb48-496b-8309-da847caf36d7` |
| WhatsApp            | phone    | `51bcf3d8-8ed3-43b6-bc72-e50a85677b3a` |
| Consentimento       | checkbox | `235cd9c3-0cd4-4c62-acd5-96342c779ccc` |

Estado observado nos 45 cards de PRD:

- 45/45 com WhatsApp preenchido;
- 45/45 com consentimento `true`;
- 44 telefones com `+55` e 13 dígitos;
- 1 telefone com `+55` e 12 dígitos;
- título do card igual ao Nome do responsável em 45/45;
- nenhuma integração de board configurada em PRD no momento da validação.

O telefone já chega em formato E.164 aceito pelo conector. O caso de 12 dígitos deve ser validado durante o envio; pode ser telefone fixo ou número sem o nono dígito.

## 3. Escopo do MVP

### Incluído

- CRUD de endpoints no admin.
- Slug imutável.
- Rota pública `POST /hooks/{slug}`.
- Token de API por endpoint.
- Payload JSON.
- Caminhos obrigatórios.
- Mapeamento de telefone e texto.
- Template com variáveis.
- Condições simples.
- Teste/dry-run no admin.
- Histórico de requisições correlacionado com jobs.
- Rate limit por endpoint.
- Criação de job usando a fila e o worker atuais.
- Auditoria das ações administrativas.

### Fora do MVP

- HMAC.
- Execução de JavaScript arbitrário.
- JSON Schema completo.
- Mídia.
- Múltiplos templates por endpoint.
- Sequências com atraso.
- Resposta HTTP customizada.
- Callback de status do conector para o remetente.
- Rate limit distribuído avançado.
- Criação dinâmica de recursos no API Gateway.

## 4. Decisões aprovadas

| Tema                     | Decisão                                                    |
| ------------------------ | ---------------------------------------------------------- |
| Autenticação             | Token de API `ep_...` no header `Authorization: Bearer`    |
| HMAC                     | Fora do MVP                                                |
| Slug                     | Imutável, `^[a-z0-9][a-z0-9-]{2,63}$`                      |
| Método                   | Somente `POST`                                             |
| Payload                  | JSON                                                       |
| País padrão              | Brasil (`55`)                                              |
| Template                 | Um por endpoint                                            |
| Condições                | `equals`, `notEquals`, `exists`, `notExists`               |
| Teste no admin           | Dry-run                                                    |
| Logs                     | Sem payload bruto, token, telefone ou texto                |
| WhatsApp não pareado     | `409`, sem enfileirar                                      |
| Condição falsa           | `200` com `IGNORED`                                        |
| Permissão admin          | Somente `ADMIN_MASTER`                                     |
| Limite de endpoints      | 50 por ambiente                                            |
| Listagem                 | `Scan` até 50 endpoints                                    |
| Body máximo              | 64 KB                                                      |
| Retenção de request logs | 30 dias                                                    |
| Rate limit               | 60 req/min por endpoint, máximo configurável 600           |
| Idempotência             | `body.deliveryId` > `X-Idempotency-Key` > sem deduplicação |

## 5. Requisitos funcionais

1. O admin deve criar, editar, ativar, desativar, listar e excluir endpoints.
2. A criação deve retornar o token uma única vez.
3. Deve ser possível rotacionar o token.
4. O endpoint público deve autenticar pelo token.
5. O endpoint deve limitar requisições por endpoint.
6. O endpoint deve validar JSON e tamanho do body.
7. O endpoint deve validar caminhos obrigatórios.
8. O endpoint deve avaliar condições antes de enfileirar.
9. O endpoint deve mapear telefone e renderizar texto.
10. O endpoint deve criar job e publicar na fila existente.
11. O endpoint deve registrar request log.
12. O admin deve listar requests com o status real do job.
13. O admin deve testar o endpoint em modo dry-run.
14. O mesmo lead pode receber mais de uma vez quando preencher o formulário novamente.
15. O mesmo evento reprocessado não deve duplicar a mensagem.

## 6. Requisitos não funcionais

- TypeScript estrito.
- Sem comentários no código.
- Sem mocks fora de testes.
- Validação Zod na borda.
- Logs estruturados via `createLogger`.
- Sem PII em logs.
- IAM de menor privilégio por função.
- Tabelas com tags padrão.
- Local-first antes de deploy.
- Nenhum segredo no repositório.
- Nenhum commit, push ou deploy sem autorização.

## 7. Arquitetura

### 7.1 Rota pública

```http
POST /hooks/{slug}
```

Não usar authorizer do API Gateway. O token é validado no handler, pois cada endpoint tem seu próprio token.

A rota pública é destinada a integrações server-to-server. CORS não é necessário no MVP e deve permanecer desabilitado nessa rota.

### 7.2 Rotas admin

```http
GET    /admin/endpoints
POST   /admin/endpoints
GET    /admin/endpoints/{slug}
PUT    /admin/endpoints/{slug}
DELETE /admin/endpoints/{slug}
POST   /admin/endpoints/{slug}/rotate-token
GET    /admin/endpoints/{slug}/requests
POST   /admin/endpoints/{slug}/test
```

Todas exigem Cognito + `ADMIN_MASTER`.

### 7.3 Reutilização do pipeline

O endpoint dinâmico não fala com Baileys. Ele cria um job e publica na fila FIFO existente. O worker atual continua responsável por presença, leitura, digitação e envio.

## 8. Modelo de dados

### 8.1 Tabela de endpoints

Tabela:

```text
atlas-hub-wpp-connector-endpoints-${stage}
```

PK: `pk`.  
SK: `sk`.

Item do endpoint:

```text
pk: ENDPOINT#<endpointId>
sk: ENDPOINT
```

Item de unicidade de slug:

```text
pk: SLUG#<slug>
sk: SLUG
endpointId
```

O slug é usado nas rotas, mas o histórico e o rate limit são vinculados ao `endpointId`. Isso evita que excluir e recriar um slug misture logs antigos com o novo endpoint.

Campos do endpoint:

```text
endpointId
slug
name
enabled
authMode: "token"
authTokenHash
authTokenPrefix
rateLimitPerMinute
requiredPaths
mapping
conditions
createdAt
updatedAt
createdBy
```

Exemplo:

```json
{
  "endpointId": "01J...",
  "slug": "leads-incorporadores",
  "name": "Leads Incorporadores",
  "enabled": true,
  "authMode": "token",
  "authTokenPrefix": "ep_abc123",
  "rateLimitPerMinute": 60,
  "requiredPaths": ["body.card.fields.51bcf3d8-8ed3-43b6-bc72-e50a85677b3a.value"],
  "conditions": [
    {
      "path": "body.event",
      "operator": "equals",
      "value": "CARD_CREATED"
    },
    {
      "path": "body.card.fields.235cd9c3-0cd4-4c62-acd5-96342c779ccc.value",
      "operator": "equals",
      "value": true
    }
  ],
  "mapping": {
    "to": "body.card.fields.51bcf3d8-8ed3-43b6-bc72-e50a85677b3a.value",
    "text": "Olá, {{body.card.title}}! Tudo bem?\n\nAqui é o Christian, da Atlas Hub.\n\nRecebemos seu cadastro em nosso site sobre captação de recursos para empreendimentos imobiliários.\n\nGostaria de agendar uma breve reunião para entender os projetos de vocês e apresentar como podemos ajudar.\n\nCaso prefira adiantar, pode nos enviar por aqui a localização, metragem, fotos do terreno e algumas informações sobre o empreendimento. Assim, conseguimos iniciar uma análise preliminar e avaliar a viabilidade do projeto para captação de investimentos.\n\n*O que seria melhor para você: agendarmos uma conversa ou adiantarmos essa análise por aqui?*",
    "idempotencyKey": "body.deliveryId"
  }
}
```

### 8.2 Tabela de requisições

Tabela:

```text
atlas-hub-wpp-connector-endpoint-requests-${stage}
```

PK: `endpointId`.  
SK: `requestId`.  
TTL: 30 dias.

Campos:

```text
requestId
endpointId
endpointSlug
requestStatus
httpStatus
messageId
duplicate
errorCode
errorMessage
receivedAt
durationMs
payloadHash
payloadBytes
ttl
```

Status de ingresso:

```text
QUEUED
DUPLICATE
IGNORED
REJECTED
ERROR
```

O status real da mensagem vem da tabela de jobs.

## 9. Contratos de API

### 9.1 Criar endpoint

```http
POST /admin/endpoints
```

```json
{
  "slug": "leads-incorporadores",
  "name": "Leads Incorporadores",
  "enabled": true,
  "rateLimitPerMinute": 60,
  "requiredPaths": ["body.card.fields.51bcf3d8-8ed3-43b6-bc72-e50a85677b3a.value"],
  "conditions": [],
  "mapping": {
    "to": "body.card.fields.51bcf3d8-8ed3-43b6-bc72-e50a85677b3a.value",
    "text": "Olá, {{body.card.title}}!",
    "idempotencyKey": "body.deliveryId"
  }
}
```

Resposta `201`:

```json
{
  "endpoint": {
    "slug": "leads-incorporadores",
    "name": "Leads Incorporadores",
    "enabled": true
  },
  "token": "ep_..."
}
```

O token não é retornado em nenhuma outra resposta.

### 9.2 Ingestão

```http
POST /hooks/{slug}
Authorization: Bearer ep_...
Content-Type: application/json
X-Idempotency-Key: opcional
```

Respostas:

| Cenário                         | HTTP | Corpo                                                         |
| ------------------------------- | ---: | ------------------------------------------------------------- |
| Job criado                      |  202 | `{ requestId, messageId, status: "QUEUED" }`                  |
| Duplicado                       |  202 | `{ requestId, messageId, status: "QUEUED", duplicate: true }` |
| Ignorado por condição           |  200 | `{ requestId, status: "IGNORED" }`                            |
| Token inválido                  |  401 | erro padrão                                                   |
| Endpoint inexistente/desativado |  404 | erro padrão                                                   |
| JSON inválido                   |  400 | erro padrão                                                   |
| Payload inválido                |  422 | erro padrão                                                   |
| Rate limit                      |  429 | `{ code: "RATE_LIMITED" }`                                    |
| WhatsApp não pareado            |  409 | erro padrão                                                   |
| Fila indisponível               |  503 | erro padrão                                                   |

### 9.3 Histórico

```http
GET /admin/endpoints/{slug}/requests?limit=20&cursor=...
```

O handler resolve o `slug` para `endpointId` pelo item `SLUG#<slug>` e consulta os requests por `endpointId`.

A resposta correlaciona request log + job:

```json
{
  "items": [
    {
      "requestId": "01...",
      "requestStatus": "QUEUED",
      "messageId": "01...",
      "messageStatus": "SENT",
      "providerMessageId": "3EB0...",
      "error": null,
      "receivedAt": "2026-12-03T..."
    }
  ],
  "nextCursor": "..."
}
```

Se o job não existir, `messageStatus` será `MISSING`.

### 9.4 Teste/dry-run

```http
POST /admin/endpoints/{slug}/test
```

Request:

```json
{
  "payload": {}
}
```

Response:

```json
{
  "matched": true,
  "to": "+5511999999999",
  "text": "Olá, ...",
  "idempotencyKey": "delivery-id",
  "errors": []
}
```

Regras:

- não cria job;
- não grava request log;
- não consome rate limit;
- retorna os mesmos erros de validação do fluxo real;
- exige Cognito + `ADMIN_MASTER`.

## 10. Extração, template e condições

### 10.1 Caminhos

Suportados:

- `body.nome`
- `body.cliente.telefone`
- `body.card.fields.<fieldId>.value`
- `headers.x-idempotency-key`
- `query.utm_source`
- `endpoint.name`
- `now`

Headers proibidos: `authorization`, `cookie`, `x-endpoint-token`.

### 10.2 Template

Sintaxe:

```text
Olá, {{body.card.title}}!
```

Regras:

- variável obrigatória ausente → `422`;
- valores escalares apenas;
- objeto/array/null em variável → `422`;
- texto final limitado a `MESSAGE_TEXT_MAX_LENGTH`;
- sem execução de expressões.

### 10.3 Condições

Operadores:

- `equals`
- `notEquals`
- `exists`
- `notExists`

Todas as condições precisam ser verdadeiras. Caso contrário, `IGNORED`.

### 10.4 Telefone

- Remover caracteres não numéricos.
- Aceitar `+55`, `55` ou formato local.
- Aplicar `55` quando necessário.
- Validar 12 ou 13 dígitos para Brasil.
- Converter para E.164 antes de criar o job.

### 10.5 Schema de validação

Criação:

```text
slug: string, regex ^[a-z0-9][a-z0-9-]{2,63}$, não reservado
name: string, 2–80 caracteres
enabled: boolean, default true
rateLimitPerMinute: inteiro, 1–600, default 60
requiredPaths: array de paths, 0–20 itens
mapping.to: path, 1–256 caracteres
mapping.text: string, 1–4096 caracteres
mapping.idempotencyKey: path opcional, 1–256 caracteres
conditions: array, 0–20 itens
```

Path permitido:

```text
^((body|headers|query|endpoint|now)(\.[A-Za-z0-9_-]+)*)$
```

Headers proibidos em paths:

```text
authorization
cookie
x-endpoint-token
```

Condição:

```text
path: path válido
operator: equals | notEquals | exists | notExists
value: string | number | boolean
```

Regras:

- `equals` e `notEquals` exigem `value`;
- `exists` e `notExists` não aceitam `value`;
- payload raiz precisa ser objeto JSON;
- body máximo: 64 KB;
- `PUT` aceita atualização parcial, mas rejeita body vazio;
- `PUT` não altera `slug` nem `endpointId`;
- `mapping.text` pode ser estático;
- `idempotencyKey` respeita o limite já existente de chave de idempotência.

## 11. Idempotência e duplicidade

- `requestId = ulid()`
- `messageId = ulid()`
- `apiKeyId` sintético: `endpoint:<endpointId>`
- Chave de idempotência:
  1. caminho do mapeamento (`body.deliveryId`);
  2. header `X-Idempotency-Key`;
  3. ausente.

Se não houver chave, cada request cria um novo job.

O `DynamoJobRepository.createQueued` retorna o job existente em caso de duplicidade. O handler compara `job.messageId` com o `messageId` gerado:

- igual: novo job;
- diferente: duplicado.

Resposta de duplicidade: `202` com `duplicate: true` e request log `DUPLICATE`.

Falha ao publicar na fila após criar o job:

- marcar job `FAILED`;
- request log `ERROR`;
- retornar `503`;
- remover chave de idempotência.

## 12. Rate limit

Cada endpoint tem `rateLimitPerMinute`, padrão 60, máximo 600.

Implementação na tabela `state`:

```text
pk: RATE#<endpointId>
sk: <epochMinute>
```

Operação atômica:

```text
ADD count :one
SET ttl = :ttl
```

TTL da janela: 120 segundos.

Se `count > rateLimitPerMinute`, retornar `429`.

Requisições bloqueadas por rate limit **não geram request log**. Registrar apenas logger estruturado e métrica, para evitar amplificação de abuso.

Adicionar ao `StateRepository` uma operação atômica de incremento com TTL.

## 13. Criação, listagem e slug

- Gerar `endpointId = ulid()`.
- Criar o endpoint (`pk=ENDPOINT#<id>`, `sk=ENDPOINT`) e o item de slug (`pk=SLUG#<slug>`, `sk=SLUG`) em uma transação.
- O item de slug deve ter condição `attribute_not_exists(pk)`.
- Slug duplicado → `409`.
- Slug reservado: `admin`, `hooks`, `health`, `messages`, `connection`.
- Exclusão remove o endpoint e o item de slug em uma transação; os request logs antigos permanecem isolados por `endpointId`.
- `GET /admin/endpoints` usa `Scan` com filtro `sk = ENDPOINT`, ordena por `createdAt` decrescente e retorna no máximo 50.
- `GET /admin/endpoints/{slug}` resolve `SLUG#<slug>` para `endpointId` e lê o item `ENDPOINT#<endpointId>`.
- Limite de 50 verificado na criação.
- O `PUT` não altera `slug` nem `endpointId`; para trocar o slug, criar um novo endpoint.

### 13.1 Rotação de token

```http
POST /admin/endpoints/{slug}/rotate-token
```

- Gera novo token `ep_...`.
- Substitui o hash anterior.
- Retorna o novo token uma única vez.
- Invalida o token anterior imediatamente.
- Registra auditoria.
- Exige Cognito + `ADMIN_MASTER`.

Procedimento operacional:

1. Rotacionar o token no conector.
2. Atualizar o campo **API key** da integração correspondente no Atlas Hub.
3. Enviar uma requisição de teste.
4. Confirmar `202` e job criado.
5. Confirmar que o token antigo retorna `401`.

Sem o passo 2, a integração do Atlas Hub passa a receber `401`.

## 14. Segurança e privacidade

- Token `ep_` com 32 bytes aleatórios em base64url.
- Armazenar apenas hash SHA-256 e prefixo.
- Comparação de hash em tempo constante.
- Token retornado apenas na criação/rotação.
- Body máximo de 64 KB.
- Sem payload bruto, token, telefone ou texto nos logs.
- Request log guarda apenas hash e tamanho do payload.
- Auditoria de ações admin.
- Apenas `ADMIN_MASTER`.
- Throttling do API Gateway como proteção adicional.
- Sem HMAC no MVP.

### 14.1 IAM por função

`WebhookIngestLambdaRole`:

- `dynamodb:GetItem` em endpoints (incluindo `SLUG#<slug>`);
- `dynamodb:PutItem` em endpoint requests;
- `dynamodb:PutItem`, `UpdateItem`, `Query`, `GetItem`, `TransactWriteItems` em jobs;
- `dynamodb:GetItem`, `UpdateItem`, `TransactWriteItems` em state;
- `sqs:SendMessage` na fila.

`AdminEndpointsLambdaRole`:

- `dynamodb:GetItem`, `PutItem`, `UpdateItem`, `DeleteItem`, `Query`, `Scan`, `TransactWriteItems` em endpoints;
- `dynamodb:Query` em endpoint requests;
- `dynamodb:BatchGetItem`, `GetItem` em jobs;
- `dynamodb:PutItem` em audit.

## 15. Arquivos impactados

### Novos — backend

```text
src/shared/endpoints/types.ts
src/shared/endpoints/validation.ts
src/shared/endpoints/path.ts
src/shared/endpoints/template.ts
src/shared/endpoints/conditions.ts
src/shared/endpoints/token.ts
src/shared/endpoints/rate-limit.ts
src/shared/endpoints/dynamo-repository.ts
src/shared/endpoints/memory-repository.ts
src/shared/endpoints/service.ts
src/shared/endpoints/testing/atlas-hub-fixture.ts
src/shared/messages/create-message.ts
src/functions/webhook-ingest.ts
src/functions/admin-endpoints.ts
src/functions/webhook-ingest.test.ts
src/functions/admin-endpoints.test.ts
src/shared/endpoints/*.test.ts
```

### Novos — admin e docs

```text
admin/src/pages/EndpointsPage.tsx
docs/runbooks/ENDPOINT-TOKEN-ROTATION.md
docs/implementation-plan/31-DYNAMIC-ENDPOINTS-PLAN.md
```

### Modificados

```text
src/shared/core/constants.ts
src/shared/core/env.ts
src/shared/audit/types.ts
src/shared/state/state-repository.ts
src/shared/state/dynamo-state-repository.ts
src/shared/state/memory-state-repository.ts
src/functions/messages-create.ts
serverless.yml
local/create-infra.ts
admin/src/App.tsx
admin/src/components/Layout.tsx
admin/src/lib/api/types.ts
docs/implementation-plan/README.md
CHANGELOG.md
```

## 16. Tarefas ordenadas

### Tarefa 1 — Infraestrutura

- Adicionar tabelas, env vars e IAM no `serverless.yml`.
- Atualizar `local/create-infra.ts`.
- Criar roles `WebhookIngestLambdaRole` e `AdminEndpointsLambdaRole`.

Conclusão: `npm run package:dev` passa e tabelas locais são criadas.

### Tarefa 2 — Domínio

- Tipos, schemas, repositórios DynamoDB e memória.
- `endpointId` ULID, item de unicidade `SLUG#<slug>` e criação transacional.
- Listagem, token, rotação e validação completa.
- Testes unitários.

Conclusão: CRUD, token, slug e isolamento por `endpointId` funcionam em memória e local.

### Tarefa 3 — Mapeamento

- Resolver caminhos.
- Renderizar template.
- Avaliar condições.
- Normalizar telefone.
- Testes de borda.

Conclusão: fixture real gera `to` e `text` corretos.

### Tarefa 4 — Rate limit

- Incremento atômico no state repository.
- Janela por minuto.
- Teste de 61ª requisição.

Conclusão: `429` após o limite.

### Tarefa 5 — Enfileiramento compartilhado

- Extrair lógica de `messages-create.ts` para `src/shared/messages/create-message.ts`.
- Reutilizar em `/messages` e `/hooks/{slug}`.
- Regressão de `/messages`.

Conclusão: testes existentes de `/messages` passam e novo handler cria jobs.

### Tarefa 6 — Ingestão pública

- Handler `webhook-ingest.ts`.
- Autenticação, rate limit, validação, condições, mapeamento, job, request log.
- Testes de sucesso, duplicidade, ignorado, erros e fila.

Conclusão: request válido retorna `202` e job `QUEUED`.

### Tarefa 7 — Admin API

- CRUD, rotação, histórico com job status e dry-run.
- Implementar o contrato de dry-run da seção 9.4.
- Auditoria.
- Testes de autorização, validação e resposta.

Conclusão: somente `ADMIN_MASTER`; histórico mostra `SENT/FAILED/MISSING`; dry-run não cria job nem request log.

### Tarefa 8 — Admin UI

- Página de endpoints.
- Formulário, template, condições, teste, histórico, rotação.
- Menu e rota.

Conclusão: fluxo completo pelo navegador.

### Tarefa 9 — Integração Atlas Hub

- Criar integração em dev.
- Evento `CARD_CREATED`.
- Sem filtro de coluna no primeiro deploy, assumindo que todo card do board `Leads - Incorporadores` é lead. Se houver cards internos, adicionar filtro pela coluna `Novo`.
- URL do endpoint.
- API key = token.
- `include.cardFields: true`.
- Selecionar WhatsApp e Consentimento.
- Validar com card sintético.
- Repetir em prod com lead controlado.

Conclusão: novo card gera request, job e mensagem.

### Tarefa 10 — Documentação e operação

- Runbook de rotação de token.
- Atualizar `CHANGELOG`.
- Registrar validação.

Conclusão: operação documentada.

### Tarefa 11 — Validação e deploy

- `npm run format:check`
- `npm run lint`
- `npm run build`
- `npm test`
- `npm run test:integration`
- `npm run package:dev`
- `npm run package:prod`
- `npm --prefix admin run lint`
- `npm --prefix admin run build`
- `npm --prefix admin run test`
- Deploy dev, E2E, deploy prod.

Conclusão: dev e prod validados.

## 17. Testes

### Fixture

`src/shared/endpoints/testing/atlas-hub-fixture.ts` com payload sintético, IDs reais de PRD e telefone fictício.

### Casos

- 13 dígitos;
- 12 dígitos;
- consentimento true/false/ausente;
- telefone ausente;
- payload sem `card.fields`;
- título com acentos;
- duplicidade;
- rate limit;
- token inválido;
- endpoint desativado;
- JSON inválido;
- body acima de 64 KB;
- fila indisponível;
- histórico `SENT`, `FAILED`, `MISSING`;
- exclusão e recriação do mesmo slug sem misturar histórico;
- criação com slug duplicado;
- dry-run sem criar job nem request log;
- rate limit `429` sem request log;
- contrato de validação do schema;
- IAM de histórico com `BatchGetItem`.

### Comandos

```bash
npm run local:tables
npm run format:check
npm run lint
npm run build
npm test
npm run test:integration
npm run package:dev
npm run package:prod
npm --prefix admin run lint
npm --prefix admin run build
npm --prefix admin run test
```

## 18. Rollout

1. Implementar e validar localmente.
2. Deploy em dev.
3. Criar endpoint em dev.
4. Criar integração no board de dev.
5. Criar card sintético com telefone controlado.
6. Confirmar request, job e `SENT`.
7. Deploy em prod.
8. Criar endpoint em prod.
9. Criar integração em prod.
10. Validar com um lead/telefone controlado.
11. Monitorar logs, 4xx/5xx e rate limit.

## 19. Rollback

- Desativar o endpoint ou a integração.
- Reverter código e stack.
- As tabelas novas são aditivas; remover somente após retenção.
- Request logs têm TTL de 30 dias.
- O fluxo `/messages` existente não é alterado.

## 20. Riscos

| Risco                               | Severidade | Mitigação                                 |
| ----------------------------------- | ---------- | ----------------------------------------- |
| Spam no endpoint público            | Alta       | Token, rate limit, body limit, throttling |
| PII em logs                         | Alta       | Sem payload bruto; hash e metadados       |
| Duplicidade de mensagens            | Média      | `deliveryId` como idempotência            |
| Telefone inválido                   | Média      | Normalização e validação                  |
| Número sem WhatsApp                 | Média      | Validar no envio; monitorar falhas        |
| Mudança de token quebrar integração | Média      | Runbook de rotação                        |
| Complexidade do low-code            | Média      | MVP declarativo, sem código               |
| Falha parcial job/log               | Baixa      | Log de erro e retry idempotente           |

## 21. Critérios de aceite

- Criar endpoint com token retornado uma vez.
- Slug duplicado retorna `409`.
- Excluir e recriar o mesmo slug não mistura histórico.
- Token inválido retorna `401`.
- Endpoint desativado retorna `404`.
- Rate limit retorna `429` sem request log.
- Payload inválido retorna `422`.
- Condição falsa retorna `IGNORED`.
- Telefone inválido retorna `422`.
- Requisição válida retorna `202` e job `QUEUED`.
- Duplicidade retorna o mesmo `messageId`.
- Histórico mostra `SENT`, `FAILED` ou `MISSING`.
- Dry-run não cria job nem request log.
- Nova submissão do mesmo lead gera novo envio.
- Rotação invalida token antigo.
- `/messages` continua funcionando.
- Build, testes, integração e package passam.

## 22. Rastreabilidade

| Requisito               | Tarefas    | Testes                |
| ----------------------- | ---------- | --------------------- |
| CRUD de endpoints       | 1, 2, 7, 8 | Service + handler     |
| Token                   | 2, 6, 7    | 401/202 + rotação     |
| Mapeamento/template     | 3, 6       | Fixture real          |
| Condições/consentimento | 3, 6       | true/false/ausente    |
| Fila/worker             | 5, 6       | Regressão `/messages` |
| Histórico com job       | 6, 7       | SENT/FAILED/MISSING   |
| Rate limit              | 4, 6       | 61ª requisição        |
| Integração Atlas Hub    | 9          | E2E dev/prod          |
| Deploy                  | 11         | Health + E2E          |

## 23. Condições de aprovação

Validadas pelo solicitante:

- rate limit padrão de 60 req/min por endpoint;
- `Scan` para listar até 50 endpoints no MVP;
- validação primeiro em dev com card sintético;
- integração em prod apenas com lead/telefone controlado;
- plano persistido neste arquivo.

## 24. Status

**Aprovado com condições para implementação.**

Condições não bloqueantes que devem ser fechadas durante a implementação:

- definir métricas e alarmes CloudWatch para `5xx`, `429`, falhas de autenticação e falhas de fila;
- documentar os contratos de resposta de `GET /admin/endpoints`, `PUT`, `DELETE` e paginação de requests;
- definir o comportamento de request log para `401`, `404` e `429`;
- registrar que o limite de 50 endpoints usa contagem por `Scan` e pode ter corrida no MVP;
- definir o comportamento quando o job é criado mas o request log falha;
- manter o caso de telefone com 12 dígitos sob monitoramento.

As condições operacionais de dev e prod devem ser executadas durante o rollout.

Próximas etapas recomendadas:

1. `implementation-impact-analysis`
2. `implementation-standards-enforcement`
3. Implementação
