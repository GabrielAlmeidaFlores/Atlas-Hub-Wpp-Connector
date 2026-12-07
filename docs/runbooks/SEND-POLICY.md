# Runbook — Política de envio

## Visão geral

O worker aplica:

- timing humano com WPM, pausas de digitação e read delay;
- cooldown após sucesso, falha e retry;
- warm-up de conexão;
- quotas por minuto, hora e dia.

A política de warm-up/quota é aplicada no enfileiramento. O worker não bloqueia jobs já enfileirados por quota.

## Flags

```text
SEND_POLICY_ENABLED=false
SEND_POLICY_SHADOW=true
```

- `SEND_POLICY_ENABLED=false`: desliga warm-up e quota.
- `SEND_POLICY_SHADOW=true`: calcula e registra bloqueios sem bloquear.
- Para ativar bloqueios, primeiro valide os logs em shadow e depois defina `SEND_POLICY_ENABLED=true` e `SEND_POLICY_SHADOW=false`.

## Bloqueios esperados

- `WARMUP`: conexão recém-pareada ou recém-reconectada.
- `QUOTA_MINUTE`: limite por minuto.
- `QUOTA_HOUR`: limite por hora.
- `QUOTA_DAY`: rampa diária ou limite diário.

A resposta HTTP é `429` com `retryAfterSeconds`.

## Diagnóstico

1. Verifique o status da conexão.
2. Verifique os logs do `webhook-ingest` e `messages-create` para `reason` e `retryAfterSeconds`.
3. Verifique os itens de state em `SEND_POLICY/quota:*`.
4. Confirme `SEND_POLICY_ENABLED` e `SEND_POLICY_SHADOW` no ambiente.

## Kill switch

Desligue o bloqueio sem remover código:

```text
SEND_POLICY_ENABLED=false
```

Cooldown e timing continuam ativos.

## Backfill

Antes de ativar em um ambiente existente, execute:

```bash
STATE_TABLE_NAME=atlas-hub-wpp-connector-state-dev AWS_REGION=sa-east-1 AWS_PROFILE=default npx tsx scripts/backfill-send-policy.ts
```

O script marca a conexão já pareada como aquecida e é idempotente.

## Reset

Para simular uma conexão nova:

```bash
STATE_TABLE_NAME=atlas-hub-wpp-connector-state-dev AWS_REGION=sa-east-1 AWS_PROFILE=default npx tsx scripts/reset-send-policy.ts
```

O reset limpa os contadores de quota e inicia um novo warm-up. Não execute em PRD sem aprovação.
