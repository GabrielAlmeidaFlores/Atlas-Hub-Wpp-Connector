# 28 — Correção do pareamento após 515

## 1. Sintoma

Durante o pareamento, o QR Code sumia enquanto o celular ainda mostrava a conexão carregando. O status era gravado como `PAIRED`, mas o envio falhava com `Connection Closed`.

## 2. Causa

O evento `515 — restart required` era tratado como pareamento concluído. O worker salvava as credenciais, marcava `PAIRED` e encerrava. As credenciais ainda não estavam completas, então o worker seguinte não conseguia autenticar.

## 3. Correção

- No `515`, o worker salva as credenciais e cria um novo socket com o mesmo auth state.
- O status `PAIRED` é gravado somente quando a conexão emite `open`.
- Eventos de sockets antigos são ignorados.
- O fechamento de socket trata erro para não impedir a liberação dos locks.
- O timeout do pareamento continua limitando a janela total.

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

## 5. Pendências

- Repetir o pareamento real em `dev` e confirmar `PAIRED` após o `open`.
- Enviar mensagem controlada e confirmar `SENT`.
- Validar o mesmo fluxo em `prod`.
- Rotacionar a API key antiga exposta durante os testes.
