# 01 — Arquitetura

## 1. Visão geral

```text
┌──────────────────┐        ┌──────────────────────┐
│ Atlas Hub /      │        │ Admin Panel          │
│ integrações      │        │ Amplify + Cognito    │
└────────┬─────────┘        └──────────┬───────────┘
         │ API key                     │ JWT Cognito
         v                             v
┌──────────────────────────────────────────────────┐
│ API Gateway                                      │
│  - authorizer de API key                         │
│  - authorizer Cognito                            │
└────────┬──────────────────────────────┬──────────┘
         │                              │
         v                              v
┌──────────────────┐          ┌──────────────────────┐
│ messagesCreate   │          │ admin handlers       │
│ messagesGet      │          │ connection/queue/keys│
│ connectionQr     │          └──────────┬───────────┘
│ connectionStatus │                     │
└────────┬─────────┘                     │
         │                               │
         v                               v
┌──────────────────┐          ┌──────────────────────┐
│ SQS FIFO         │          │ DynamoDB             │
│ outbound.fifo    │          │ jobs / state / keys  │
│ webhook.fifo     │          │ endpoints            │
│ DLQs             │          └──────────────────────┘
└────────┬─────────┘
         │
         v
┌──────────────────┐        ┌──────────────────────┐
│ outboundWorker   │───────>│ Baileys 7.0.0        │
│ Lambda único     │        │ WhatsApp Web         │
└────────┬─────────┘        └──────────────────────┘
         │
         v
┌──────────────────┐
│ pairingWorker    │
│ Lambda assíncrona│
└──────────────────┘
```

## 2. Componentes

### Authorizer

- Um único Lambda authorizer aceita Cognito ID token ou API key `wpp_`.
- Cognito é obrigatório para rotas admin.
- API key é obrigatória para rotas de integração.
- O authorizer injeta `authType`, `userId`, `email`, `groups` e `permission`.

### API pública

- `POST /messages`: cria job e enfileira.
- `GET /messages/{id}`: consulta status.
- `GET /connection/qr`: página HTML com QR.
- `GET /connection/status`: status JSON.

### API admin

- conexão: status, QR autenticado, pareamento e exclusão;
- fila: contagem e jobs do DynamoDB;
- DLQ: contagem e peek read-only;
- jobs: listagem por status e resolução de `UNKNOWN`;
- API keys: listar, criar e revogar;
- auditoria de todas as ações.

### Worker

- acionado por SQS;
- `reservedConcurrency: 1`;
- batch de até 3 mensagens;
- timeout de 15 min;
- conecta no Baileys, processa, desconecta.

### Pairing

- Lambda assíncrona;
- timeout de 15 min;
- mantém socket durante o pareamento;
- grava QR e credenciais no DynamoDB.

### Persistência

- `jobs`: mensagens e status;
- `state`: conexão, auth, locks, pacing, unread;
- `api_keys`: chaves de integração.

### Frontend

- React + Vite + TypeScript;
- AWS Amplify Auth;
- deploy no Amplify Hosting;
- consome a API por `VITE_API_BASE_URL`.

## 3. Fluxo de envio

1. Cliente chama `POST /messages` com API key.
2. Lambda valida o payload.
3. Lambda grava job `QUEUED` no DynamoDB.
4. Lambda publica `messageId` na SQS FIFO.
5. Worker recebe até 3 mensagens.
6. Worker adquire lock, conecta no Baileys e processa.
7. Para cada mensagem:
   - espera `nextAllowedAt`;
   - marca mensagens antigas como lidas;
   - envia presença `composing`;
   - aguarda 10–20s;
   - envia texto;
   - grava `SENT`;
   - atualiza cooldown.
8. Worker deleta da SQS e desconecta.

## 4. Fluxo de pareamento

1. Admin acessa `/admin/connection/qr` autenticado por Cognito.
2. Se não houver sessão válida, API dispara `pairingWorker`.
3. `pairingWorker` conecta no Baileys e recebe QR.
4. QR é salvo em `PAIRING#qr` com TTL de 60s.
5. Página renderiza o QR e atualiza a cada 3s.
6. Usuário escaneia.
7. Evento `connection.update` com `open`.
8. Credenciais já foram salvas em `creds.update`.
9. Status vira `PAIRED`.
10. Página mostra conexão concluída.

## 5. Estados da conexão

| Estado       | Significado                               |
| ------------ | ----------------------------------------- |
| `UNPAIRED`   | nenhuma credencial válida                 |
| `PAIRING`    | pairingWorker ativo                       |
| `PAIRED`     | credenciais salvas e válidas              |
| `CONNECTED`  | socket ativo no momento                   |
| `LOGGED_OUT` | sessão invalidada; requer novo pareamento |

## 6. Estados do job

| Estado       | Significado                                 |
| ------------ | ------------------------------------------- |
| `QUEUED`     | aguardando worker                           |
| `PROCESSING` | worker iniciou o processamento              |
| `SENDING`    | envio iniciado, confirmação pendente        |
| `SENT`       | enviado com sucesso                         |
| `RETRYING`   | falha transitória                           |
| `FAILED`     | falha permanente                            |
| `UNKNOWN`    | envio ambíguo; não reenviar automaticamente |

## 7. Garantias e limitações

- Entrega pelo menos uma vez na fila.
- Reenvio ambíguo é evitado com `SENDING`/`UNKNOWN`.
- Ordem global garantida pela fila FIFO e pelo worker único.
- Conexão não é persistente entre invocações.
- Leitura de mensagens antigas é best-effort.
- Presença online contínua não é garantida.
