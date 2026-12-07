# 24 — Decisão: TTL do QR vs timeout do Baileys

## Status

**Decidida: opção B.**

## Contexto

O worker usa dois limites diferentes:

| Constante               | Valor atual | Uso                                                               |
| ----------------------- | ----------- | ----------------------------------------------------------------- |
| `BAILEYS_QR_TIMEOUT_MS` | 60s         | tempo que o Baileys mantém cada QR antes de gerar o próximo       |
| `QR_TTL_MS`             | 60s         | validade do QR no app/API                                         |
| `PAIRING_QR_GRACE_MS`   | 15s         | tolerância após a expiração para considerar o pareamento inválido |

`QR_TTL_MS` foi alinhado a `BAILEYS_QR_TIMEOUT_MS` para que o app nunca considere válido um QR depois da rotação do Baileys. A pequena lacuna visual de “Gerando QR Code” é aceitável e coberta pelo polling do admin.

## Risco considerado

Se as referências antigas do WhatsApp deixarem de ser válidas imediatamente após a rotação do Baileys, o app poderia exibir um QR antigo além da rotação. A opção B elimina esse risco ao alinhar os dois tempos.

## Opções

### A. Manter `QR_TTL_MS = BAILEYS_QR_TIMEOUT_MS + 5s`

Vantagem: evita lacunas de “Gerando QR Code”.

Condição: confirmar que o QR antigo continua válido até o novo ser emitido/processado.

### B. Alinhar `QR_TTL_MS` ao timeout do Baileys

`QR_TTL_MS = BAILEYS_QR_TIMEOUT_MS`.

Vantagem: nunca considera o QR válido depois da rotação.

Desvantagem: pode haver um pequeno intervalo de “Gerando QR Code” até o próximo evento chegar.

### C. Usar TTL ligeiramente menor

`QR_TTL_MS = BAILEYS_QR_TIMEOUT_MS - 5s`.

Vantagem: mais seguro contra QR antigo inválido.

Desvantagem: o admin esconde o QR alguns segundos antes da rotação.

## Validação realizada

Teste local em 2026-12-03:

1. worker iniciado e QR 1 gerado;
2. QR 1 capturado com status `PAIRING`;
3. aguardados 62 segundos;
4. QR 2 capturado com status `PAIRING` e hash diferente do QR 1;
5. rotação confirmada sem erro de estado.

O teste confirma a rotação normal. A opção B não depende da validade da referência antiga, pois o app expira o QR no mesmo limite do Baileys.

## Decisão

Opção **B**: `QR_TTL_MS = BAILEYS_QR_TIMEOUT_MS`.

O app nunca considera válido um QR depois da rotação do Baileys. A eventual lacuna de “Gerando QR Code” é curta e o admin atualiza a cada 3s.

## Arquivos afetados

- `src/shared/core/constants.ts`: `BAILEYS_QR_TIMEOUT_MS`, `QR_TTL_MS`.
- `src/worker/baileys/connection.ts`: `qrTimeout` do socket.
- `src/functions/pairing-worker.ts`: cálculo de `expiresAt`.
