# 30 — Auditoria de conformidade com Baileys

## 1. Referências

- Connecting: `docs/socket/connecting.md`
- Configuration: `docs/socket/configuration.md`
- Presence and Receipts: `docs/socket/presence-receipts.md`
- Handling Messages: `docs/socket/handling-messages.md`

## 2. Conexão

- Auth state próprio em DynamoDB, sem `useMultiFileAuthState`.
- `creds.update` persistido pelo adaptador.
- `connection.update` tratado no worker.
- `515 — restart required` cria um novo socket com as credenciais salvas.
- O status `PAIRED` é gravado apenas no evento `connection: open`.
- Eventos de sockets antigos e eventos após a conclusão são ignorados.
- `waitForOpen()` espera `connection: open`, não apenas o WebSocket.
- `markOnlineOnConnect: false` para simular comportamento humano.
- `syncFullHistory: false`; o sync de histórico não é desabilitado por completo para preservar mapeamentos LID.
- Logger dedicado do Baileys em nível `warn`.
- `getMessage` implementado retornando `undefined`, pois o conector não armazena mensagens recebidas.

## 3. QR Code

- QR recebido por `connection.update`.
- Cada QR novo atualiza o estado com TTL de 60s, alinhado ao `qrTimeout` do Baileys.
- QR antigo é removido ao concluir o pareamento.
- QR nunca é logado.
- Página pública e admin renovam a leitura do QR a cada 3s.

## 4. Presença e leitura

- `available` enviado como presença de socket, sem JID.
- `composing` e `paused` enviados por chat, com JID.
- `composing` é renovado durante o tempo de digitação.
- Mensagens não lidas são marcadas com `readMessages` usando as chaves do chat de destino.
- O listener de `messages.upsert` é registrado antes de `waitForOpen()` para capturar mensagens offline.

## 5. Envio

- O worker espera a conexão abrir.
- O envio ocorre após leitura, atraso de leitura, digitação e `paused`.
- `sendMessage` usa o JID E.164 convertido para `@s.whatsapp.net`.
- Grupos não são suportados pelo contrato atual; `cachedGroupMetadata` não é necessário.

## 6. Limitações conhecidas

- `getMessage` não recupera mensagens antigas, então retry receipts e descriptografia de votos de enquete não são suportados.
- O tracker de não lidas é por invocação do worker; mensagens recebidas fora da janela de conexão não são persistidas.
- O envio é para contatos individuais.

## 7. Validação

| Verificação                | Resultado  |
| -------------------------- | ---------- |
| `npm run format:check`     | Passou     |
| `npm run lint`             | Passou     |
| `npm run build`            | Passou     |
| `npm test`                 | 108 testes |
| `npm run test:integration` | 7 testes   |
| `npm run package:dev`      | Passou     |
| `npm run package:prod`     | Passou     |

Envio real com credenciais persistidas validado para JID por telefone e por LID.
