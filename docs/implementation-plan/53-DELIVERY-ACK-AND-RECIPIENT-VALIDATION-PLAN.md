# 53 — Plano: entrega real, validação de destinatário e ACK

**Status:** decisões aprovadas em 2026-12-11; implementação registrada em [`54-DELIVERY-ACK-IMPLEMENTATION.md`](./54-DELIVERY-ACK-IMPLEMENTATION.md).
**Repositório:** `project/Atlas-Hub-Wpp-Connector`.
**Escopo:** corrigir a diferença entre “aceito pelo WhatsApp” e “entregue ao destinatário”, validar números e acompanhar ACK.
**Regra:** decisões críticas dependem de aprovação do produto.

## 1. Problema

O Connector hoje marca um job como `SENT` quando o Baileys retorna um `providerMessageId`. Isso acontece antes de existir confirmação de entrega.

Consequências:

- a API e a tela de Jobs dizem `SENT`;
- o grupo recebe “Mensagem enviada com sucesso”;
- o destinatário pode não ter recebido;
- não há como distinguir número inválido, bloqueio, ausência de rede ou falha de entrega.

## 2. Evidência validada em PRD

Teste controlado para `+5515997752074` em 2026-12-11:

```text
messageId: 01M9JNYQQZVRC1A5CG5EC1W8NK
status: SENT
attempts: 1
providerMessageId: 3EB08974C5491D6A4EA81C
```

Não houve erro no worker. O job foi marcado `SENT` imediatamente após o envio. O sistema não possui ACK de entrega nem status `DELIVERED`/`READ`.

Casos reais anteriores:

- Antonio e Jairo: jobs `SENT`, mas Christian informou que não receberam.
- Eugenio e Ednaldo: jobs `SENT`, Christian informou que só Rogério recebeu naquele dia.
- Leonel: job `SENT`, mas o grupo depois disse que ele não recebeu.
- Cristiano e Henrique: jobs `SENT` e receberam.

Conclusão: o `SENT` atual é um **aceite do protocolo**, não uma entrega.

## 3. Causas técnicas

- `backend/src/worker/queue/processor.ts` chama `markSent` logo depois de `executeHumanSend`.
- `backend/src/providers/whatsapp/types.ts` não expõe `onWhatsApp`.
- `backend/src/providers/baileys/provider.ts` escuta `messages.upsert` e `connection.update`, mas não `messages.update`.
- `backend/src/shared/core/constants.ts` não possui status `ACCEPTED`, `DELIVERED`, `READ` ou `INVALID_RECIPIENT`.
- `backend/src/shared/messages/dynamo-job-repository.ts` não possui índice por `providerMessageId`.
- O worker Lambda abre e fecha o socket por batch; ACKs que chegam depois são perdidos.
- `status-grupo-atlas` usa o evento `message.sent` e o texto “Mensagem enviada com sucesso”.
- Não há validação `onWhatsApp` antes do envio.

## 4. Estado desejado

Separar claramente:

```text
QUEUED
→ PROCESSING
→ ACCEPTED        (sendMessage retornou; servidor ainda não confirmou)
→ SERVER_ACK      (servidor confirmou recebimento)
→ DELIVERED       (ACK de entrega)
→ READ            (ACK de leitura, opcional)
```

Falhas:

```text
INVALID_RECIPIENT (onWhatsApp=false)
FAILED            (erro terminal)
DELIVERY_UNKNOWN  (sem ACK após timeout)
```

`SENT` pode continuar existindo como alias legado de `ACCEPTED`, ou ser substituído. Isso é uma decisão de produto.

## 5. Validação de destinatário

Antes de enviar, dentro do worker:

```text
const [result] = await socket.onWhatsApp(jid)
if (!result?.exists) {
  marcar INVALID_RECIPIENT
  disparar webhook message.failed com código INVALID_RECIPIENT
  não chamar sendMessage
}
```

Também usar o JID canônico retornado por `onWhatsApp`.

Essa checagem precisa ocorrer na mesma sessão do worker. Não usar um segundo cliente com as credenciais de PRD — isso pode invalidar o linked device, como já ocorreu.

## 6. ACK de entrega

O Baileys expõe `messages.update` com `WAMessageStatus`:

```text
ERROR = 0
PENDING = 1
SERVER_ACK = 2
DELIVERY_ACK = 3
READ = 4
PLAYED = 5
```

Mapeamento proposto:

| Baileys | Job |
|---|---|
| `PENDING` | `ACCEPTED` |
| `SERVER_ACK` | `SERVER_ACK` |
| `DELIVERY_ACK` | `DELIVERED` |
| `READ` | `READ` |
| `ERROR` | `FAILED` |

Para localizar o job pelo ACK, o evento traz `key.id`, que corresponde ao `providerMessageId`. É necessário:

- GSI `providerMessageId-index` na tabela de jobs, ou
- registro de mapeamento no state: `MESSAGE#<providerMessageId> → messageId`.

A opção mais simples e consultável é o GSI.

## 7. Requisito de socket persistente

ACKs de entrega podem chegar segundos ou minutos depois do envio. Com Lambda abrindo/fechando o socket por batch, a maioria será perdida.

Para ACK confiável, é necessário um worker de vida longa:

- EC2/ECS com socket persistente; ou
- Lambda com janela artificialmente longa, o que não é confiável nem barato.

Sem essa mudança, o projeto pode implementar `onWhatsApp` e melhorar a semântica, mas o ACK continuará parcial.

## 8. Webhooks e grupo

Eventos propostos:

```text
message.accepted
message.delivered
message.read
message.failed
```

O endpoint `status-grupo-atlas` precisa:

- aceitar os novos eventos;
- ter templates com textos distintos;
- ser atualizado no DynamoDB.

