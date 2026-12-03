# 04 — Worker Baileys e pareamento

## 1. Versão e dependências

- `@whiskeysockets/baileys@7.0.0` com versão exata.
- Node.js 20 no runtime (`nodejs20.x` no `serverless.yml`); Node.js 22+ no ambiente local.
- `qrcode` para renderizar o QR no admin.
- AWS SDK v3 para SQS, DynamoDB e Lambda.
- pino com nível `silent` ou redaction para logs do Baileys.

Não atualizar o Baileys automaticamente. Toda atualização exige teste manual de conexão, envio e leitura.

## 2. Worker Lambda

| Configuração            | Valor                     |
| ----------------------- | ------------------------- |
| Timeout                 | 900s                      |
| Memória                 | 1024 MB                   |
| Reserved concurrency    | 1                         |
| Batch SQS               | 3                         |
| Partial batch response  | habilitado                |
| Visibility timeout      | 960s                      |
| Provisioned concurrency | não usar na primeira fase |

Fluxo:

1. Adquire `LOCK#worker`.
2. Verifica status da conexão.
3. Se não estiver `PAIRED`/`CONNECTED`, retorna os itens como falha, sem deletar.
4. Adquire `LOCK#socket`.
5. Conecta no Baileys.
6. Processa até 3 mensagens.
7. Antes de cada envio, relê `CONNECTION#status`; se não for `PAIRED`/`CONNECTED`, aborta o lote.
8. Respeita `nextAllowedAt` antes de cada envio.
9. Atualiza status no DynamoDB.
10. Deleta da SQS.
11. Desconecta e libera os locks.

### Política quando não pareado

- `POST /messages` retorna `409` se o status não for `PAIRED`/`CONNECTED`.
- Se uma mensagem já estiver na fila e o worker estiver sem pareamento:
  - não deletar;
  - retornar `batchItemFailures`;
  - a SQS reentrega;
  - `maxReceiveCount: 20` evita DLQ indevida;
  - alarme `outbound-stuck` dispara se a fila ficar parada.
- Pairing e worker nunca mantêm socket ao mesmo tempo por causa do `LOCK#socket`.

## 3. Auth state no DynamoDB

Implementar `createDynamoDbAuthState(stateRepository)` compatível com a interface do Baileys:

```ts
interface AuthState {
  creds: AuthenticationCreds;
  keys: SignalKeyStore;
}
```

Requisitos:

- usar `BufferJSON.replacer`/`BufferJSON.reviver`;
- suportar `lid-mapping`, `device-list`, `tctoken`;
- suportar chaves genéricas do Signal;
- gravar `creds` em `AUTH#creds`;
- gravar chaves em `AUTH#key#<type>#<id>`;
- salvar em `creds.update`;
- implementar `keys.get(type, ids)` com `BatchGetItem`/`GetItem`;
- implementar `keys.set(data)` com `BatchWriteItem` e tratamento de `UnprocessedItems`;
- implementar `keys.clear?` se a interface exigir;
- nunca logar valores;
- falha de escrita deve propagar e interromper o envio.

## 4. Conexão

- `makeWASocket({ auth: state, printQRInTerminal: false })`.
- `markOnlineOnConnect: false`.
- `syncFullHistory: false`.
- `browser: ['Atlas Hub Connector', 'Chrome', '1.0.0']`.
- `defaultQueryTimeoutMs`: 60s.
- `connectTimeoutMs`: 60s.
- `keepAliveIntervalMs`: 30s.
- Registrar `connection.update`, `creds.update`, `messages.upsert` e `messaging-history.set`.
- Reconectar em quedas transitórias com backoff exponencial: 2s, 4s, 8s, 16s, 30s (máximo 5 tentativas por invocação).
- Em `loggedOut`, marcar `LOGGED_OUT` e encerrar.
- Em `open`, marcar `CONNECTED` e atualizar `lastConnectedAt`.
- Ao final da invocação, marcar `PAIRED` (sessão válida) e limpar heartbeat de conexão.

## 5. Comportamento humano

Constantes:

```text
HUMAN_TYPING_MIN_MS=10000
HUMAN_TYPING_MAX_MS=20000
HUMAN_COOLDOWN_MIN_MS=90000
HUMAN_COOLDOWN_MAX_MS=110000
PRESENCE_REFRESH_MS=8000
READ_DELAY_MIN_MS=1500
READ_DELAY_MAX_MS=4000
MESSAGE_SYNC_WINDOW_MS=3000
MAX_UNREAD_KEYS_PER_CHAT=50
```

Sequência:

