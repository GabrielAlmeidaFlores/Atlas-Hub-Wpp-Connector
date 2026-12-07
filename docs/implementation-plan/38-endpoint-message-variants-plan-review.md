# 38 — Revisão do plano 37 (variantes de mensagem)

## 1. Escopo

- Plano revisado: `docs/implementation-plan/37-ENDPOINT-MESSAGE-VARIANTS-PLAN.md`.
- Repositório: `project/Atlas-Hub-Wpp-Connector`, branch `master`.
- Método: inspeção estática read-only.
- Limitação: não houve execução de testes ou deploy.

## 2. Resultado

**REJECTED** — há um achado High de semântica de seleção e alguns Medium de completude.

## 3. Achados

### H1 — Fallback do `time_window` compete com variantes agendadas

**Evidência**

- O plano diz em 6.3: “Variante sem `schedule` é elegível em qualquer horário (útil como fallback).”
- Em 6.2: `time_window` filtra por `schedule` e sorteia entre as elegíveis; sem elegível, usa fallback.
- Se o fallback não tem `schedule`, ele é incluído no pool normal e pode ser sorteado mesmo quando uma variante agendada casa.

**Impacto**

O fallback deixa de ser fallback. Em uma janela da manhã, por exemplo, a variante de fallback pode ser escolhida com peso 1, reduzindo a proporção esperada da variante da manhã. A distribuição fica incorreta e o comportamento não é o documentado.

**Remediação**

Definir em 6.2/6.3:

1. Pool normal do `time_window` = variantes `enabled` **com `schedule` que casa**.
2. Fallback é usado **somente** quando o pool normal está vazio.
3. Variante sem `schedule` não entra no pool normal do `time_window`; ela só pode ser fallback.
4. Adicionar teste: janela da manhã com fallback sem schedule → nunca escolhe fallback enquanto a variante da manhã casar.

Bloqueante: sim.

### M1 — `JobsPage` não está no inventário/tarefas

**Evidência**

- O plano diz em T5 “Admin jobs mostra a variante”.
- O inventário lista `admin/src/lib/api/types.ts` e `EndpointsPage.tsx`, mas não `admin/src/pages/JobsPage.tsx`.
- `JobsPage.tsx` renderiza `job.textPreview` e precisará exibir `variantId`/`strategy`.

**Remediação**

Adicionar `admin/src/pages/JobsPage.tsx` ao inventário e à T5, e `JobView` ao `admin/src/lib/api/types.ts` com `variantId?`, `strategy?` e `endpointId?`.

### M2 — Testes existentes que mudam não estão listados

**Evidência**

- `EndpointService.map` é síncrono em `src/shared/endpoints/service.ts:146`.
- Chamadas: `src/functions/webhook-ingest.ts:217`, `src/functions/admin-endpoints.ts:230`.
- Testes existentes: `src/shared/endpoints/endpoints.test.ts`, `src/functions/webhook-ingest.test.ts`, `src/functions/admin-endpoints.test.ts`.
- `memory-job-repository` constrói o job explicitamente; `src/shared/messages/memory-job-repository.test.ts` pode precisar de ajuste.

**Remediação**

Listar esses arquivos no inventário e nas tarefas T4/T5. Verificar se `map` é usado em testes com `await`.

### M3 — `EndpointsPage.edit` assume `mapping.text` string

**Evidência**

- `admin/src/pages/EndpointsPage.tsx:130` faz `text: endpoint.mapping.text`.
- Com `mapping.text` opcional, o TypeScript acusa erro e o formulário pode receber `undefined`.

**Remediação**

No editor, usar `endpoint.mapping.text ?? ''` e derivar o modo (`text` vs `variants`) de `endpoint.mapping.variants`.

### M4 — `map` assíncrono: call sites e testes precisam ser explícitos

**Evidência**

- `EndpointService.map` é síncrono hoje.
- O plano menciona async em RNF5/T4, mas não enumera todos os call sites/testes.

**Remediação**

Explicitar em T4/T8:

- `await` em `webhook-ingest`;
- `await` em `admin-endpoints` no `ROUTE_TEST`;
- ajustar `endpoints.test.ts`, `webhook-ingest.test.ts`, `admin-endpoints.test.ts`.

### M5 — Rodízio e idempotência

**Evidência**

- A seleção acontece antes de `enqueueMessage`.
- Uma requisição duplicada por idempotência ainda incrementa o contador de rodízio.

**Remediação**

Documentar que duplicatas podem consumir um slot (já mencionado) e adicionar teste de que o job retornado mantém a variante original. Alternativa futura: checar idempotência antes da seleção.

### M6 — Teste dry-run com `now` simulado

**Evidência**

- O plano adiciona `now?` ao `endpointTestSchema`, mas não detalha o campo no modal do admin.

**Remediação**

Adicionar ao modal de teste um campo opcional “Simular horário” (ISO) e exibir `variantId`/`strategy`.

### L1 — Geração de `variantId`

Não está especificado como o admin gera o ID. Definir `crypto.randomUUID()` no cliente (ou geração no backend) e validar o padrão.

### L2 — DST

`Intl.DateTimeFormat` com timezone IANA cobre DST, mas adicionar um teste de horário com timezone e data próximas de transição.

## 4. Verificação de repositório

| Afirmação                                      | Resultado                                  |
| ---------------------------------------------- | ------------------------------------------ |
| `EndpointService.map` síncrono                 | Verificado em `service.ts:146`             |
| `map` chamado no webhook                       | Verificado em `webhook-ingest.ts:217`      |
| `map` chamado no teste admin                   | Verificado em `admin-endpoints.ts:230`     |
| `mapping.text` usado no mapper/admin           | Verificado                                 |
| `EndpointMapping` no admin exige `text`        | Verificado em `admin/src/lib/api/types.ts` |
| `EndpointsPage.edit` usa `mapping.text` direto | Verificado                                 |
| `JobsPage` renderiza `textPreview`             | Verificado                                 |
| Job schema `.loose()`                          | Verificado                                 |
| `buildJobItem` explícito                       | Verificado                                 |
| `MemoryJobRepository` constrói job explícito   | Verificado                                 |
| `incrementCounter` atômico                     | Verificado                                 |
| Sem nova tabela/Lambda necessária              | Verificado                                 |

## 5. Cobertura de requisitos

| Requisito | Status                                |
| --------- | ------------------------------------- |
| RF1–RF6   | Coberto                               |
| RF7–RF14  | Parcial: H1 afeta RF11; M1 afeta RF14 |
| RF15      | Coberto, mas M6 pede detalhe          |
| RF16      | Coberto                               |
| RF17      | Coberto                               |
| RNF1–RNF7 | Coberto, com M2/M4 em testes          |

## 6. Correções obrigatórias

1. H1: corrigir a semântica do fallback no `time_window`.
2. M1: incluir `JobsPage.tsx`/`JobView`.
3. M2: listar testes existentes afetados.
4. M3: tratar `mapping.text` opcional no editor.
5. M4: enumerar `await`/call sites do `map`.
6. M5: documentar/testar rodízio com idempotência.
7. M6: detalhar `now` no dry-run.

## 7. Recomendações não bloqueantes

- Definir geração de `variantId`.
- Testar DST.
- Considerar `recipient_hash` futuramente.

## 8. Prontidão

**REJECTED** até a correção de H1 e dos Mediums M1–M6. Re-revisar depois.

Próximo passo: corrigir o plano 37 e executar re-revisão.
