# Impact analysis — 60 — Padronização de UI/UX do WPP Connector

**Plano analisado:** `docs/implementation-plan/60-UI-UX-STANDARDIZATION-PLAN.md` (revisão 2)
**Revisão do plano:** `docs/implementation-plan/60-UI-UX-STANDARDIZATION-PLAN-REREVIEW.md` — APPROVED
**Repositório/base:** `project/Atlas-Hub-Wpp-Connector`, `develop`/`master` em `f4f6dfb`; working tree contém apenas os documentos untracked do plano/revisões.
**Data:** 2026-12-15
**Escopo:** frontend React/Vite, CSS/Tailwind, primitivas em `frontend/src/components/ui`, páginas admin, componentes worker-health, testes/devDependencies e pipeline de deploy frontend. Sem alteração de código nesta análise.
**Gate de impacto:** **CLEAR WITH CONDITIONS** — impacto mapeado e mitigável; condições obrigatórias abaixo devem ser aplicadas na implementação/PRs.

## 1. Sumário executivo

A mudança é restrita ao frontend admin e não altera backend, API, autenticação, filas ou dados. Os impactos materiais são:

- tokens globais (`index.css`/`tailwind.config.js`) afetam todas as rotas e componentes, incluindo mudanças de raio em `rounded-full` (11 usos/5 arquivos), `btn-sm` via 48 usos de `Button size="sm"`, sombras/animações e normalização de hex em utilitários CSS;
- **`Field` exporta `Checkbox` atualmente usado em 6 pontos de `EndpointsPage.tsx` com API nativa baseada em evento**; remover o export na F1 antes de migrar `EndpointsPage` (F2) quebra o build TypeScript;
- adicionar devDependencies de teste exige atualizar `frontend/package-lock.json` porque quality/deploy usam `npm ci`; `vitest.config.ts` passa a ter `setupFiles`, afetando também o teste de regra ESLint incluído no mesmo `vitest run`;
- `Modal` é usado por 5 consumidores (incluindo `ConfirmDialog` e `EndpointsPage`); a mudança para corpo rolável/header fixo/`IconButton` altera layout de todos os modais;
- a F1 do WPP precisa ocorrer depois da F1 do Atlas; não há pacote compartilhado, a sincronização é manual;
- `ConnectionPage` usa cores claras (`emerald-200`/`amber-200`) sobre hero navy; substituir por `status-success`/`status-warning` diretos pode reduzir contraste no fundo escuro.

Não há impacto em persistência, autorização, concorrência ou backend. O risco principal é **quebra de compilação por remoção do Checkbox, regressão visual em telas críticas e configuração de testes/CI**.

## 2. Grafo de impacto confirmado

