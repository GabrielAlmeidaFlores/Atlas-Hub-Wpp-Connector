# 20 — Validação da Fase 8

## 1. Escopo

Validação da infraestrutura AWS e do ambiente local integrado:

- `serverless.yml` com todos os handlers;
- Lambda authorizer;
- Cognito, grupo `ADMIN_MASTER` e client;
- DynamoDB;
- SQS FIFO e DLQ;
- IAM por função;
- alarmes CloudWatch;
- empacotamento CloudFormation;
- execução local com `serverless-offline`;
- rotas públicas, admin e de API key.

Data: 2026-12-02.

## 2. Resultado

**Infraestrutura empacotada e validada localmente. Deploy AWS pendente.**

## 3. Infraestrutura implementada

| Recurso        | Configuração                                       |
| -------------- | -------------------------------------------------- |
| Runtime        | `nodejs20.x`, `arm64`                              |
| Lambdas        | 13 funções                                         |
| Authorizer     | API Gateway REQUEST por Lambda                     |
| Fila           | SQS FIFO + DLQ, `maxReceiveCount: 20`              |
| Worker         | 900s, 1024 MB, concorrência reservada 1            |
| Batch          | 3 mensagens, `ReportBatchItemFailures`             |
| DynamoDB       | jobs, state, API keys e audit                      |
| Cognito        | User Pool, client e grupo `ADMIN_MASTER`           |
| Alarmes        | DLQ visível, idade da fila e erros do worker       |
| Tags           | plugin `tag-resources.cjs`                         |
| Ambiente local | plugin `local-env.cjs` resolve refs CloudFormation |

## 4. Ajustes feitos durante a validação

### 4.1 Authorizer local

O uso de `authorizerId` com um recurso `AWS::ApiGateway::Authorizer` não é suportado pelo `serverless-offline`. A configuração passou a usar o authorizer nativo do Serverless Framework:

```yaml
authorizer:
  name: apiAuthorizer
  type: request
  identitySource: method.request.header.Authorization
  resultTtlInSeconds: 0
```

O CloudFormation gerado mantém o mesmo comportamento:

- tipo `REQUEST`;
- `IdentitySource` no header `Authorization`;
- TTL 0;
- permissão de invocação criada automaticamente.

### 4.2 Variáveis de ambiente

`AUTH_MODE` e `LOCAL_MODE` passaram a aceitar variáveis de ambiente, mantendo os padrões de produção:

```yaml
AUTH_MODE: ${env:AUTH_MODE, 'cognito'}
LOCAL_MODE: ${env:LOCAL_MODE, 'false'}
```

### 4.3 Authorizer

- O Cognito verifier não é inicializado quando o modo local está ativo.
- O header `Authorization` passou a ser lido sem diferenciar maiúsculas/minúsculas.
- O authorizer aceita `routeArn` quando `methodArn` não existe no evento local.

### 4.4 Refs no ambiente local

O plugin `plugins/local-env.cjs` substitui referências CloudFormation de `provider.environment` por variáveis do `.env.local` apenas durante o `serverless-offline`. O pacote AWS continua usando `Ref`, `GetAtt` e os nomes reais dos recursos.

## 5. Validação local

Servidor: `npm run dev`.

| Endpoint                                      | Resultado                    |
| --------------------------------------------- | ---------------------------- |
| `GET /dev/health`                             | `200`                        |
| `GET /dev/admin/connection` com token admin   | `200` — `UNPAIRED`           |
| `GET /dev/admin/api-keys` com token admin     | `200` — 1 chave local        |
| `GET /dev/admin/queue` com token admin        | `200` — contadores zerados   |
| `GET /dev/admin/dlq` com token admin          | `200` — contadores zerados   |
| `GET /dev/admin/jobs?status=UNKNOWN&limit=10` | `200` — lista vazia          |
| `POST /dev/messages` com API key válida       | `409` — WhatsApp não pareado |
| `POST /dev/messages` com API key inválida     | `403`                        |
| `GET /dev/admin/connection` sem token         | `401`                        |
| `GET /dev/connection/status` sem token QR     | `404`                        |

O `409` em `POST /dev/messages` comprova que a autenticação por API key, a validação Zod e a checagem de conexão foram executadas. O envio real depende de pareamento.

## 6. Comandos executados

| Comando                       | Resultado          |
| ----------------------------- | ------------------ |
| `npm run format:check`        | Passou             |
| `npm run lint`                | 0 erros            |
| `npm run build`               | Passou             |
| `npm test`                    | 91 testes passando |
| `npm run test:integration`    | 7 testes passando  |
| `npm run package:dev`         | Passou             |
| `npm audit --omit=dev`        | 0 vulnerabilidades |
| `admin: npm run lint`         | 0 erros            |
| `admin: npm run build`        | Passou             |
| `admin: npm test`             | 2 testes passando  |
| `admin: npm audit --omit=dev` | 0 vulnerabilidades |

## 7. CloudFormation empacotado

Verificações no `.serverless/cloudformation-template-update-stack.json`:

- 13 funções Lambda;
- authorizer `REQUEST` com `IdentitySource` e TTL 0;
- permissão do authorizer;
- event source mapping do worker com `BatchSize: 3` e `ReportBatchItemFailures`;
- worker com 900s, 1024 MB e concorrência reservada 1;
- 4 tabelas DynamoDB;
- fila e DLQ FIFO;
- 3 alarmes CloudWatch;
- `JOBS_TABLE_NAME` e `OUTBOUND_QUEUE_URL` permanecem como `Ref` no pacote AWS.

## 8. Pendências

- Deploy real em AWS.
- Criação do usuário Cognito e associação ao grupo `ADMIN_MASTER`.
- Configuração do domínio, rewrite SPA e CORS no Amplify.
- SSM para o token de QR: resolvido depois em [`22-QR-SSM-AND-ADMIN-E2E-VALIDATION.md`](./22-QR-SSM-AND-ADMIN-E2E-VALIDATION.md).
- Pareamento real de WhatsApp.
- Teste de ponta a ponta com envio real.
- Ajuste de `QUERY_STRING`/token público de QR no ambiente AWS.

## 9. Riscos residuais

- Nenhum deploy foi executado; a stack não foi testada em AWS.
- O comportamento do authorizer nativo do Serverless precisa ser confirmado no primeiro deploy.
- O plugin `local-env.cjs` atua apenas no `serverless-offline`.
- Cognito real e Amplify real ainda não foram validados.
- Baileys continua sujeito a banimento e mudanças no WhatsApp.
