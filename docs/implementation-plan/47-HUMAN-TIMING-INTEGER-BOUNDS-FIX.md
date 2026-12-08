# 47 — Correção: limites inteiros no timing humano

**Status:** implementado e validado localmente. Ainda não publicado.
**Repositório:** `project/Atlas-Hub-Wpp-Connector`.
**Escopo:** erro de `crypto.randomInt` durante o cálculo de digitação humana.
**Regra:** toda mudança deve atualizar `CHANGELOG.md` e este diretório de implementation-plan.

## 1. Sintoma

O job `01M9AX1SHPDEW000TKJDNNAXP7` ficou em `RETRYING` com:

```text
The "max" argument must be a safe integer.
Received type number (101127.86567164179)
```

O erro ocorria no worker de PRD antes de qualquer envio.

## 2. Causa raiz

`buildTimingPlan` calcula o tempo de digitação a partir de WPM e quantidade de caracteres:

```text
rawTypingMs = (textLength / charsPerSecond) * 1000
```

Esse valor pode ser fracionário. Em `splitComposingDuration`, o limite superior passado ao `randomInt` era:

```text
maxForPart = remainingMs - (remainingParts - 1) * minComposingSegmentMs
```

Com `remainingMs` fracionário, `maxForPart` também ficava fracionário. O `crypto.randomInt` do Node exige inteiros seguros, então lançava erro em mensagens longas.

O teste existente usava um gerador pseudoaleatório que aceitava `max` fracionário, por isso não reproduzia a falha.

## 3. Correção

- `typingMs` agora é arredondado para baixo com `Math.floor` após o clamp.
- `splitComposingDuration` converte `totalMs` para inteiro antes de dividir.
- O limite superior de cada parte usa `Math.floor`.
- Os segmentos gerados passam a ter durações inteiras.

## 4. Teste de regressão

Adicionado em `backend/src/worker/whatsapp/human-timing.test.ts`:

```text
passes only safe integer bounds to randomInt
```

O teste coleta todos os `min`/`max` recebidos pelo `randomInt` e verifica:

- `Number.isSafeInteger(min)`;
- `Number.isSafeInteger(max)`;
- todas as durações dos segmentos são inteiras.

## 5. Validação

```text
vitest human-timing.test.ts   OK — 5 testes
eslint                        OK
tsc --noEmit                  OK
vitest (suíte completa)       OK — 215 testes / 41 arquivos
prettier --check              OK
```

## 6. Impacto operacional

O job afetado continua em `RETRYING` até o deploy da correção. Depois do deploy, ele deve ser reenfileirado manualmente ou aguardar o próximo retry da fila, conforme a política de retry.

## 7. Rollback

Reverter `backend/src/worker/whatsapp/human-timing.ts` e o teste restaura o comportamento anterior. Como o comportamento anterior falha em mensagens longas em PRD, o rollback não é recomendado sem uma correção equivalente.

## 8. Arquivos afetados

```text
CHANGELOG.md
docs/implementation-plan/README.md
docs/implementation-plan/47-HUMAN-TIMING-INTEGER-BOUNDS-FIX.md
backend/src/worker/whatsapp/human-timing.ts
backend/src/worker/whatsapp/human-timing.test.ts
```
