# 18 — Validação da Fase 6

## 1. Escopo

Validação do worker e da fila:

- unread tracker;
- comportamento humano;
- pacing/cooldown persistido;
- lock do worker;
- heartbeat;
- processamento de job;
- worker SQS com partial batch response;
- testes unitários.

Data: 2026-12-02.

## 2. Resultado

**APROVADO para seguir para a Fase 7.**

## 3. Arquivos implementados

| Arquivo                                | Responsabilidade                     |
| -------------------------------------- | ------------------------------------ |
| `src/worker/baileys/unread-tracker.ts` | chaves não lidas por JID             |
| `src/worker/baileys/human-behavior.ts` | presença, leitura, digitação e envio |
| `src/worker/baileys/jid.ts`            | E.164 → JID                          |
| `src/worker/queue/processor.ts`        | transições e envio de um job         |
| `src/worker/index.ts`                  | worker Lambda SQS                    |
| `src/worker/config.ts`                 | timings do worker                    |
| `src/worker/state/pacing.ts`           | cooldown persistido                  |
| `src/worker/state/heartbeat.ts`        | heartbeat com TTL                    |
| `src/worker/state/worker-lock.ts`      | lock do worker                       |

## 4. Comportamentos verificados

- leitura de chaves não lidas por JID;
- descarte de mensagens enviadas pelo próprio bot;
- limite por chat;
- presença `available`, `composing`, `paused`;
- renovação de `composing` a cada ~8s;
- delays aleatórios de leitura e digitação;
- envio de texto com `sendMessage`;
- falha de presença/leitura não impede o envio;
- job `SENT` remove texto e grava `providerMessageId`;
- falha de envio marca `RETRYING`;
- job terminal é ignorado;
- cooldown lido/gravado no DynamoDB;
- lock único de worker;
- heartbeat com TTL de 300s;
- partial batch response;
- mensagem inválida é removida da fila;
- job inexistente/terminal é removido da fila;
- cooldown é salvo após envio.

## 5. Testes

| Suíte                    | Resultado |
| ------------------------ | --------- |
| `unread-tracker.test.ts` | 3 testes  |
| `human-behavior.test.ts` | 2 testes  |
| `jid.test.ts`            | 2 testes  |
| `processor.test.ts`      | 3 testes  |
| `worker/index.test.ts`   | 2 testes  |
| `pacing.test.ts`         | 1 teste   |
| demais suítes            | 76 testes |

Total: **89 testes unitários + 7 de integração**, todos passando.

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

- O envio real via WhatsApp não foi executado; depende de número/device.
- O worker ainda não está registrado no `serverless.yml`; pertence à Fase 8.
- `socket.waitForSocketOpen()` não tem timeout explícito; o timeout do Lambda limita a execução.
- Chaves não lidas são removidas do tracker antes do envio; se o envio falhar, elas não são recolocadas.
- Os timings humanos usam constantes; a configuração por ambiente pode ser adicionada depois.
- O `messages.upsert` é usado apenas durante a invocação do worker; não há listener persistente.

## 8. Próxima fase

Fase 7 — Admin frontend:

- scaffold Vite/React/TypeScript;
- login Cognito/local;
- dashboard de conexão e QR;
- fila, DLQ e jobs;
- API keys;
- testes de componentes.
