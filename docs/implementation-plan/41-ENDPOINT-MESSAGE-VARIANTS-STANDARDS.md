# 41 — Contrato de padrões: variantes de mensagem por endpoint

## 1. Escopo

- Plano: `docs/implementation-plan/37-ENDPOINT-MESSAGE-VARIANTS-PLAN.md` (Revisão 3).
- Revisão: `docs/implementation-plan/39-ENDPOINT-MESSAGE-VARIANTS-REREVIEW.md`.
- Impacto: `docs/implementation-plan/40-ENDPOINT-MESSAGE-VARIANTS-IMPACT-ANALYSIS.md` (CLEAR WITH CONDITIONS).
- Repositório: `project/Atlas-Hub-Wpp-Connector`, branch `master`.
- Instruções obrigatórias: `AGENTS.md` da raiz do conector.

Status: **READY WITH CONDITIONS**.

## 2. Regras mandatórias

### 2.1 TypeScript e lint

| Regra                                                                        | Evidência                   | Verificação     |
| ---------------------------------------------------------------------------- | --------------------------- | --------------- |
| TypeScript estrito, `exactOptionalPropertyTypes`, `noUncheckedIndexedAccess` | `tsconfig.json`             | `npm run build` |
| Sem `any` gratuito                                                           | ESLint strict               | `npm run lint`  |
| Imports absolutos `@/`                                                       | `atlas/no-relative-imports` | lint            |
| Sem comentários                                                              | `AGENTS.md`                 | revisão         |
| Sem `console` fora do logger                                                 | ESLint                      | lint            |
| Prettier 100 cols, aspas simples, trailing comma                             | `.prettierrc`               | `format:check`  |

### 2.2 Regras customizadas

- `atlas/no-magic-conditions`: comparações/negações/lógicas em `const` nomeado.
- `atlas/no-magic-strings`: strings fora de const/assignment/chaves/imports precisam de constante.
- `atlas/no-magic-numbers`: números fora de const/assignment; `0` e `1` permitidos.
- `atlas/no-inline-function-arguments`: callbacks passados como argumento precisam ser variáveis nomeadas.
- `atlas/no-relative-imports`.

Consequências:

- `if (variant.enabled)` é válido por ser referência simples.
- `if (strategy === 'random')` precisa de `const isRandom = strategy === ...`.
- `.map((v) => v.variantId)` precisa de função nomeada.
- Mensagens/erros/estratégias em constantes.

### 2.3 Arquitetura

| Regra                                                       | Evidência                                  |
| ----------------------------------------------------------- | ------------------------------------------ |
| Handlers em `src/functions/`; regras em `src/shared/`       | `AGENTS.md`                                |
| Validação Zod na borda                                      | `AGENTS.md`                                |
| Persistência via repositórios                               | `src/shared/state`, `src/shared/endpoints` |
| Sem nova dependência                                        | plano                                      |
| Sem nova tabela/Lambda/IAM                                  | plano                                      |
| `EndpointService.map` assíncrono com `await` nos call sites | impacto                                    |
| Estado do rodízio via `StateRepository.incrementCounter`    | impacto                                    |

### 2.4 Domínio e seleção

- Estratégias e códigos de erro em constantes.
- `time_window`:
  - pool normal = variantes `enabled` com schedule que casa;
  - fallback só quando o pool está vazio;
  - variante sem schedule não entra no pool normal.
- Timezone via `Intl.DateTimeFormat`, nunca offset manual.
- `round_robin` usa `incrementCounter`; não usar `Scan`.
- `random`/`weighted` usam `crypto.randomInt` injetável para testes.
- Seleção no enfileiramento; o worker não muda.

### 2.5 Erros e observabilidade

- Erros tipados/códigos: `ENDPOINT_VARIANT_NO_ENABLED`, `ENDPOINT_VARIANT_NO_MATCHING`, `TEXT_TOO_LONG`, etc.
- Não logar texto renderizado, payload, telefone ou token.
- Logs podem conter `endpointId`, `variantId`, `strategy`.
- Auditar create/update/test de endpoint já existentes.

### 2.6 Persistência

- Sem tabela nova.
- `EndpointRecord.mapping` embute variantes/seleção.
- Compatibilidade com itens antigos; `text` opcional.
- Job fields opcionais; `buildJobItem` e memória devem persistir.
- `messageJobSchema` mantém `.loose()`.
- Rodízio no state com TTL de 1 ano.

### 2.7 API e admin

- `POST /hooks/{slug}` mantém o contrato externo.
- `/messages` não muda.
- `endpointTestSchema` ganha `now?`.
- Admin `EndpointMapping`/`EndpointTestResponse`/`JobView` atualizados.
- `EndpointsPage` usa `mapping.text ?? ''` e modo derivado de `variants`.
- `JobsPage` exibe `variantId`/`strategy` quando presentes.
- `variantId` gerado com `crypto.randomUUID()`.

### 2.8 Testes

| Regra                                        | Evidência                                                                  |
| -------------------------------------------- | -------------------------------------------------------------------------- |
| Vitest; testes em `src/**/*.test.ts`         | `vitest.config.ts`                                                         |
| Integração em `vitest.integration.config.ts` | `package.json`                                                             |
| Memória para unitários                       | `MemoryEndpointRepository`, `MemoryStateRepository`, `MemoryJobRepository` |
| Sem mock de rede                             | `AGENTS.md`                                                                |

Comandos:

```bash
npm run format
npm run lint
npm run build
npm test
npm run test:integration
npm run package:dev
npm run package:prod
```

```bash
cd admin
npm run format
npm run lint
npm run build
npm test
```

## 3. Padrões proibidos

- `if (a === b)`, `if (!flag)`, lógica inline.
- Callbacks inline em `.map`/`.filter`/`.forEach`.
- Strings/números mágicos.
- Imports relativos.
- `any` gratuito.
- `console`.
- Comentários.
- Desabilitar lint/testes.
- `Scan` para rodízio/listagem.
- Nova tabela/Lambda dependência.
- Alterar `/messages`.
- Logar texto renderizado.
- Fallback competindo com variantes agendadas.

## 4. Matriz de conformidade

| Área                 | Tarefa | Verificação                 |
| -------------------- | ------ | --------------------------- |
| Constantes/tipos     | T1     | build                       |
| Schemas Zod          | T2     | testes de validação         |
| Seleção              | T3     | `variant-selection.test.ts` |
| Mapper/serviço async | T4     | build + webhook/admin tests |
| Job/auditoria        | T5     | schema/repos                |
| Admin                | T6     | lint/build/test             |
| Docs                 | T7     | revisão                     |
| Gate final           | T8     | comandos                    |

## 5. Escopo exato

- Novos: `variant-selection.ts`, testes, `admin-endpoints.test.ts`, docs 37–41.
- Alterados: tipos/validação/mapping/service endpoints, webhook, admin-endpoints, messages types/schema/repos, admin types/EndpointsPage/JobsPage, docs/CHANGELOG.
- Não alterados: `messages-create.ts`, `worker/*`, `serverless.yml`, `local/*`.

## 6. Prontidão

**READY WITH CONDITIONS** — condições do impacto 40.
