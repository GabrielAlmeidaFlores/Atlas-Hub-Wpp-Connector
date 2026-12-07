# 29 — Correção do status de pareamento e prontidão de envio

## 1. Sintomas

- O WhatsApp mostrava o dispositivo conectado, mas o painel voltava para `UNPAIRED`.
- O worker de envio falhava com `Connection Closed`, `1006` ou `internal-server-error`.

## 2. Causas

### 2.1 Status sobrescrito

Após o `open`, o worker de pareamento gravava `PAIRED` e fechava o socket. O evento de `close` disparado pelo próprio fechamento era tratado como desconexão e sobrescrevia o status para `UNPAIRED`.

### 2.2 Envio antes da autenticação

O worker de envio usava `waitForSocketOpen()`, que resolve quando o WebSocket abre, antes de o login no WhatsApp terminar. O envio era disparado cedo demais.

## 3. Correção

- Eventos de conexão são ignorados depois que o pareamento é concluído.
- O status só pode ser finalizado uma vez.
- O fechamento do socket não altera mais o status final.
- `waitForOpen()` agora espera o evento `connection: open` do Baileys.
- O worker de envio só envia depois da autenticação completa.

## 4. Validação

| Verificação                | Resultado  |
| -------------------------- | ---------- |
| `npm run format:check`     | Passou     |
| `npm run lint`             | Passou     |
| `npm run build`            | Passou     |
| `npm test`                 | 108 testes |
| `npm run test:integration` | 7 testes   |
| `npm run package:dev`      | Passou     |
| `npm run package:prod`     | Passou     |

Também foi executado um envio real usando as credenciais salvas no DynamoDB. Os três formatos de JID testados retornaram `messageId` do provider:

- `5515997752074@s.whatsapp.net`;
- `5515997752074:19@s.whatsapp.net`;
- `272743442456830@lid`.

## 5. Pendências

- Repetir o pareamento pelo admin em `dev` e confirmar `PAIRED`.
- Repetir o fluxo em `prod`.
- Rotacionar a API key antiga exposta durante os testes.
