# Standards contract — 60 — Padronização de UI/UX do WPP Connector

**Plano aprovado:** `docs/implementation-plan/60-UI-UX-STANDARDIZATION-PLAN.md` (revisão 2)
**Revisão:** `docs/implementation-plan/60-UI-UX-STANDARDIZATION-PLAN-REREVIEW.md` — APPROVED
**Impacto:** `docs/implementation-plan/60-UI-UX-STANDARDIZATION-IMPACT-ANALYSIS.md` — CLEAR WITH CONDITIONS
**Repositório/base:** `project/Atlas-Hub-Wpp-Connector`, `develop`/`master` em `f4f6dfb`; working tree contém apenas os documentos untracked de planejamento.
**Data:** 2026-12-15
**Readiness:** **READY WITH CONDITIONS** — padrões identificados e sem bloqueio crítico; condições obrigatórias de execução na §9.

## 1. Escopo exato de implementação

- **Permitido:** `frontend/src/styles/index.css`, `frontend/tailwind.config.js`, `frontend/index.html`, `frontend/package.json`, `frontend/package-lock.json` (apenas devDependencies de teste), `frontend/vitest.config.ts`, `frontend/src/test/setup.ts` (novo), `frontend/src/components/ui/**`, `frontend/src/components/worker-health/**`, `frontend/src/components/{Layout,AuthShell}.tsx`, `frontend/src/pages/**`, `frontend/src/**/*.test.tsx`, `frontend/DESIGN.md`, `docs/implementation-plan/23-ATLAS-DESIGN-SYSTEM-ADMIN.md`, `docs/implementation-plan/61-UI-UX-STANDARDIZATION-IMPLEMENTATION.md` (novo), `docs/implementation-plan/evidence/2026-12-15-ui-refinement/`, `CHANGELOG.md`.
- **Proibido:** alterar `backend/**`, contratos de API/rotas/autenticação, filas, webhooks, DynamoDB, SQS, IAM, `serverless.yml`, env vars, secrets, mocks de produção, `frontend/src/lib/api/*` e arquivos fora do escopo do plano.
- **Ordem:** F0 → F1 (somente após F1 do Atlas) → F2 → F3 → F4; PRs incrementais.

## 2. Instruções e fontes aplicáveis

| Fonte | Escopo | Observação |
| --- | --- | --- |
| `AGENTS.md` (raiz) | todo o repositório | produto/stack, regras obrigatórias 1–25, estrutura, planejamento, DoD; inclui regras de código, aliases, documentação e proibições de commit/deploy sem autorização |
| `frontend/DESIGN.md` | frontend/UI | princípios, componentes, formulários, rails, loading/skeletons, comandos |
| `frontend/eslint.config.mjs` + `frontend/eslint-rules/require-action-button-loading.js` | frontend | ESLint 9 + rules; regra `wpp/require-action-button-loading: error` |
| `frontend/tsconfig.json` | frontend | TS estrito incl. `exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`, `verbatimModuleSyntax` |
| `.prettierrc.json` (raiz) + `frontend/package.json` | frontend | Prettier singleQuote/printWidth 100/trailingComma all; scripts `format/lint/build/test` |
| `frontend/vitest.config.ts` | testes frontend | Vitest + jsdom; inclui `src/**/*.test.{ts,tsx}` e `eslint-rules/**/*.test.js` |
| `docs/implementation-plan/README.md` | planejamento | numeração e organização dos documentos de plano/revisão/impacto/standards/implementação |
| `CHANGELOG.md` | documentação de entrega | Keep a Changelog; `[Unreleased]` |

## 3. Padrões obrigatórios (MUST)

### 3.1 Código, tipagem e estilo

