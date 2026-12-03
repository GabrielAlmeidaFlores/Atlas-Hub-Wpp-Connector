# 14 — Validação da Fase 2

## 1. Escopo

Validação dos contratos e da persistência da Fase 2:

- schemas Zod;
- tipos de mensagem e status;
- repositório DynamoDB de jobs;
- repositório DynamoDB de state;
- repositórios em memória;
- producer/consumer SQS;
- testes unitários;
- testes de integração locais.

Data: 2026-12-02.

## 2. Resultado

**APROVADO para seguir para a Fase 3.**

## 3. Arquivos implementados

| Arquivo                                        | Responsabilidade                                              |
| ---------------------------------------------- | ------------------------------------------------------------- |
| `src/shared/messages/types.ts`                 | tipos de job, status, erro e paginação                        |
| `src/shared/messages/schemas.ts`               | `sendMessageSchema`, `queuePayloadSchema`, `messageJobSchema` |
| `src/shared/messages/job-repository.ts`        | interface `JobRepository`                                     |
| `src/shared/messages/dynamo-job-repository.ts` | implementação DynamoDB                                        |
| `src/shared/messages/memory-job-repository.ts` | implementação em memória                                      |
| `src/shared/state/types.ts`                    | tipos de state e lock                                         |
| `src/shared/state/state-repository.ts`         | interface `StateRepository`                                   |
| `src/shared/state/dynamo-state-repository.ts`  | implementação DynamoDB                                        |
| `src/shared/state/memory-state-repository.ts`  | implementação em memória                                      |
| `src/shared/queue/outbound-queue.ts`           | producer/consumer SQS                                         |
| `vitest.integration.config.ts`                 | configuração de testes de integração                          |

## 4. Testes

| Suíte                                       | Resultado |
| ------------------------------------------- | --------- |
| `schemas.test.ts`                           | 9 testes  |
| `memory-job-repository.test.ts`             | 6 testes  |
| `memory-state-repository.test.ts`           | 4 testes  |
| `outbound-queue.test.ts`                    | 5 testes  |
| `dynamo-job-repository.integration.test.ts` | 1 teste   |
| `outbound-queue.integration.test.ts`        | 2 testes  |
| `env.test.ts`                               | 2 testes  |
| `health.test.ts`                            | 1 teste   |

Total: **27 testes unitários + 3 de integração**, todos passando.

## 5. Comandos validados

```text
npm run format:check
npm run lint
npm run build
npm test
npm run test:integration
npm run package:dev
npm audit --omit=dev
```

## 6. Comportamentos verificados

- validação E.164, texto e idempotência;
- criação de job `QUEUED` com attempts 0;
- idempotência atômica via `TransactWriteItems`;
- transição `PROCESSING` com incremento de attempts;
- transição `SENDING` e `SENT`;
- remoção do texto após envio;
- listagem por status com paginação;
- retorno de job `UNKNOWN` e requeue por `markQueued`;
- locks com aquisição, expiração e release por owner;
- publicação SQS com `MessageGroupId` e `MessageDeduplicationId = messageId#attempts`;
- recebimento e parsing do payload;
- deleção por receipt handle;
- peek de DLQ sem deletar, validado também contra o ElasticMQ local;
- integração real com DynamoDB Local e ElasticMQ.

## 7. Observações e riscos residuais

- `npm run test:integration` requer a infra local ativa (`local:infra`).
- O teste de integração da fila aguarda o long polling de 20s ao validar fila vazia.
- `npm audit --omit=dev` continua em 0; a dívida de CVEs de dev permanece registrada.
- Payload inválido na SQS: `receiveOne` retorna `null` sem deletar a mensagem; o worker da Fase 6 deve tratar isso como falha permanente para evitar poison message.
- A idempotência expirada com job já removido pode exigir limpeza manual do item `IDEMPOTENCY`; cenário raro e coberto por TTL.

## 8. Próxima fase

Fase 3 — autenticação e API keys:

- `ApiKeyService` e repositório DynamoDB;
- Lambda authorizer;
- modo `AUTH_MODE=local`;
- endpoints admin de API keys;
- testes de escopo, revogação e expiração.
