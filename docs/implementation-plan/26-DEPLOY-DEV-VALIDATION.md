# 26 — Deploy `dev` e validação AWS

## 1. Resultado

**Deploy `dev` concluído.**

- Conta: `228228361045`
- Região: `sa-east-1`
- Profile usado: `default`
- Stack: `atlas-hub-wpp-connector-dev`
- Status: `UPDATE_COMPLETE`
- Data: 2026-12-03

## 2. Endpoint

```text
https://kdabqy5c7a.execute-api.sa-east-1.amazonaws.com/dev
```

Admin:

```text
https://dev.d20o4ue1800qgn.amplifyapp.com
```

## 2.1 Amplify do admin

App: `atlas-hub-wpp-connector-admin-dev` (`d20o4ue1800qgn`)

Branch: `dev`

Build: `admin` com as variáveis de produção, artefato `admin/dist`, publicado via `amplify create-deployment`/`start-deployment`, seguindo o padrão do Atlas Hub V2.

Configurações aplicadas:

- rewrite SPA com preservação de assets estáticos;
- `Cache-Control: public, max-age=0, must-revalidate`;
- variáveis Cognito e API de produção injetadas no build;
- página `/login` respondendo `200`.

## 3. Ajuste necessário durante o deploy

A conta tem `ConcurrentExecutions: 10` e `UnreservedConcurrentExecutions: 10`. Reservar `1` execução em cada worker faria a concorrência não reservada cair abaixo do mínimo de `10`, e o CloudFormation falhou.

Solução aplicada:

- removidas as `reservedConcurrency` de `pairingWorker` e `outboundWorker`;
- o worker SQS usa `maximumConcurrency: 2`, menor valor aceito pelo event source mapping;
- a serialização de socket continua garantida pelos locks do DynamoDB;
- o `batchSize` permanece `3` com `ReportBatchItemFailures`.

## 4. Recursos criados

- 13 funções Lambda de serviço;
- API Gateway com access logs e execution logs;
- 4 tabelas DynamoDB:
  - `atlas-hub-wpp-connector-jobs-dev`;
  - `atlas-hub-wpp-connector-state-dev`;
  - `atlas-hub-wpp-connector-api-keys-dev`;
  - `atlas-hub-wpp-connector-audit-dev`;
- 2 filas SQS FIFO:
  - `atlas-hub-wpp-connector-outbound-dev.fifo`;
  - `atlas-hub-wpp-connector-outbound-dlq-dev.fifo`;
- Cognito User Pool `atlas-hub-wpp-connector-admin-dev`;
- grupo `ADMIN_MASTER`;
- tópico SNS de operações;
- 3 alarmes CloudWatch;
- parâmetro SSM `/atlas-hub/wpp-connector/dev/qr-token`.

## 5. Validações executadas

| Validação                                  | Resultado                                                          |
| ------------------------------------------ | ------------------------------------------------------------------ |
| `GET /dev/health`                          | `200`                                                              |
| `GET /dev/admin/connection` sem token      | `401`                                                              |
| `GET /dev/connection/status?token=<SSM>`   | `200` — `UNPAIRED`                                                 |
| `GET /dev/connection/status?token=invalid` | `404`                                                              |
| Stack CloudFormation                       | `UPDATE_COMPLETE`                                                  |
| Funções Lambda                             | 13 de serviço + custom resource                                    |
| Event source mapping                       | `BatchSize: 3`, `MaximumConcurrency: 2`, `ReportBatchItemFailures` |
| Tabelas DynamoDB                           | 4 criadas                                                          |
| Filas SQS                                  | 2 criadas                                                          |
| Cognito                                    | User Pool e `ADMIN_MASTER` criados                                 |
| API Gateway access logs                    | Configurado                                                        |
| Alarmes                                    | 3 criados                                                          |
| Tags em recursos                           | 38 recursos verificados no padrão                                  |
| Tags do SSM                                | Presentes                                                          |
| Amplify `/`                                | `200`                                                              |
| Amplify `/login`                           | `200`                                                              |
| CORS preflight API                         | `200` com `Access-Control-Allow-Origin: *` (dev)                   |
| Amplify app/branch                         | `atlas-hub-wpp-connector-admin-dev` / `dev`                        |
| `npm test`                                 | 107 testes                                                         |
| `npm run test:integration`                 | 7 testes                                                           |
| `npm run package:dev`                      | Passou                                                             |
| `npm audit --omit=dev`                     | 0 vulnerabilidades                                                 |

## 6. Pendências

- Validar login do usuário Cognito inicial no Amplify (usuário criado e associado ao grupo `ADMIN_MASTER`).
- Configurar domínio customizado no Amplify, se necessário.
- Restringir `CORS_ORIGINS` de `*` para o domínio do Amplify, se desejado.
- Configurar `OPS_ALERT_EMAIL` e assinar o tópico SNS.
- Pareamento real de WhatsApp.
- Envio controlado de mensagem.
- Confirmar logs do worker e da DLQ em CloudWatch.
- Homologação e monitoramento.

## 7. Observações

- O profile `atlas-hub` estava com credenciais inválidas; o deploy usou `default`.
- O alarme `worker-errors` está em `INSUFFICIENT_DATA` por ainda não haver métricas suficientes.
- O `pairingWorker` não tem reserva de concorrência por limitação da conta; o lock de socket continua sendo o controle de concorrência.
- Nenhum commit ou push foi feito.
