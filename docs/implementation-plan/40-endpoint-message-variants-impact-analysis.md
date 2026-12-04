# 40 — Análise de impacto: variantes de mensagem por endpoint

## 1. Resumo executivo

A implementação é **aditiva** e fica concentrada no `EndpointService`, no mapeamento de payload, no job e no editor de endpoints do admin. Não há nova tabela, Lambda ou permissão IAM. As principais superfícies de impacto são:

1. `EndpointService.map` passa de síncrono para assíncrono, afetando `webhook-ingest`, `admin-endpoints` e testes.
2. `EndpointMapping` deixa de exigir `text`, o que afeta o editor do admin e o mapper.
3. O job ganha campos opcionais de auditoria, com persistência explícita no Dynamo e memória.
4. `round_robin` usa o `StateRepository` e introduz concorrência/estado.
5. `time_window` depende de timezone/DST.

Gate: **CLEAR WITH CONDITIONS**.

## 2. Plano e revisão

- Plano: `docs/implementation-plan/37-endpoint-message-variants-plan.md` (Revisão 3 após correção do inventário).
- Revisão: `docs/implementation-plan/39-endpoint-message-variants-rereview.md`.
- Repositório: `project/Atlas-Hub-Wpp-Connector`, branch `master`.
- Estado local: alterações não commitadas de UI/links e docs; preservar.

## 3. Grafo de impacto

| Origem                  | Dependência                        | Evidência                                                               | Impacto                    |
| ----------------------- | ---------------------------------- | ----------------------------------------------------------------------- | -------------------------- |
| `EndpointService.map`   | `webhook-ingest`                   | `webhook-ingest.ts:217`                                                 | precisa `await`            |
| `EndpointService.map`   | `admin-endpoints`                  | `admin-endpoints.ts:230`                                                | precisa `await`            |
| `EndpointService.map`   | testes                             | `endpoints.test.ts`, `webhook-ingest.test.ts`                           | ajustar expectativas/async |
| `EndpointMapping`       | `mapping.ts`                       | `mapping.ts:58`                                                         | `text` pode ser undefined  |
| `EndpointMapping`       | admin                              | `admin/src/lib/api/types.ts`, `EndpointsPage.tsx:130`                   | tipos e editor             |
| `EndpointMappingResult` | admin test                         | `admin/src/lib/api/types.ts`                                            | novos campos               |
| `MessageJob`            | job schema/repos                   | `schemas.ts`, `dynamo-job-repository.ts:71`, `memory-job-repository.ts` | campos opcionais           |
| `Round-robin`           | `StateRepository.incrementCounter` | `service.ts:137`                                                        | estado atômico             |
| `time_window`           | `Intl.DateTimeFormat`              | Node 20                                                                 | timezone/DST               |
| `JobsPage`              | `JobView`                          | `admin/src/pages/JobsPage.tsx:166`                                      | exibir variante            |

## 4. Contratos afetados

- `EndpointMapping`: `text` passa a opcional; `variants`/`selection` adicionados.
- `EndpointMappingResult`: `variantId`/`strategy` opcionais.
- `EndpointTestResponse` do admin: mesmos campos.
- `MessageJob`/`CreateQueuedJobInput`: `variantId`, `strategy`, `endpointId` opcionais.
- `messageJobSchema`: campos opcionais; `.loose()` preserva itens antigos.
- `endpointTestSchema`: `now?`.
- Nenhuma rota nova; `POST /hooks/{slug}` mantém o contrato externo.
- `/messages` não muda.

## 5. Comportamentos existentes em risco

| Comportamento                | Risco | Cenário                                          | Mitigação                                                            |
| ---------------------------- | ----- | ------------------------------------------------ | -------------------------------------------------------------------- |
| Endpoints com `mapping.text` | Alto  | Texto opcional pode quebrar mapper/editor        | Teste de legado; `text ?? ''` no editor; mapper escolhe texto legado |
| Webhook com `map` síncrono   | Alto  | `await` ausente retorna Promise e quebra o fluxo | Atualizar call sites; teste E2E                                      |
| Admin dry-run                | Médio | `ok(event, Promise)` serializa `{}`              | `await` no `ROUTE_TEST`                                              |
| Jobs antigos                 | Baixo | Schema `.loose()`                                | Campos opcionais                                                     |
| Rodízio                      | Médio | Duplicata/retry consome slot                     | Documentar/testar; job mantém variante                               |
| Timezone/DST                 | Médio | Janela errada em transição                       | `Intl` + teste DST                                                   |
| Editor de endpoint           | Médio | Formulário grande/quebrado                       | Modal já tem scroll; teste de build                                  |
| Rate limit                   | Baixo | Nenhuma mudança                                  | Testes existentes                                                    |

