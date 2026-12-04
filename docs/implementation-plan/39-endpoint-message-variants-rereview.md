# 39 — Re-revisão do plano 37 (variantes de mensagem)

> **Nota posterior:** `src/functions/admin-endpoints.test.ts` não existia no
> repositório. A análise de impacto 40 corrigiu o plano 37 (Revisão 3) para
> tratá-lo como arquivo novo.

## 1. Escopo

- Plano revisado: `docs/implementation-plan/37-endpoint-message-variants-plan.md` (Revisão 2).
- Revisão anterior: `docs/implementation-plan/38-endpoint-message-variants-plan-review.md`.
- Repositório: `project/Atlas-Hub-Wpp-Connector`, branch `master`.
- Método: verificação estática read-only.

## 2. Resultado

**APPROVED — READY FOR IMPLEMENTATION**

Os achados H1 e M1–M6 foram corrigidos no plano. Os Low também foram endereçados. Não restam bloqueios.

## 3. Status dos achados

| ID                                        | Status      | Evidência da correção                                                                                                  |
| ----------------------------------------- | ----------- | ---------------------------------------------------------------------------------------------------------------------- |
| H1 — fallback competindo no `time_window` | **Fechado** | 6.2/6.3 definem pool normal apenas com variantes agendadas que casam; fallback só quando o pool está vazio             |
| M1 — `JobsPage` ausente                   | **Fechado** | `admin/src/pages/JobsPage.tsx` e `JobView` adicionados ao inventário e à T5                                            |
| M2 — testes existentes não listados       | **Fechado** | `endpoints.test.ts`, `webhook-ingest.test.ts`, `admin-endpoints.test.ts` e `memory-job-repository.test.ts` adicionados |
| M3 — `mapping.text` opcional no editor    | **Fechado** | T6 exige `endpoint.mapping.text ?? ''` e modo derivado de `variants`                                                   |
| M4 — `await` do `map`                     | **Fechado** | T4 enumera `webhook-ingest`, `admin-endpoints` e testes                                                                |
| M5 — rodízio + idempotência               | **Fechado** | T5 documenta o slot consumido e exige teste de duplicata                                                               |
| M6 — `now` no dry-run                     | **Fechado** | T6 adiciona “Simular horário” e resultado com `variantId`/`strategy`                                                   |
| L1 — geração de `variantId`               | **Fechado** | T6 usa `crypto.randomUUID()`                                                                                           |
| L2 — DST                                  | **Fechado** | Teste de timezone/DST adicionado                                                                                       |

## 4. Consistência interna

- `time_window` não inclui variantes sem schedule no pool normal.
- `fallbackVariantId` só é usado quando nenhuma variante agendada casa.
- `random`, `weighted` e `round_robin` continuam considerando todas as variantes enabled.
- `text` legado permanece funcionando.
- `map` assíncrono tem call sites e testes explícitos.
- O job guarda a variante; duplicata mantém a variante original.
- Sem nova tabela, Lambda ou IAM.

## 5. Condições não bloqueantes

1. Validar o contador de rodízio no Dynamo local durante a implementação.
2. Adicionar teste de DST com uma data real de transição.
3. Verificar no admin que o modal com variantes continua rolável em telas pequenas.

## 6. Riscos residuais

- Duplicata de idempotência pode consumir um slot do rodízio (documentado).
- Editar/reordenar variantes altera o índice do rodízio; o contador continua, mas a ordem muda.
- `time_window` depende de timezone IANA; validar no deploy.

## 7. Prontidão

**READY FOR IMPLEMENTATION.**

Próximos passos recomendados:

1. `implementation-impact-analysis`.
2. `implementation-standards-enforcement`.
3. Implementação.
