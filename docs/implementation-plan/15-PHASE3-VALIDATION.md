# 15 — Validação da Fase 3

## 1. Escopo

Validação de autenticação e API keys:

- geração e hash de API keys;
- validação Zod de criação;
- `ApiKeyService`;
- repositório DynamoDB;
- repositório em memória;
- Lambda authorizer Cognito/API key;
- modo local;
- helpers de auth;
- endpoints admin de API keys;
- testes unitários e de integração.

Data: 2026-12-02.

## 2. Resultado

**APROVADO para seguir para a Fase 4.**

## 3. Arquivos implementados

| Arquivo                                    | Responsabilidade                                          |
| ------------------------------------------ | --------------------------------------------------------- |
| `src/shared/api-keys/types.ts`             | tipos de API key                                          |
| `src/shared/api-keys/errors.ts`            | erros de domínio                                          |
| `src/shared/api-keys/validation.ts`        | schema de criação                                         |
| `src/shared/api-keys/repository.ts`        | interface do repositório                                  |
| `src/shared/api-keys/dynamo-repository.ts` | DynamoDB                                                  |
| `src/shared/api-keys/memory-repository.ts` | memória                                                   |
| `src/shared/api-keys/service.ts`           | criação, listagem, revogação e validação                  |
| `src/shared/api-keys/crypto.ts`            | geração e hash                                            |
| `src/shared/auth/local.ts`                 | validação do token local                                  |
| `src/shared/http/auth.ts`                  | helpers de contexto do authorizer                         |
| `src/functions/api-authorizer.ts`          | authorizer Cognito + API key                              |
| `src/functions/admin-api-keys.ts`          | endpoints admin GET/POST/DELETE                           |
| `src/shared/http/response.ts`              | helpers `created`, `forbidden`, `conflict`, `serverError` |

## 4. Comportamentos verificados

- criação de API key com permissão `read`/`write`;
- expiração opcional e default de 90 dias;
- hash SHA-256 persistido no DynamoDB;
- retorno do token em texto puro apenas na criação;
- listagem por owner;
- revogação soft delete;
- rejeição de chave revogada ou expirada;
- limite de 20 chaves ativas;
- validação do token local contra `LOCAL_ADMIN_TOKEN`;
- modo local exige `AUTH_MODE=local` **e** `LOCAL_MODE=true`, e é bloqueado em `STAGE=prod`;
- revogação de API key é idempotente;
- negação de API key em rotas admin;
- permissão `read` limitada a GET/HEAD;
- permissão `write` para leitura e escrita;
- endpoints admin protegidos por Cognito + grupo `ADMIN_MASTER`;
- erros 400/401/403/404/409/500 padronizados.

## 5. Testes

| Suíte                                            | Resultado |
| ------------------------------------------------ | --------- |
| `api-keys/service.test.ts`                       | 5 testes  |
| `api-keys/validation.test.ts`                    | 5 testes  |
| `functions/api-authorizer.test.ts`               | 5 testes  |
| `functions/admin-api-keys.test.ts`               | 3 testes  |
| `shared/auth/local.test.ts`                      | 3 testes  |
| `api-keys/dynamo-repository.integration.test.ts` | 1 teste   |
| demais suítes                                    | 27 testes |

Total: **48 testes unitários + 4 de integração**, todos passando.

## 6. Comandos validados

```text
npm run format:check
npm run lint
npm run build
npm test
npm run test:integration
npm run package:dev
npm audit --omit=dev
```

## 7. Riscos residuais

- O fluxo Cognito real não foi exercitado; será validado no stage AWS da Fase 8.
- O branch de API key do authorizer é coberto por serviço + helpers de permissão; o E2E real ocorre na Fase 4.
- A dívida de CVEs de desenvolvimento permanece registrada no backlog.
- O endpoint admin ainda não está registrado no `serverless.yml`; pertence à Fase 8.
- Desativar um usuário no Cognito não revoga automaticamente as API keys dele; a revogação é manual por enquanto.

## 8. Próxima fase

Fase 4 — API pública e admin:

- `POST /messages`;
- `GET /messages/{id}`;
- conexão e QR;
- fila e DLQ;
- jobs e requeue;
- contratos e testes de handler.