- **Sem comentários** no código, salvo pedido explícito. Evidência: `AGENTS.md` #1.
- **TypeScript estrito** (`strict`, `exactOptionalPropertyTypes`, `noUnusedLocals`, `noUnusedParameters`, `noImplicitReturns`, `noFallthroughCasesInSwitch`, `noUncheckedIndexedAccess`, `verbatimModuleSyntax`, `isolatedModules`, `noEmit`); **sem `any` sem justificativa**. Evidência: `AGENTS.md` #3; `frontend/tsconfig.json`.
- **ESLint frontend:** `@typescript-eslint/consistent-type-imports: error`, `no-console: error`, `prefer-const: error`, `react-hooks` recommended, `wpp/require-action-button-loading: error`, `eslint-config-prettier`; não desabilitar regras. Evidência: `frontend/eslint.config.mjs`.
- **Regra de loading de botões:** todo `Button`, `IconButton` ou `NavButton` com `onClick` que executa ação assíncrona (incluindo `void chamadaAsync`) ou `type="submit"` MUST declarar `isLoading`. Evidência: `frontend/eslint-rules/require-action-button-loading.js` e teste da regra.
- **Regras obrigatórias do `AGENTS.md` para código de produção frontend (17–24):** literais/strings em constantes nomeadas; comparações/negações/validações atribuídas a variáveis booleanas nomeadas antes de `if`/`while`/ternário/lógica; funções passadas como argumento atribuídas a variável nomeada antes da chamada; **imports em `frontend/src` via alias `@/`, sem imports relativos inclusive em testes**; não desabilitar regras customizadas. Evidência: `AGENTS.md` #17–#24. **Nota de tooling:** o ESLint do frontend só configura `wpp/require-action-button-loading`; as cinco regras `atlas/*` estão no ESLint do backend. Portanto, no frontend essas regras são normas obrigatórias do repositório verificadas em revisão, sem alterar a configuração do backend.
- **Exceções:** testes (`**/*.test.ts`/`*.test.tsx`) e arquivos de configuração são exceção às regras de magic numbers/magic strings/condições nomeadas/funções inline (`AGENTS.md` #21), mas NÃO à regra de imports `@/`.
- **Formatação:** Prettier conforme `.prettierrc.json` (singleQuote, printWidth 100, trailingComma all, etc.); executar `npm run format` ou `npx prettier --write` nos arquivos alterados; revisar `git diff` para não reformatar arquivos não relacionados (diff mínimo #16).
- **Sem `console` em produção**; logs somente via logger do backend quando aplicável (não há novo log nesta entrega).

### 3.2 Arquitetura e camadas

- Toda tela usa componentes de `frontend/src/components/ui`; composição fica nas páginas, visual/comportamento nos componentes; não repetir classes de `badge`/`card`/`alert`/`form-group` em páginas. Evidência: `frontend/DESIGN.md` §Princípios.
- Sem `<button>`, `<input>`, `<select>`, `<textarea>` crus em páginas. Evidência: `frontend/DESIGN.md` §Princípios; exceto primitivas internas em `components/ui` e o botão de linha expansível de `EndpointsPage` que MUST ser migrado na F2.
- Sem lógica de negócio/API nas primitivas; páginas orquestram dados via hooks/serviços existentes; não alterar `frontend/src/lib/api/*` nem contratos. Evidência: `AGENTS.md` #5, `DESIGN.md`.
- Não alterar backend nem configuração de ESLint/regras do backend; `MetricTile` é extensão WPP-specific documentada; demais primitivas genéricas sincronizadas do Atlas após F1 deste.

### 3.3 Design system e UI (alvo aprovado)

- **Decisão 0 obrigatória:** Roboto; raios `sm=4px`, `md=6px`, `default=8px`, `full=9999px`; labels em caixa normal; navy `#1B2B5E`, gold `#C49020`; logos inalterados. Evidência: plano §2/§4.1; `frontend/DESIGN.md` atualizado na F0.
- **Contratos da §4.2 do plano:** `Button`/`IconButton` (`.btn-success`; tamanhos sm/md/lg/icon), `Field`/`Input`/`Textarea`/`Select` (`size`, `invalid`, `describedBy`), `Checkbox` custom único (remover Checkbox nativo de `field`), `Modal` (`size` 1:1 max-w-sm…5xl, flex column, header fixo, corpo rolável, `IconButton`), `Card` (`variant`), `SkeletonPage`/`SkeletonFilterBar`/`SkeletonCard`, `MetricTile`, `CodeBlock`/`CodeInline`/`CodeTextarea`, `DetailList`/`DetailRow`.
- **Sem Popover no WPP:** não adicionar `@radix-ui/react-popover` nem dependência de UI; `Select`/`Tooltip`/modais permanecem com Radix já existente.
- **Telas:** `ConnectionPage` MUST usar tokens de status com contraste adequado em hero navy (não trocar `emerald-200`/`amber-200` por tokens escuros sem token on-dark documentado); skeletons MUST reproduzir o layout final; `EndpointsPage` MUST usar `Modal size` (3xl/2xl/5xl/md), `CodeBlock`/`DetailList`, `Button`/`IconButton` com `aria-expanded`, e migrar os 6 `Checkbox` para o custom com handler booleano.
- **Cores/raios:** zero `emerald`/`amber` em status; zero `rounded-[...]` ad hoc fora de tokens/exceções documentadas; hex CSS só em `:root`/gradientes de marca documentados; converter utilitários apenas para token de valor idêntico ou novo token documentado.
- **Movimento:** mesmos utilitários do plano (`animate-in`, `animate-modal-in/out`, `animate-overlay-in/out`, `animate-popover-in/out`), sem `transition-all` novo, respeitando `prefers-reduced-motion`.
- **Acessibilidade:** labels/`aria-label`, `aria-invalid`/`aria-describedby`, foco visível, Escape/retorno de foco/scroll em modais, ícones decorativos `aria-hidden`, status não só por cor (incluindo contraste em `ConnectionPage`).

### 3.4 Dependências e lockfiles

- **Únicas dependências novas aprovadas:** devDependencies `@testing-library/react`, `@testing-library/user-event`, `@testing-library/jest-dom` (F1) para testes de UI; nenhuma dependência de runtime nova.
- **Obrigatório atualizar `frontend/package-lock.json`** no mesmo PR via `npm install`; CI usa `npm ci` (`quality.yml`, `deploy-dev.yml`, `deploy-prod.yml`). Evidência: workflows + impacto W-H2.
- **Proibido:** adicionar dependências além das três aprovadas; alterar `backend/package*.json`; adicionar Popover; mocks/fakes em produção; expor secrets/credenciais.

### 3.5 Testes e validação

- **Stack decidida:** Vitest + Testing Library + `@testing-library/jest-dom`; manter `environment: 'jsdom'` e `include` de `src/**/*.test.{ts,tsx}`/`eslint-rules/**/*.test.js`; criar `frontend/src/test/setup.ts` importando `@testing-library/jest-dom/vitest`; adicionar `setupFiles`, `restoreMocks: true`, `clearMocks: true` em `vitest.config.ts`. Evidência: plano §5 F1.1/§7.1.
- **Convenção:** testes de UI em `frontend/src/**/*.test.tsx`, junto ao componente/página, `describe`/`test`/`it`, asserções comportamentais; mocks de API apenas nos testes, nunca em produção.
- **Obrigatório manter passando:** `frontend/src/lib/api/client.test.ts` e `frontend/eslint-rules/require-action-button-loading.test.js` (inclusive com `setupFiles`; verificar que o setup não interfere no RuleTester).
- **Novos testes obrigatórios:** primitivas (`Button`, `Field`/`Input`/`Textarea`, `Select`, `Checkbox`, `Modal`, `ConfirmDialog`, `SkeletonPage`, `MetricTile`, `CodeBlock`, `DetailList`) e fluxos críticos (`EndpointsPage`: checkboxes/histórico expandir/colapsar/modais com scroll; `ConnectionPage`: estados/modais QR/link/contraste; `JobsPage`: filtro size sm/CodeBlock; `ApiKeysPage`; `LoginPage`; `WorkerHealthPage`).
- **Comandos obrigatórios (em `frontend/`):**
  - `npm run format` (ou `npx prettier --write` nos arquivos alterados, evitando diff fora do escopo);
  - `npm run lint`;
  - `npm run build` (`tsc --noEmit && vite build`);
  - `npm test`;
  - validar `npm ci` com o lockfile atualizado em CI ou localmente.
- **Proibido:** desabilitar lint/regras/testes, remover asserts ou afrouxar testes para passar.
- **Validação visual:** screenshots/manual em 1440×900, 1024×768, 768×1024 e 390×844, salvos em `docs/implementation-plan/evidence/2026-12-15-ui-refinement/`, com checklist de foco/teclado/`prefers-reduced-motion`/contraste/overflow.

### 3.6 Segurança, privacidade e dados

- Não alterar autenticação/Cognito, autorização, tenant/ownership, contratos de API, filas, webhooks ou persistência.
- Não commitar secrets (`.env`, chaves, tokens); não logar PII/segredos/conteúdo de mensagens (`AGENTS.md` #9–#10, #14); não adicionar chamadas de rede.
- Novas devDependencies só para testes; revisar lockfile/`npm audit` e não expor dados reais em screenshots/evidências.

### 3.7 Documentação

- `AGENTS.md` #25: toda mudança MUST atualizar `CHANGELOG.md` e adicionar/atualizar documento em `docs/implementation-plan/` com motivo, decisão, o que mudou, validação, riscos e arquivos afetados. Criar `docs/implementation-plan/61-UI-UX-STANDARDIZATION-IMPLEMENTATION.md` na F4.
- F0 MUST atualizar `frontend/DESIGN.md` e `docs/implementation-plan/23-ATLAS-DESIGN-SYSTEM-ADMIN.md` (remover “radius 0” e registrar Roboto + raios 4/6/8/9999 + labels em caixa normal + contratos/motion/exceções).
- Registrar atualização/evidências no plano `60-UI-UX-STANDARDIZATION-PLAN.md` e em `docs/implementation-plan/evidence/2026-12-15-ui-refinement/`.
- Atualizar `docs/implementation-plan/README.md` se novos documentos 60/61 precisarem entrar no índice (seguir padrão existente; não duplicar documentação).

### 3.8 Guardrails de implementação

- Implementar somente o escopo do plano aprovado; diff mínimo e focado (#16); não refatorar arquivos não relacionados.
- Não fazer commit, push ou deploy sem autorização explícita (#15).
- Não alterar backend/config de ESLint do backend para “facilitar” o frontend; se a realidade contradizer o plano ou surgir risco material, parar e reportar.
- F1 do WPP somente após F1 do Atlas; anexar diff/checklist de paridade das primitivas.
- Cada PR revisável por fase; não misturar mudanças de backend ou de infraestrutura.

## 4. Convenções inferidas (SHOULD, não são instruções independentes)

- Componentes de UI como funções nomeadas (`export function X`), `forwardRef` para `Button`/`IconButton`, `buttonStyles` para links; `cn` (`clsx`+`tailwind-merge`) para mesclar classes.
- Páginas usam `PageHeader` + `page-content space-y-5`, `Card`/`DataTable`/`EmptyState`/`StatCard`/`Alert`; mensagens em português; textos de status centralizados em mapas (`STATUS_LABEL`, `STATUS_TONE`).
- Testes colocalizados; `RuleTester` no teste de regra; `vi`/mocks de serviço apenas em testes.
- Prettier com `singleQuote: true`; não editar manualmente estilo que o Prettier resolve.

## 5. Padrões proibidos (MUST NOT)

- Comentários; `any` injustificado; `console.*` em produção; imports relativos em `frontend/src` (inclusive testes); disable de lint/regras/testes; funções inline passadas como argumento em produção; condições/negações não nomeadas; magic numbers/strings em produção (fora de testes/config).
- `<button>`/`<input>`/`<select>`/`<textarea>` crus em páginas (exceto primitivas internas); `emerald`/`amber` para status; novos `rounded-[...]` sem token; `transition-all` novo; conversão de hex para token aproximado.
- Adicionar dependências fora das três devDependencies aprovadas ou Popover; alterar backend/API/auth/filas/persistência; commitar secrets; mocks em produção; commit/push/deploy sem autorização.
- Remover `Checkbox` de `field` sem migrar `EndpointsPage` (ou manter export compatível) — ver §9.

## 6. Matriz de verificação de conformidade

| Padrão | Escopo | Evidência | Tarefa | Verificação |
| --- | --- | --- | --- | --- |
| Sem comentários | `frontend/src/**` | `AGENTS.md` #1 | F1–F3 | revisão de diff |
| TS estrito/sem `any` | `frontend/src` | `AGENTS.md` #3, `tsconfig.json` | F1–F3 | `npm run build` (`tsc --noEmit`) |
| Imports `@/` e regras #17–#24 | `frontend/src` | `AGENTS.md` #17–#24 | F1–F3 | revisão + `npm run lint` (nota: regras atlas não configuradas no ESLint frontend) |
| ESLint + Prettier | `frontend/**` | `eslint.config.mjs`, `.prettierrc.json` | F0–F4 | `npm run lint`, Prettier nos arquivos alterados |
| Regra `wpp/require-action-button-loading` | páginas/componentes | `eslint.config.mjs`, `require-action-button-loading.js` | F1–F2 | `npm run lint`, teste da regra |
| Sem lógica de API em UI/estrutura DESIGN | `components/ui`, `pages` | `DESIGN.md` | F1–F3 | revisão de imports/componentes |
| Design system/Decisão 0 | UI global | `DESIGN.md` atualizado, plano §4 | F0–F3 | revisão + screenshots |
| Contratos de primitivas | `components/ui/**` | plano §4.2 | F1–F2 | testes unitários + revisão |
| Sem controles crus / cores proibidas / raios ad hoc | `frontend/src` | `DESIGN.md`, plano §6.2 | F2–F3 | `grep` + revisão |
| Acessibilidade/contraste | primitivas/páginas | plano §4.2–§4.3 | F1–F3 | testes Testing Library + checklist teclado/contraste |
| Lockfile/devDependencies | `frontend/package*.json` | impacto W-H2, workflows `npm ci` | F1 | `npm ci`, diff lockfile |
| Testes existentes/novos | `frontend/src/**/*.test.tsx` | plano §7, impacto §7 | F1–F4 | `npm test` |
| Documentação/CHANGELOG/plano 23 | docs listados | `AGENTS.md` #25, `DESIGN.md` | F0/F4 | revisão de diff |
| Sem alteração de backend/API/segredos | repo | `AGENTS.md`, plano §Escopo | todas | `git diff --stat` restrito ao frontend/docs |
| Sem commit/push/deploy automático | repo | `AGENTS.md` #15 | todas | revisão de ações do agente |

## 7. Lacunas e limites de verificação

- A verificação visual/screenshot e testes não foram executados nesta etapa de standards (somente leitura).
- O comportamento exato do novo `Modal` nos 5 consumidores e contraste dos tokens em `ConnectionPage` dependem de testes/manual/screenshots.
- As regras `atlas/*` não são executadas pelo ESLint do frontend; a conformidade das regras #17–#24 no frontend depende de revisão manual e deve ser explicitamente checada no PR.

## 8. Conflitos e resolução

- **Conflito documental:** `docs/implementation-plan/23-ATLAS-DESIGN-SYSTEM-ADMIN.md:28` cita “radius 0” e o código/plano aprovado adota raios 4/6/8/9999. **Resolução:** plano aprovado prevalece; F0 MUST atualizar o plano 23 e `frontend/DESIGN.md`.
- **Tooling vs AGENTS:** `AGENTS.md` #20 declara as cinco regras `atlas/*` como erros, mas o ESLint do frontend não as carrega (somente `wpp/require-action-button-loading`). **Resolução:** não alterar o backend nem criar regras novas; tratar #17–#24 como normas obrigatórias de código no frontend, verificadas em revisão, e manter o ESLint frontend como está acrescido apenas do setup de testes.
- **Não há bloqueio crítico remanescente** além das condições da §9.

## 9. Condições obrigatórias (impacto + standards)

1. **Checkbox/Endpoints:** na F1, migrar os 6 `Checkbox` de `EndpointsPage.tsx` junto com a remoção do export nativo de `field` (ou manter export compatível até a migração), adaptando `onChange` para booleano; validar build.
2. **Lockfile:** atualizar `frontend/package-lock.json` ao adicionar as três devDependencies; validar `npm ci`, `npm run lint`, `npm run build`, `npm test`.
3. **Setup de testes:** criar `src/test/setup.ts`, configurar `setupFiles`/mocks no `vitest.config.ts` e confirmar que `require-action-button-loading.test.js` e `client.test.ts` continuam passando.
4. **Contraste:** não substituir `emerald-200`/`amber-200` de `ConnectionPage` por tokens escuros sem token on-dark documentado; validar contraste/screenshots.
5. **Hex CSS:** converter apenas para tokens de valor idêntico ou criar tokens documentados; anexar screenshots antes/depois das utilidades alteradas.
6. **Modal:** tratar os 5 consumidores na mesma entrega (ou validar `twMerge` + scroll) e testar modais longos/Escape/foco; `ConfirmDialog` incluso.
7. **Sincronização:** F1 do WPP somente após F1 do Atlas; anexar diff/checklist de paridade das primitivas; `MetricTile` documentada como WPP-only.
8. **Documentação/evidências:** atualizar `DESIGN.md`, plano 23, `CHANGELOG.md`, `61-UI-UX-STANDARDIZATION-IMPLEMENTATION.md` e evidências em `docs/implementation-plan/evidence/2026-12-15-ui-refinement/`.
9. Sem commit/push/deploy sem autorização explícita.

## 10. Autoridade para exceções

- Desvios de padrão MUST exigem registro no plano/PR com escopo, motivo, risco e aprovação explícita do responsável do projeto antes do merge.
- Exceções já aprovadas no plano: `MetricTile` como primitiva específica do WPP; `WorkerHealthChecks` usando linhas tokenizadas em vez de `MetricTile`; sincronização manual a partir do Atlas (sem pacote compartilhado). Qualquer nova exceção exige aprovação.