Textos propostos:

```text
ACCEPTED: "Mensagem aceita pelo WhatsApp. Aguardando confirmação de entrega."
DELIVERED: "Mensagem entregue ao destinatário."
READ: "Mensagem lida pelo destinatário."
INVALID_RECIPIENT: "Número não está no WhatsApp."
DELIVERY_UNKNOWN: "Mensagem aceita, mas a entrega não foi confirmada."
FAILED: "Falha no envio."
```

## 9. Decisão pendente: notificação no grupo

### Opção A — somente estado final (recomendada)

O grupo recebe uma única mensagem quando houver:

- `DELIVERED`;
- `INVALID_RECIPIENT`;
- `FAILED`;
- `DELIVERY_UNKNOWN` após timeout.

Vantagem: sem mensagens duplicadas e sem “sucesso” prematuro.
Desvantagem: a notificação atrasa até o ACK ou timeout.

### Opção B — aceite + estado final

O grupo recebe duas mensagens:

1. “Mensagem aceita pelo WhatsApp”;
2. “Mensagem entregue” ou “não confirmada”.

Vantagem: feedback imediato.
Desvantagem: ruído e possível confusão.

## 10. Decisão pendente: timeout

Se não houver `DELIVERY_ACK`:

- 10 minutos?
- 30 minutos?
- 60 minutos?

Ao expirar, o job vira `DELIVERY_UNKNOWN` e o grupo recebe o aviso correspondente. Não reenviar automaticamente, para evitar duplicidade.

## 11. Decisão pendente: jobs antigos

Jobs já existentes com `SENT` não têm ACK histórico.

Opções:

- manter `SENT` com a descrição “aceito, sem confirmação”;
- migrar para `ACCEPTED`;
- migrar para `DELIVERY_UNKNOWN` após o timeout.

## 12. UI

### Jobs

Adicionar status/filtros:

```text
ACCEPTED
SERVER_ACK
DELIVERED
READ
INVALID_RECIPIENT
DELIVERY_UNKNOWN
```

Na linha do job, mostrar:

- `providerMessageId`;
- `acceptedAt`;
- `deliveredAt`;
- `readAt`;
- último ACK.

### Dashboard

Adicionar métricas:

- aceitos;
- entregues;
- lidos;
- inválidos;
- não confirmados;
- taxa de entrega.

## 13. Testes

- `onWhatsApp` válido/inválido.
- ACK `SERVER_ACK`, `DELIVERY_ACK`, `READ`, `ERROR`.
- Timeout para `DELIVERY_UNKNOWN`.
- Job localizado por `providerMessageId`.
- Webhook `message.delivered` e `message.failed` com novos códigos.
- Templates do grupo.
- UI com novos status.
- Reprocessamento sem duplicidade.

## 14. Rollout

1. Implementar `onWhatsApp` e `INVALID_RECIPIENT`.
2. Corrigir o texto do grupo e o label da UI.
3. Adicionar ACK e status.
4. Criar GSI por `providerMessageId`.
5. Validar em dev.
6. Validar em PRD com `+5515997752074`.
7. Migrar o worker para socket persistente.

## 15. Riscos

- ACK perdido se o socket fechar antes da confirmação.
- Notificação duplicada se o webhook for disparado em `accepted` e `delivered`.
- Migração de jobs antigos sem ACK.
- Reprocessamento de `DELIVERY_UNKNOWN` pode duplicar mensagem.
- Número inválido pode gerar ruído no grupo se o texto não for claro.

## 16. Perguntas para aprovação

1. Notificação no grupo: **somente estado final** ou **aceite + final**?
2. Timeout de entrega: **10, 30 ou 60 minutos**?
3. Jobs antigos `SENT`: manter como “aceito sem confirmação” ou migrar para `DELIVERY_UNKNOWN`?
4. Vamos implementar agora apenas a camada `onWhatsApp` + semântica, ou já o ACK completo?
5. Para ACK completo, autoriza mover o worker para uma instância de vida longa (EC2/ECS)?
6. `SENT` deve virar `ACCEPTED` na UI ou permanecer como alias legado?

## 17. Arquivos previstos

```text
backend/src/providers/whatsapp/types.ts
backend/src/providers/baileys/provider.ts
backend/src/worker/queue/processor.ts
backend/src/worker/index.ts
backend/src/shared/core/constants.ts
backend/src/shared/messages/types.ts
backend/src/shared/messages/job-repository.ts
backend/src/shared/messages/dynamo-job-repository.ts
backend/src/shared/messages/memory-job-repository.ts
backend/src/shared/webhooks/payload.ts
backend/src/shared/webhooks/service.ts
backend/src/functions/webhook-ingest.ts
backend/serverless.yml
frontend/src/lib/api/types.ts
frontend/src/pages/JobsPage.tsx
frontend/src/components/worker-health/*
docs/implementation-plan/53-DELIVERY-ACK-AND-RECIPIENT-VALIDATION-PLAN.md
CHANGELOG.md
```

## 18. Decisões aprovadas

1. Grupo Atlas recebe **somente o estado final**: `DELIVERED`, `READ`, `INVALID_RECIPIENT`, `FAILED` ou `DELIVERY_UNKNOWN`.
2. Timeout de entrega: **30 minutos**.
3. Jobs antigos `SENT`: permanecem como legado, exibidos como “aceito, sem confirmação”.
4. Escopo aprovado: **ACK completo de uma vez**.
5. Worker persistente: **autorizado avaliar e migrar** para EC2/ECS.
6. Na UI, novos envios usam `ACCEPTED`; `SENT` fica apenas como legado.

A implementação correspondente está em [`54-DELIVERY-ACK-IMPLEMENTATION.md`](./54-DELIVERY-ACK-IMPLEMENTATION.md).