| Origem (mudança) | Consumidores/direção | Evidência | Impacto |
| --- | --- | --- | --- |
| `frontend/src/styles/index.css` + `frontend/tailwind.config.js` | Todas as 8 rotas, `Layout`, `AuthShell` e 12 componentes worker-health | `rounded-full` em 11 ocorrências/5 arquivos (`spinner`, `ConnectionPage`, `EndpointsPage`, `JobsPage`, `index.css`); `Button size="sm"` em 48 pontos; hex em utilitários CSS (ex.: `#001f4e`, `#ffffff`, `#d2a047`, `#076c07`) | Muda aparência global de spinners/pills/botões/animações; conversão de hex para token precisa preservar valores exatos |
| `frontend/src/components/ui/field/index.tsx` (remoção de `Checkbox`) | `src/pages/EndpointsPage.tsx` | Import `Field, Input, Textarea, Checkbox` na linha 21; usos nas linhas 1024, 1238, 1246, 1254, 1403, 1412 com `onChange={(event) => ...event.target.checked}` | **Quebra de compilação** se o export for removido na F1 antes de migrar `EndpointsPage`; a API do Checkbox custom é `onChange(checked: boolean)` e exige ajuste dos 6 handlers |
| `frontend/src/components/ui/modal/index.tsx` | 5 consumidores: `confirm-dialog`, `FailureDetailsModal`, `ApiKeysPage`, `ConnectionPage`, `EndpointsPage` | `FailureDetailsModal.tsx:60` (`max-w-2xl`), `ApiKeysPage:297` (`max-w-2xl`), `ConnectionPage:679,754`, `EndpointsPage:972` (`max-w-3xl`), `1485` (`max-w-2xl`), `1526` (`max-w-5xl`) | Novo layout flex/scroll/header/+tamanho muda todos os modais; `max-w-*` atuais continuam funcionando via `twMerge` até F2, mas devem migrar para `size` |
| `frontend/src/components/ui/select/index.tsx` | `ApiKeysPage`, `EndpointsPage`, `JobsPage` | Usos em `EndpointsPage:1086,1109,1310,1338`, `ApiKeysPage:369,383`, `JobsPage:178` | Adição de `size`/`invalid`/`describedBy` é retrocompatível com defaults; `JobsPage` migra para `size="sm"` |
| `frontend/src/components/ui/field/index.tsx` (`Field`/`Input`/`Textarea`) | `LoginPage`, `ConnectionPage`, `EndpointsPage`, `ApiKeysPage` | Imports em `LoginPage:7`, `ConnectionPage:36`, `EndpointsPage:21`, `ApiKeysPage:13` | Assinatura atual mantida; `Field` composicional não deve alterar labels/ids existentes |
| `frontend/src/components/ui/skeleton/index.tsx` + `EmptyState`/`Card`/`Button`/`Badge`/`Alert` | 8 páginas/componentes com Skeleton; 9 com EmptyState; 15 com Button; 12 com Card; 13 com Badge; 9 com Alert | Busca de imports em `frontend/src` | Mudanças aditivas/de tokens; `SkeletonPage`/`SkeletonFilterBar`/`SkeletonCard` novos não quebram exports atuais |
| `frontend/vitest.config.ts` + `frontend/package.json` + `package-lock.json` | CI quality e deploy frontend | `.github/workflows/quality.yml:63-72` e `deploy-*.yml:183-191` usam `npm ci`, `npm run build`, `npm test`; `vitest.config.ts` inclui `eslint-rules/**/*.test.js` | Novas devDependencies exigem `package-lock.json` atualizado; `setupFiles` afeta todos os testes incluindo `require-action-button-loading.test.js` |
| `frontend/src/pages/ConnectionPage.tsx` | Rota `/connection` | `emerald`/`amber` em linhas 466–467 sobre `bg-navy`; `rounded-[10px]` linha 458; skeletons manuais 415–450; `animate-ping`/`animate-pulse` no modal QR | Cores/tokens de status em fundo escuro podem perder contraste; substituição de animações pode alterar estados de loading do QR |
| `frontend/src/pages/EndpointsPage.tsx` | Rota `/endpoints` | `<button>` cru linha 1548; `max-w-*` em modais; `rounded-[6px]/[8px]`; skeleton manual 843–860; `animate-spin` 1536 | Migração de linha expansível, 6 checkboxes, modais e blocos de código; sem testes de UI existentes |
| Atlas F1 (popover/CodeBlock/DetailList/Modal/Field) | Sincronização do WPP | Plano §5 F1; sem dependência compartilhada | WPP não pode iniciar F1 antes dos contratos do Atlas; `MetricTile` é WPP-only |
| `frontend/src/components/worker-health/*` | Rota `/worker` | 12 componentes; `MetricTile` em SummaryCard/Queue/Dlq; `FailureDetailsModal` usa Modal | Mudanças visuais localizadas; manter estados loading/empty/erro existentes |

Nenhum consumidor de backend, API ou store de negócio é alterado pelas primitivas de UI.

## 3. Comportamentos existentes em risco

### 3.1 Compilação e compatibilidade de exports

- **`Field.Checkbox`:** o plano F1 remove o Checkbox nativo de `field/index.tsx`; `EndpointsPage.tsx` ainda importa e usa 6 vezes. Sem migração na mesma PR (ou manutenção temporária de um export compatível), `tsc --noEmit`/`npm run build` falha imediatamente. Além do import, os handlers usam `event.target.checked`; o Checkbox custom do Atlas usa `onChange(checked: boolean)`.
- **`Modal`:** todos os call sites atuais passam `className="max-w-*"`; `cn` usa `tailwind-merge`, então `max-w-*` sobrescreve `max-w-lg` até a migração para `size`, mas o novo corpo flex/scroll altera estrutura de todos os 5 consumidores. `ConfirmDialog` (`max-w-md`) também é afetado.
- **`Select`/`Field`:** manter defaults atuais (`size` padrão `md`, sem exigir novas props) para não quebrar `ApiKeysPage`, `EndpointsPage`, `JobsPage` e `LoginPage` antes da F2.
- **`Button`/`Card`/`Badge`/`Alert`/`Skeleton`:** exportações atuais devem permanecer; `Button success` precisa de `.btn-success` definido no CSS no mesmo PR da alteração de variante.

