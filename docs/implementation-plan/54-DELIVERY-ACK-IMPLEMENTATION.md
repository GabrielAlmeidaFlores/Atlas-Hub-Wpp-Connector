# 54 — Implementação: entrega real, validação de destinatário e ACK

**Status:** código implementado e testado localmente em 2026-12-11. Deploy e validação em PRD pendentes de autorização.
**Repositório:** `project/Atlas-Hub-Wpp-Connector`.
**Base:** plano [`53-DELIVERY-ACK-AND-RECIPIENT-VALIDATION-PLAN.md`](./53-DELIVERY-ACK-AND-RECIPIENT-VALIDATION-PLAN.md).
**Regra:** nenhum commit, push ou deploy foi executado.

## 1. Decisões aplicadas

- Grupo Atlas recebe somente o estado final.
- Timeout de entrega de 30 minutos.
- Jobs antigos `SENT` permanecem como legado.
- `SENT` deixa de ser emitido para novos envios; o fluxo novo usa `ACCEPTED`.
- ACK completo implementado, incluindo listener persistente e worker daemon.

## 2. Novos status

```text
QUEUED
PROCESSING
SENDING
ACCEPTED        envio aceito pelo protocolo; aguardando ACK
SERVER_ACK      servidor do WhatsApp confirmou recebimento
DELIVERED       ACK de entrega ao destinatário
READ            ACK de leitura
INVALID_RECIPIENT
DELIVERY_UNKNOWN
FAILED
SENT            legado; aceito sem confirmação
UNKNOWN
```

Regras:

- `ACCEPTED` é gravado logo após `sendMessage` retornar `providerMessageId` e limpa erros de tentativas anteriores.
- Mensagens para grupos (`@g.us`) usam o status legado `SENT`, pois o WhatsApp não emite ACK de entrega individual para grupos e elas não entram no timeout de 30 minutos.
- Jobs de grupo que já estavam em `ACCEPTED` são reclassificados para `SENT` pelo worker de timeout, sem disparar webhook de falha.
- As transições de ACK usam o status atual do job como condição no DynamoDB, não a ausência de `errorCode`.
- ACKs só avançam o status; um ACK atrasado nunca regride `DELIVERED` ou `READ`.
- `ERROR` do WhatsApp marca `FAILED` com código `DELIVERY_FAILED`.
- `onWhatsApp` falso marca `INVALID_RECIPIENT` sem chamar `sendMessage`.
- Após 30 minutos sem ACK, o job vira `DELIVERY_UNKNOWN`.

## 3. Validação de destinatário

`executeHumanSend` consulta `checkRecipient(jid)` antes de presença, leitura e digitação.

- A checagem só roda para JIDs individuais `@s.whatsapp.net`; grupos e LIDs são ignorados.
- Resultado `NOT_FOUND` lança `InvalidRecipientError`, grava `INVALID_RECIPIENT` e dispara `message.failed`.
- Resultado `UNKNOWN` (falha transitória do USync) lança `RecipientCheckUnavailableError` e o job segue para retry, em vez de ser marcado inválido.
- O envio usa o JID canônico retornado por `onWhatsApp`, quando existir.
- Nenhuma mensagem é enviada em caso de número inválido.
- A checagem acontece na mesma sessão Baileys do worker.

## 4. ACK

O provider Baileys passou a escutar `messages.update` e mapear:

| Baileys | Job |
|---|---|
| `PENDING` | `ACCEPTED` (ignorado se já avançou) |
| `SERVER_ACK` | `SERVER_ACK` |
| `DELIVERY_ACK` | `DELIVERED` |
| `READ` / `PLAYED` | `READ` |
| `ERROR` | `FAILED` |

O job é localizado por `providerMessageId` usando o novo GSI `providerMessageId-index`.

Como o ACK pode chegar antes da gravação de `ACCEPTED` ou antes da propagação do GSI, o processor registra o `providerMessageId` em um mapa temporário de envios recentes. A busca tenta novamente por até 5 segundos apenas para esses envios; ACKs de mensagens que não saíram pelo Connector são descartados após uma única consulta.

As transições de ACK usam condições no DynamoDB para não regredir status: `DELIVERED` não sobrescreve `READ`, `READ` não sobrescreve erro e `DELIVERY_UNKNOWN` não sobrescreve entrega já confirmada.

Webhooks emitidos:

```text
message.accepted
message.delivered
message.read
message.failed
```

`message.sent` continua aceito no schema por compatibilidade, mas não é mais emitido pelo worker.

## 5. Worker persistente

O Lambda abre e fecha o socket por batch; ACKs que chegam depois do fechamento são perdidos. Para manter o socket aberto foi criado:

- `src/worker/daemon.ts`: loop de fila com socket persistente e listener de ACK.
- `src/worker/daemon-main.ts`: entrada executável com SIGTERM/SIGINT.
- `npm run worker:daemon`: executa via `tsx`.
- `Dockerfile.worker`: imagem multi-stage que empacota o daemon com esbuild para ECS/EC2.

O daemon:

