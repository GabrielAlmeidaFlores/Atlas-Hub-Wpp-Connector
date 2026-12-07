# 16 — Validação da Fase 4

## 1. Escopo

Validação da API pública e administrativa:

- `POST /messages`;
- `GET /messages/{id}`;
- jobs admin: listar, resolver, requeue e revelar;
- fila e DLQ;
- conexão: status, pareamento e exclusão;
- QR público e autenticado;
- auditoria;
- mascaramento de telefone;
- testes unitários e de integração.

Data: 2026-12-02.

## 2. Resultado

**APROVADO para seguir para a Fase 5.**

## 3. Arquivos implementados

| Arquivo                                | Responsabilidade                                           |
| -------------------------------------- | ---------------------------------------------------------- |
| `src/functions/messages-create.ts`     | enfileira mensagens                                        |
| `src/functions/messages-get.ts`        | consulta job por API key                                   |
| `src/functions/admin-jobs.ts`          | listar, resolver, requeue e revelar                        |
| `src/functions/admin-queue.ts`         | fila e DLQ                                                 |
| `src/functions/admin-connection.ts`    | status, pareamento e exclusão                              |
| `src/functions/admin-connection-qr.ts` | QR autenticado                                             |
| `src/functions/connection-qr.ts`       | QR público                                                 |
| `src/functions/connection-status.ts`   | status público                                             |
| `src/shared/audit/*`                   | auditoria DynamoDB/memória                                 |
| `src/shared/connection/*`              | estado da conexão e trigger de pareamento                  |
| `src/shared/qr/*`                      | token, SVG e HTML do QR                                    |
| `src/shared/core/privacy.ts`           | mascaramento de telefone                                   |
| `src/shared/messages/admin-schemas.ts` | schema de resolução                                        |
| `src/shared/state/*`                   | `deleteByPk` para limpar auth/QR/locks                     |
| `src/shared/http/response.ts`          | `accepted`, `gone`, `forbidden`, `conflict`, `serverError` |

## 4. Comportamentos verificados

- `POST /messages` exige WhatsApp pareado;
- criação de job `QUEUED` e publish SQS;
- falha de publish marca `FAILED` e remove idempotência;
- `GET /messages/{id}` só retorna jobs da mesma API key;
- admin lista jobs por status;
- resolução de `UNKNOWN` para `SENT`/`FAILED`;
- requeue de `FAILED`/`RETRYING` com novo `attempts` de entrega;
- revelação de texto com auditoria e `410` quando expirado;
- fila principal com jobs e preview;
- DLQ com peek read-only e join com jobs;
- status de conexão;
- pareamento via trigger injetável;
- exclusão de conexão limpa `AUTH`, QR e socket lock;
- QR autenticado por Cognito e público por token;
- QR renderizado em SVG/HTML;
- telefone mascarado nos endpoints admin;
- auditoria de ações administrativas;
- API key local validada pelo authorizer local;
- token admin local validado no authorizer.

## 5. Testes

| Suíte                                | Resultado |
| ------------------------------------ | --------- |
| `messages-create.test.ts`            | 4 testes  |
| `messages-get.test.ts`               | 3 testes  |
| `admin-jobs.test.ts`                 | 4 testes  |
| `admin-queue.test.ts`                | 2 testes  |
| `admin-connection.test.ts`           | 2 testes  |
| `connection-service.test.ts`         | 3 testes  |
| `qr/render.test.ts`                  | 3 testes  |
| `qr/access.test.ts`                  | 2 testes  |
| `api-authorizer.integration.test.ts` | 2 testes  |
| demais suítes                        | 48 testes |

Total: **71 testes unitários + 7 de integração**, todos passando.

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

- O worker de pareamento ainda não existe; `pairingWorker` é da Fase 5. Os endpoints apenas disparam o trigger/invocam a Lambda.
- O fluxo Cognito real só será validado na Fase 8.
- Os handlers ainda não estão registrados no `serverless.yml`; pertencem à Fase 8.
- O `.env.local` precisa conter `LOCAL_MODE=true` para o authorizer local aceitar o token admin; o exemplo já foi atualizado.
- `GET /admin/connection/qr` retorna `202` quando o QR ainda não foi gerado.
- A desativação de usuário Cognito não revoga API keys automaticamente.

## 8. Próxima fase

Fase 5 — Baileys e pareamento:

- `DynamoDbAuthState`;
- connection manager;
- pairing worker;
- QR real no DynamoDB;
- fluxo local de pareamento;
- testes com socket fake.