### 3.2 Globais (F0)

- **Raio:** `rounded-full` hoje é 0 (config `borderRadius.full: 0`) e passa a 9999px; altera intencionalmente spinners, avatares, pills de skeleton, status/QR em `ConnectionPage`/`EndpointsPage`/`JobsPage`. `rounded-[...]` arbitrários continuam iguais; verificar mistura visual durante a transição.
- **Botões:** `.btn-sm` é usado por todos os `Button size="sm"` (48 ocorrências). Mudar altura de ~28px para 36px (`h-9`) altera toolbars/tabelas densas (`EndpointsPage` ações, `JobsPage`, `ConnectionPage`, `ApiKeysPage`, worker health). Validar visualmente/overflow antes de liberar.
- **Hex em CSS:** `index.css` tem tokens em `:root` (linhas 8–50) e hex em utilitários de marca (ex.: `#001f4e` ≠ `--navy-dark #0f1a3a`; `#d2a047` ≠ `--gold #c49020`; `#076c07` sem token direto). Converter hex para `var(--token)` usando um token aproximado mudaria cores. É necessário preservar o valor exato (novo token/documentação) ou aprovar mudança visual com screenshots.
- **Animações:** `animate-in` 320ms→220ms afeta empty states, toasts e skeletons; `Select`/`Tooltip` passam a usar `animate-popover-in/out`; validar `prefers-reduced-motion`.

### 3.3 Telas críticas

