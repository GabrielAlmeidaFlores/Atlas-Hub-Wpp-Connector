# Runbook — `message.delivered` para `card.move` no board de Leads

## Visão geral

O WPP Connector só considera uma mensagem entregue quando recebe ACK `DELIVERED` (ou `READ` direto). Nesse momento ele emite `message.delivered`; a automação do board de Leads recebe o evento e move o card de **Pendente Contato** para **Contato Feito**.

`ACCEPTED` e `SERVER_ACK` não contam como entrega. `DELIVERY_UNKNOWN` significa ausência de confirmação e pode ser promovido por ACK tardio.

## Configuração do endpoint no Connector

```text
URL: https://<api-board-prd>/automations/<automationId>
Secret/API key: autm_<token da automação>
Evento: message.delivered
includeRecipient: true
includeText: false
```

Enviar a mensagem com `metadata.cardId`:

```json
{
  "to": "+5515997752074",
  "text": "Olá...",
  "metadata": { "cardId": "<cardId-no-board-prd>" }
}
```

Via endpoint `/hooks/{slug}`, configurar `mapping.metadataPath` com raiz `body.` (ex.: `body.metadata`).

## Configuração da automação no board de PRD

```text
Ação: card.move
Idempotência: bodyPath = deliveryId
Mapeamentos:
  cardId   ← body.message.metadata.cardId   (obrigatório)
  columnId ← fixed <columnId da coluna "Contato Feito" em PRD>
```

O card precisa existir na coluna "Pendente Contato" antes do envio. O board automation não procura card por telefone.

## Diagnóstico

- Card não moveu e job em `ACCEPTED`/`SERVER_ACK`: ACK de entrega ainda não chegou.
- Job em `DELIVERY_UNKNOWN`: aguardando confirmação; se o ACK chegar depois, o job é promovido e o card move.
- Webhook com `400 VALIDATION_ERROR`: verificar `metadata.cardId` e `columnId`.
- Webhook com `404 CARD_NOT_FOUND`: card inexistente/arquivado ou movido antes do envio.
- Webhook com `403`: token `autm_` inválido/rotacionado, automação desativada ou board arquivado.
- Webhook com `409 IDEMPOTENCY_KEY_REUSED`: mesmo `deliveryId` com payload divergente; investigar versão do payload.
- Item de outbox pendente/`FAILED`: consultar `StateTable` com `pk=WEBHOOK_OUTBOX`; verificar alarme `WebhookOutboxReconcilerErrorsAlarm` e logs do `webhookOutboxReconciler`.

## Métricas e logs

- Logs estruturados: `outbox_published`, `outbox_failed`, `outbox_reconciler_error`, `DELIVERY_UNKNOWN_MARKED`.
- Não registrar telefone completo, texto completo, `metadata` sensível ou token.
- Acompanhar taxa de `DELIVERED`/`READ` sobre `ACCEPTED`, tempo até confirmação e itens de outbox pendentes.

## Webhook genérico de mensagem recebida (`message.received`)

O Connector também emite `message.received` para mensagens individuais recebidas (`fromMe=false`, chat `@s.whatsapp.net`). O evento é abstrato: o destino decide a ação pelo mapeamento do board/integração.

```text
Evento no endpoint: message.received
Roteamento: último endpoint que enviou mensagem para o contato via /hooks/{slug}
Payload (message): messageId, providerMessageId, status=RECEIVED, direction=inbound,
                   from, fromJid, messageType, receivedAt, textPreview e text (se includeText=true)
```

- Mensagens de grupo, status, broadcast, `fromMe=true` e contatos sem rota salva são ignoradas.
- Deduplicação por `providerMessageId` no `StateTable` (`INBOUND_MESSAGE_DEDUPE`, TTL 30 dias).
- O envio usa o mesmo outbox durável e idempotência por `deliveryId`.
- Para receber inbound de um contato, o endpoint precisa ter sido usado em um envio outbound via `/hooks/{slug}` (`INBOUND_CONTACT_ROUTE`, TTL 180 dias).

## Pré-requisitos e limitações

- Daemon local persistente é a fonte confiável para capturar `messages.update`/`message-receipt.update`; mantenha-o online e monitorado.
- Sem ACK de entrega não há confirmação; o card permanece em "Pendente Contato".
- IDs de coluna, tokens e URLs de PRD são distintos de dev.