- adquire o lock `LOCK/worker` e renova a cada metade do TTL;
- registra heartbeat a cada 30 segundos;
- lê a fila FIFO com long polling;
- processa um job por vez;
- mantém `messages.update` ativo durante toda a execução;
- encerra socket, salva credenciais e libera o lock em SIGTERM/SIGINT;
- libera o lock e fecha o socket mesmo se a conexão inicial falhar.

Enquanto o daemon roda, o Lambda pode continuar publicado. Um supervisor agendado a cada minuto lê o lock: se o dono é um daemon com lock válido, desabilita o event source SQS do `outboundWorker`; quando o lock expira ou pertence ao Lambda, reabilita.

Se o Lambda for invocado durante a janela de transição, ele espera 60 s e devolve as mensagens como falha, sem descartá-las.

O daemon é portátil. Pode rodar no PC, em EC2 ou em ECS/Fargate com o mesmo código, mudando apenas variáveis de ambiente e credenciais. O runbook está em `docs/runbooks/LOCAL-WORKER.md`.

O owner do lock do daemon é único por processo. Isso impede que um daemon antigo, retomado depois do TTL, sobrescreva o lock adquirido pelo Lambda.

Para produção, a recomendação é desabilitar o evento SQS do `outboundWorker` apenas se o daemon for a única forma de execução. No modelo híbrido PC + Lambda, o evento SQS permanece habilitado e o lock decide quem processa.

## 6. Timeout

Nova função `deliveryTimeoutWorker`, agendada a cada 5 minutos:

1. consulta jobs `ACCEPTED` e `SERVER_ACK` com `updatedAt` anterior a 30 minutos;
2. marca `DELIVERY_UNKNOWN` com código `DELIVERY_UNKNOWN`;
3. dispara `message.failed` para o endpoint.

A consulta usa paginação por cursor no índice `status-updatedAt-index`.

## 7. Webhooks e textos

Textos por evento:

```text
message.accepted   Mensagem aceita pelo WhatsApp; aguardando confirmação de entrega
message.delivered  Mensagem entregue ao destinatário
message.read       Mensagem lida pelo destinatário
message.failed     Falha no envio
                   Número não está no WhatsApp (INVALID_RECIPIENT)
                   Mensagem aceita, mas a entrega não foi confirmada (DELIVERY_UNKNOWN)
```

O payload passou a incluir `acceptedAt`, `deliveredAt` e `readAt`. O `textPreview` é gravado no job na criação, usado nos webhooks de entrega/leitura e removido quando o job atinge `DELIVERED`, `READ`, `FAILED` de entrega ou `DELIVERY_UNKNOWN`.

O admin de endpoints agora oferece `message.accepted`, `message.delivered`, `message.read`, `message.sent (legado)` e `message.failed`. O padrão para novos webhooks é `message.delivered` + `message.failed`.

## 8. UI de Jobs

- Novos filtros: `ACCEPTED`, `SERVER_ACK`, `DELIVERED`, `READ`, `INVALID_RECIPIENT`, `DELIVERY_UNKNOWN`.
- `SENT` aparece como `SENT (legado)`.
- Cada job exibe `acceptedAt`, `deliveredAt`, `readAt` e o erro quando houver.
- Resolução manual de `UNKNOWN` grava `ACCEPTED`, não `SENT`.

## 9. Infra

`serverless.yml`:

- GSI `providerMessageId-index` na tabela de jobs.
- Função `deliveryTimeoutWorker` com schedule `rate(5 minutes)`.
- Role `DeliveryTimeoutWorkerLambdaRole`.

## 10. Testes locais

Cobertura adicionada:

- ACK de entrega e leitura.
- ACK atrasado não regride status.
- ACK de erro marca `FAILED`.
- ACK de `providerMessageId` desconhecido é ignorado.
- Número inválido marca `INVALID_RECIPIENT` sem enviar.
- Timeout de 30 minutos marca `DELIVERY_UNKNOWN`.

Resultado local:

```text
backend: 46 arquivos, 242 testes
frontend: 13 testes
typecheck: backend e frontend
lint: backend e frontend
```

## 11. Migração e deploy

Ordem recomendada, ainda dependente de autorização:

1. Deploy do backend com GSI, status, ACK e timeout.
2. Deploy do frontend.
3. Atualizar o endpoint `status-grupo-atlas` em PRD para ouvir `message.delivered` + `message.failed`.
4. Validar o fluxo Lambda com `15997752074`; o ACK pode chegar apenas dentro dos 5 segundos de drenagem.
5. Publicar o daemon em EC2/ECS usando a mesma tabela e fila.
6. Desabilitar o evento SQS do `outboundWorker` e manter apenas o daemon para ACK confiável.
7. Repetir o teste controlado em PRD e confirmar `DELIVERED`.

Sem o daemon, o sistema deixa de mostrar “sucesso” prematuro e passa a fechar em `DELIVERY_UNKNOWN`, mas o ACK pode ser perdido. O daemon é o que garante entrega confirmada.

## 12. Pendências

- Criar imagem Docker do daemon e definir serviço ECS/EC2.
- Atualizar o endpoint do grupo em PRD após o deploy.
- Validar `DELIVERED` e `READ` com o número `15997752074`.
- Decidir se `message.accepted` será usado por algum consumidor além do grupo.
