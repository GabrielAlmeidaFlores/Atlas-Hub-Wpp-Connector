# 17 — Validação da Fase 5

## 1. Escopo

Validação de Baileys e pareamento:

- auth state no DynamoDB;
- connection manager;
- pairing worker;
- gravação de QR no DynamoDB;
- pareamento local;
- tratamento de open/loggedOut/timeout;
- locks de pareamento e socket;
- testes com socket fake.

Data: 2026-12-02.

## 2. Resultado

**APROVADO para seguir para a Fase 6.**

## 3. Arquivos implementados

| Arquivo                            | Responsabilidade                                 |
| ---------------------------------- | ------------------------------------------------ |
| `src/worker/baileys/auth-state.ts` | auth state DynamoDB                              |
| `src/worker/baileys/connection.ts` | criação/fechamento do socket e operações básicas |
| `src/functions/pairing-worker.ts`  | worker de pareamento                             |
| `src/worker/pairing-local.ts`      | pareamento local                                 |
| `src/shared/connection/*`          | estado da conexão e trigger                      |
| `src/shared/qr/*`                  | token e renderização do QR                       |

## 4. Comportamentos verificados

- credenciais são inicializadas, salvas e recarregadas;
- chaves Signal (`lid-mapping`, etc.) são armazenadas e removidas;
- `keys.clear` remove o auth state;
- pairing worker adquire locks de pareamento e socket;
- QR é salvo no DynamoDB;
- status muda para `PAIRED` no `open`;
- status muda para `LOGGED_OUT` no `loggedOut`;
- timeout retorna `UNPAIRED`;
- locks são liberados no `finally`;
- socket é encerrado ao final;
- falha na criação do socket libera locks e volta para `UNPAIRED`;
- modo local usa o mesmo worker sem Lambda.

## 5. Testes

| Suíte                        | Resultado |
| ---------------------------- | --------- |
| `pairing-worker.test.ts`     | 3 testes  |
| `auth-state.test.ts`         | 2 testes  |
| `connection-service.test.ts` | 3 testes  |
| `admin-connection.test.ts`   | 2 testes  |
| demais suítes                | 66 testes |

Total: **76 testes unitários + 7 de integração**, todos passando.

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

- O pareamento real com WhatsApp não foi executado; requer número/device.
- O worker de envio (human behavior, unread tracker e processamento da fila) pertence à Fase 6.
- O `pairingWorker` ainda não está registrado no `serverless.yml`; pertence à Fase 8.
- O `pairing:dev` depende da infra local e de um dispositivo real.
- O auth state usa a tabela `state`; a limpeza total de `AUTH` deve ser feita apenas ao revogar conexão.

## 8. Próxima fase

Fase 6 — Worker e fila:

- unread tracker;
- human behavior;
- worker Lambda SQS;
- cooldown persistido;
- heartbeat;
- partial batch response;
- testes de processamento.
