# 27 — Desacoplamento do provider de WhatsApp

## 1. Objetivo

Permitir a troca do provider de WhatsApp sem alterar worker, pareamento, fila ou regras de negócio.

## 2. Contrato neutro

O contrato fica em `src/providers/whatsapp/types.ts` e não referencia Baileys:

- `WhatsAppProvider`: `loadAuthState` e `connect`;
- `WhatsAppSocket`: `waitForOpen`, `onConnectionUpdate`, `onMessagesUpsert`, `saveCredentials`, `close`;
- `WhatsAppSendPort`: `sendPresence`, `readMessages`, `sendText`;
- tipos neutros de chave, mensagem, presença, atualização de conexão e resultado de envio.

O ponto único de seleção é `src/providers/whatsapp/index.ts`, que exporta `whatsAppProvider`.

## 3. Adaptador Baileys

O Baileys fica isolado em `src/providers/baileys/`:

- `provider.ts`: traduz o contrato neutro para a API do Baileys;
- `connection.ts`: criação do socket;
- `auth-state.ts`: persistência de credenciais no DynamoDB.

Nenhum arquivo fora de `src/providers/baileys/` importa `@whiskeysockets/baileys`.

## 4. Consumidores

- `src/worker/index.ts` consome `WhatsAppProvider` e `WhatsAppSocket`.
- `src/functions/pairing-worker.ts` consome `WhatsAppProvider` e os tipos neutros.
- `src/worker/whatsapp/` contém comportamento humano, tracker e JID sem dependência do provider.
- `src/worker/pairing-local.ts` usa `whatsAppProvider` por injeção.

## 5. Utilitários próprios

`delayCancellable` e `sleep` foram movidos para `src/shared/core/` para remover o uso de utilitários do Baileys fora do adaptador.

## 6. Troca de provider

Para trocar o provider:

1. Implementar `WhatsAppProvider` em `src/providers/<novo-provider>/`.
2. Alterar apenas `src/providers/whatsapp/index.ts` para exportar a nova implementação.
3. Manter o contrato em `src/providers/whatsapp/types.ts`.

Worker, pareamento e regras de negócio permanecem inalterados.

## 7. Validação

| Verificação                | Resultado  |
| -------------------------- | ---------- |
| `npm run format:check`     | Passou     |
| `npm run lint`             | Passou     |
| `npm run build`            | Passou     |
| `npm test`                 | 108 testes |
| `npm run test:integration` | 7 testes   |
| `npm run package:dev`      | Passou     |
| Admin lint/build/test      | Passou     |

## 8. Pendências

- Deploy do provider desacoplado em `dev`.
- Novo pareamento real e validação do status `PAIRED`.
- Envio controlado de mensagem.
- Rotação da API key exposta durante os testes.