- **`ConnectionPage`:** hero navy com `text-emerald-200`/`text-amber-200` (linhas 466–467). Tokens `status-success` (#16a34a) e `status-warning` (#d97706) são escuros para fundo navy; usar tokens de status apropriados para superfície escura (ex.: `status-*-border`/novo token on-dark documentado) e validar contraste. Skeletons atuais têm grid próprio; `SkeletonPage`/`SkeletonCard` precisa reproduzir hero + grid `xl:grid-cols[...]` sem salto. Remover `animate-ping`/`animate-pulse` do QR não pode remover feedback de carregamento (`Spinner`/estado textual).
- **`EndpointsPage`:** linha expansível `<button>` (1548) vira `Button`/`IconButton` com `aria-expanded`; preservar clique em toda a linha e não introduzir botões aninhados. `Checkbox` (6 usos) precisa ser migrado com handlers booleanos e labels. Modais de criação/teste/histórico dependem de scroll interno para payloads/histórico longos; testar conteúdo extenso. Skeletons manuais devem refletir exatamente a lista de cards (altura, ações, título).
- **`FailureDetailsModal`/worker-health:** `MetricTile` substitui caixas apenas em SummaryCard/Queue/Dlq; `WorkerHealthChecks` usa linha tokenizada. `FailureDetailsModal` com `Modal size="2xl"` e `CodeBlock` precisa manter scroll para textos longos e foco/Escape.
- **`LoginPage`/`AuthShell`:** mudanças de tokens/Field/Input não podem afetar login local/Cognito; validar labels, autofocus/erro, submit e layout mobile.

### 3.4 Testes e configuração

- Hoje só existem `frontend/src/lib/api/client.test.ts` e `frontend/eslint-rules/require-action-button-loading.test.js`; não há cobertura de UI para endpoints/conexão/worker.
- Adicionar `setupFiles` em `vitest.config.ts` roda o setup também para `eslint-rules/**/*.test.js` (ambiente jsdom já usado). Verificar que o teste de regra ESLint continua passando e que `@testing-library/jest-dom` não interfere em asserts Node.
- `npm ci` usa `package-lock.json`; adicionar devDependencies sem atualizar o lock quebra quality/deploy.
- `eslint` do WPP exige imports via `@/` e regras customizadas; novos testes/arquivos precisam passar em `npm run lint` (testes são exceção a algumas regras, mas não a imports).

## 4. Compatibilidade, migração e rollback

- **Sem migração de dados/schema/API/autenticação/filas.** Nenhuma alteração de persistência ou contrato externo.
- **Compatibilidade:** props existentes de `Modal`/`Select`/`Field`/`Card`/`Button`/`Skeleton` são preservadas; `Checkbox` é a única quebra de export planejada e exige migração/reexport.
- **Rollback:** mudanças estáticas no frontend; reverter PR/commit e redeploy restaura bundle/CSS anterior. Sem dados a compensar.
- **Deploy:** workflows `quality.yml`, `deploy-dev.yml`, `deploy-prod.yml` usam `npm ci`; atualizar `package-lock.json`. Push de UI dispara também jobs de backend no deploy (backend inalterado); manter commits/escopo isolados.
- **Ordem:** Atlas F1 → WPP F1; F0 pode ser preparado, mas a sincronização de primitivas deve aguardar os contratos do Atlas.

## 5. Segurança, privacidade, concorrência e performance

- **Segurança/privacidade:** sem novos fluxos de dados, permissões, segredos ou logs; nenhuma mudança de autenticação/tenant. DevDependencies de teste (`@testing-library/*`, `jest-dom`) não entram no bundle de produção; verificar lockfile/`npm audit`.
- **Concorrência/async:** sem mudança em filas, webhooks, idempotência ou persistência; apenas estados de UI/loading e foco de modais. Sem risco de dados duplicados.
- **Performance:** libs de teste só em dev/CI; CSS/keyframes pequenos; `MetricTile`/`CodeBlock`/`DetailList` são componentes leves. Sem impacto material de runtime; build de CI pode ficar um pouco mais lento por novos testes/deps.
- **Operação:** validar `npm ci`, `npm run lint`, `npm run build`, `npm run test`, `npm run format` localmente/CI.

## 6. Registro de riscos

| ID | Severidade | Risco | Evidência | Mitigação/verificação | Residual |
| --- | --- | --- | --- | --- | --- |
| W-H1 | High | Remover `Checkbox` de `field` na F1 quebra build de `EndpointsPage` (6 usos com API de evento) | `EndpointsPage.tsx:21,1024,1238,1246,1254,1403,1412` | Migrar os 6 checkboxes na mesma PR da F1 (ou manter export compatível temporário até F2), adaptando `onChange` para booleano e rodando `tsc --noEmit`/build | Baixo após condição |
| W-H2 | High | `package-lock.json` desatualizado quebra `npm ci` no quality/deploy | `.github/workflows/quality.yml:63`, `deploy-prod.yml:183`; `frontend/package-lock.json` | Rodar `npm install` para atualizar lockfile junto das devDependencies; validar `npm ci` e `npm test` | Baixo |
| W-H3 | High | Mudanças globais de `.btn-sm`/`rounded-full` e migração de `ConnectionPage`/`EndpointsPage` causam regressão visual/layout/contraste em telas críticas sem testes de UI | 48 `size="sm"`; 11 `rounded-full`; `ConnectionPage:458,466-467`; `EndpointsPage:1548` | Validação visual/keyboard antes/depois em 4 breakpoints; usar tokens on-dark adequados; migrar Endpoints/Connection em PRs revisáveis; adicionar testes de fluxo antes de remover overrides | Médio |
| W-H4 | High | `Modal` novo altera os 5 consumidores antes da migração de `max-w-*`/conteúdo; risco de scroll/foco/quebra em `EndpointsPage`/`ConnectionPage`/`ConfirmDialog` | `Modal` consumidores em `confirm-dialog`, `FailureDetailsModal`, `ApiKeysPage`, `ConnectionPage`, `EndpointsPage` | Ajustar `size`/overrides na mesma PR do Modal ou manter `twMerge` validado; testar modais com conteúdo alto, Escape e foco; `ConfirmDialog` incluso | Médio |
| W-M1 | Medium | Hex→`var(--token)` com token aproximado altera cores da marca | `index.css` `#001f4e`, `#d2a047`, `#076c07`, `#8a6410` etc.; tokens existentes diferentes | Mapear apenas para token de valor idêntico ou criar token documentado; screenshots antes/depois; não aproximar cores | Baixo |
| W-M2 | Medium | `MetricTile`/`CodeBlock`/`DetailList` sincronizados manualmente do Atlas podem divergir | Plano §5 F1 e §4.3; sem pacote compartilhado | Sincronizar após F1 do Atlas com checklist/diff de contrato; `MetricTile` documentada como WPP-only; testes de render | Baixo |
| W-M3 | Medium | `setupFiles` no Vitest afeta também `eslint-rules/**/*.test.js`; novos testes podem falhar por regras ESLint customizadas/imports | `frontend/vitest.config.ts` `include`; `frontend/eslint-rules/require-action-button-loading.test.js`; `AGENTS.md` regras 18–24 | Rodar `npm test` e `npm run lint` após configurar setup; imports via `@/`; validar que testes de regra continuam passando | Baixo |
| W-L1 | Low | Novas devDependencies aumentam tempo de instalação/CI e superfície de supply chain | `frontend/package.json`; workflows `npm ci` | Fixar versões compatíveis, atualizar lockfile, revisar diff/audit; manter apenas em `devDependencies` | Baixo |

## 7. Testes de regressão obrigatórios

- **Existentes:** `frontend/src/lib/api/client.test.ts` e `frontend/eslint-rules/require-action-button-loading.test.js` devem continuar passando com o novo `setupFiles`.
- **Novos testes de primitivas:** `Button` loading/disabled/success; `Field`/`Input`/`Textarea` erro/hint/aria; `Select` teclado/empty/disabled/`size="sm"`; `Checkbox` API booleana; `Modal` scroll/Escape/foco/tamanhos; `ConfirmDialog`; `SkeletonPage`; `MetricTile`; `CodeBlock`; `DetailList`.
- **Fluxos críticos:** `EndpointsPage` (6 checkboxes, expandir/colapsar histórico via botão acessível, modais criar/testar/histórico com scroll), `ConnectionPage` (estados conectado/desconectado, modal QR/link, contraste dos tokens), `JobsPage` (filtro `Select size="sm"`, `CodeBlock`), `ApiKeysPage` (modal/token), `LoginPage` (login local/Cognito), `WorkerHealthPage` (loading/estados + `FailureDetailsModal`).
- **Validação visual/keyboard:** todas as rotas/componentes da matriz §6.2 do plano em 1440/1024/768/390; `prefers-reduced-motion`; `npm run format`, `lint`, `build`, `test`.

## 8. Condições para liberação (obrigatórias antes de codar/mesclar)

1. **Checkbox/Endpoints:** na F1, migrar os 6 `Checkbox` de `EndpointsPage.tsx` junto com a remoção do export nativo (ou manter export compatível até a migração) e ajustar handlers/eventos; validar build.
2. **Lockfile:** atualizar `frontend/package-lock.json` ao adicionar as devDependencies de teste; validar `npm ci`, `npm run lint`, `npm run build`, `npm test`.
3. **Setup de testes:** criar `src/test/setup.ts`, configurar `setupFiles`/mocks no `vitest.config.ts` e confirmar que o teste de regra ESLint continua passando.
4. **Cores em superfície escura:** não trocar `emerald-200`/`amber-200` por tokens escuros sem garantir contraste no hero navy; documentar/implementar tokens on-dark e validar visualmente.
5. **Hex CSS:** converter apenas para tokens de valor idêntico ou criar tokens documentados; anexar screenshots antes/depois das utilidades afetadas.
6. **Modal:** tratar os 5 consumidores na mesma entrega (ou validar `twMerge` + scroll) e testar modais longos/Escape/foco; ConfirmDialog incluso.
7. **Ordem cross-repo:** sincronizar primitivas somente após a F1 do Atlas; anexar diff/checklist de paridade.
8. **Validação visual:** registrar screenshots/keyboard em `docs/implementation-plan/evidence/2026-12-15-ui-refinement/` para as rotas/estados críticos antes de liberar deploy.

## 9. Premissas e lacunas de evidência

- **Premissa:** o plano revisado será executado como escrito; qualquer alteração de escopo/API exige nova análise.
- **Lacuna:** não foi executado build/lint/test nem inspeção visual em navegador nesta análise (somente leitura); contagens e consumidores vieram de busca estática.
- **Lacuna:** comportamento de foco/scroll do novo `Modal` nos 5 consumidores e contraste dos tokens on-dark só serão confirmados com testes/manual e screenshots.
- **Lacuna:** impacto exato de tempo de CI/bundle não foi medido.

## 10. Próximo estágio

Impacto **liberado com condições**. O plano já está aprovado; antes de implementar, executar `implementation-standards-enforcement` conforme fluxo do repositório e cumprir as condições desta análise dentro dos PRs. Esta liberação não substitui aprovação do plano, standards enforcement nem execução dos testes.