## 6. Persistência e dados

- Sem migração.
- `EndpointRecord` existente continua legível.
- Novas variantes ficam no item do endpoint; tamanho máximo estimado: 20 × 4096 ≈ 80 KB, abaixo de 400 KB.
- Job ganha campos opcionais; `buildJobItem` e memória precisam persistir.
- Rodízio usa state com TTL de 1 ano.
- Rollback: reverter código; endpoints com `text` seguem válidos. Endpoints com `variants` exigiriam reverter para `text` se o código antigo for restaurado.

## 7. Segurança e privacidade

- Texto renderizado não deve ser logado.
- `variantId`/`strategy` são seguros para logs.
- Timezone e schedules não são PII.
- Nenhum novo segredo.
- Validação Zod impede schedules/timezones inválidos.
- Round-robin não expõe dados.

## 8. Concorrência e assincronismo

- `incrementCounter` é atômico; bom para rodízio.
- Duplicata por idempotência pode consumir slot; aceitável e documentado.
- Duas requisições simultâneas de rodízio recebem contadores distintos; correto.
- `map` async não altera o worker; o job já nasce com texto final.
- Retry não re-seleciona.

## 9. Performance e operação

- Leitura do endpoint já existe; seleção é CPU leve.
- `Intl.DateTimeFormat` por requisição pode ser memoizado por timezone se necessário.
- `incrementCounter` adiciona uma escrita no state por envio em rodízio.
- Sem mudanças de fila/worker.
- Sem novos alarmes obrigatórios.

## 10. Riscos

| ID  | Risco                                 | Severidade | Mitigação                   | Verificação      |
| --- | ------------------------------------- | ---------- | --------------------------- | ---------------- |
| I1  | `map` async sem `await`               | Alta       | Atualizar call sites/testes | build + testes   |
| I2  | `mapping.text` opcional quebra editor | Média      | `?? ''` e modo derivado     | admin build      |
| I3  | Fallback do `time_window` competir    | Alta       | Corrigido no plano 37       | teste de seleção |
| I4  | Duplicata consome rodízio             | Baixa      | Documentar/testar           | teste            |
| I5  | DST/timezone                          | Média      | `Intl` + teste              | teste            |
| I6  | Job antigo sem campos                 | Baixa      | Campos opcionais            | teste de schema  |
| I7  | Item do endpoint grande               | Baixa      | Limite 20 variantes         | validação        |

## 11. Testes de regressão obrigatórios

- `src/shared/endpoints/endpoints.test.ts` (endpoint legado).
- `src/functions/webhook-ingest.test.ts` (fluxo atual e variante).
- `src/shared/state/dynamo-state-repository.integration.test.ts` (contador).
- `src/functions/admin-connection...` não afetado.
- Admin build/lint.
- E2E local com `text` e com `variants`.

## 12. Implantação e rollback

- Deploy backend + admin juntos.
- Sem migração.
- Rollback seguro para endpoints `text`.
- Para endpoints `variants`, manter um `text` de fallback durante a transição se necessário.

## 13. Correção aplicada durante a análise

O plano listava `src/functions/admin-endpoints.test.ts` como existente, mas o arquivo **não existe** no repositório. O plano foi corrigido para tratá-lo como **arquivo novo** na seção de novos arquivos. Impacto: a tarefa T6/T8 deve criar esse teste ou cobrir o handler em outro teste.

## 14. Suposições e lacunas

- Não foi possível validar DST em runtime; será coberto por teste.
- O comportamento de `Intl` para `America/Sao_Paulo` em Node 20 é padrão, mas deve ser testado.
- O admin não tem teste de componente; validação será build/lint + manual.
- Não há evidência de outros consumidores de `EndpointMapping` fora do repo.

## 15. Gate

**CLEAR WITH CONDITIONS**

Condições:

1. Garantir `await` em todos os call sites de `map`.
2. Criar `admin-endpoints.test.ts` (arquivo novo) ou cobrir o handler em teste existente.
3. Testar `time_window` com fallback e DST.
4. Testar endpoint legado com `text`.
5. Validar o editor com `mapping.text` opcional.