1. `sendPresenceUpdate('available', jid)`.
2. Escutar `messages.upsert`/`messaging-history.set` por `MESSAGE_SYNC_WINDOW_MS`.
3. Coletar até `MAX_UNREAD_KEYS_PER_CHAT` chaves não lidas do JID.
4. `readMessages(keys)`.
5. Aguardar 1,5–4s.
6. `sendPresenceUpdate('composing', jid)`.
7. Aguardar 10–20s, renovando `composing` a cada ~8s.
8. `sendPresenceUpdate('paused', jid)`.
9. `sendMessage(jid, { text })`.
10. Atualizar status `SENT`.
11. Gravar cooldown de 90–110s.

A presença expira em ~10s; a renovação é obrigatória. Nenhuma etapa deve lançar erro fatal por falha de presença/leitura; apenas o envio é crítico.

## 6. Leitura de mensagens antigas

Com Lambda, a leitura é best-effort:

- ao conectar, escutar `messages.upsert` e `messaging-history.set`;
- armazenar chaves não lidas em `UNREAD#<jid>` com TTL de 7 dias;
- remover chaves após `readMessages` bem-sucedido;
- limitar a quantidade por chat;
- não persistir conteúdo de mensagens recebidas;
- se não houver chaves disponíveis, seguir o envio normalmente.

## 7. Cooldown

- Persistido em `PACING#outbound` como `{ nextAllowedAt, updatedAt }`.
- Sobrevive a restart e a novas invocações.
- Valor aleatório entre 90s e 110s usando `crypto.randomInt`.
- O worker espera até `nextAllowedAt` antes de processar a próxima mensagem.
- Se `nextAllowedAt` estiver no passado ou ausente, processar imediatamente.
- O cooldown é atualizado somente após envio bem-sucedido ou falha permanente.

## 8. Pairing Lambda

| Configuração         | Valor                |
| -------------------- | -------------------- |
| Timeout              | 900s                 |
| Memória              | 1024 MB              |
| Reserved concurrency | 1                    |
| Invocação            | assíncrona (`Event`) |
| Payload              | `{ "stage": "dev" }` |

Fluxo:

1. Adquire `LOCK#pairing`.
2. Adquire `LOCK#socket`.
3. Define status `PAIRING`.
4. Carrega auth state.
5. Cria socket.
6. Em `qr`, salva `PAIRING#qr` com TTL de 60s.
7. Em `creds.update`, salva credenciais.
8. Em `open`, aguarda `saveCreds`, define `PAIRED`, salva `lastConnectedAt`, limpa QR e encerra.
9. Em `loggedOut`, define `LOGGED_OUT`, limpa QR e libera locks.
10. Em timeout, limpa QR, define `UNPAIRED`, libera locks e registra log.

Invocação:

- `GET /admin/connection/qr` e `POST /admin/connection/pair` invocam `pairingWorker` via `LambdaClient.invoke` com `InvocationType: 'Event'`.
- A Lambda admin precisa de `lambda:InvokeFunction` apenas no ARN do pairing.
- Se `LOCK#pairing` estiver ativo, não invocar novamente.

## 9. QR

- O admin autenticado lê o QR por `GET /admin/connection/qr`.
- O endpoint público opcional é `GET /connection/qr?token=...`.
- O QR é renderizado pela API com `qrcode`.
- A página atualiza automaticamente a cada 3s.
- O QR nunca é logado.
- O QR expira em 60s.
- Se expirar, o pairingWorker gera outro enquanto estiver ativo.
- Se o pairingWorker encerrar por timeout, o próximo acesso gera um novo.

## 10. Falhas e retries

| Falha                      | Ação                                          |
| -------------------------- | --------------------------------------------- |
| Erro transitório de rede   | `RETRYING`, retry pela SQS                    |
| Número inválido            | `FAILED`, deletar da fila                     |
| Texto inválido             | `FAILED`, deletar da fila                     |
| `loggedOut`                | parar worker, `LOGGED_OUT`, alertar           |
| Timeout do Lambda          | mensagens não processadas voltam para a fila  |
| `SENDING` sem confirmação  | `UNKNOWN`, sem reenvio automático             |
| Após `maxReceiveCount`     | DLQ + alarme                                  |
| Falha ao salvar auth state | abortar envio e reportar erro                 |
| Bundle do Baileys > limite | externalizar Baileys e empacotar node_modules |

## 11. Limitações aceitas

- Sem socket permanente.
- Sem presença online 24/7.
- Sem leitura em tempo real garantida.
- Conexão reestabelecida a cada invocação.
- Maior risco de banimento.
- Não é possível garantir comportamento 100% humano.
