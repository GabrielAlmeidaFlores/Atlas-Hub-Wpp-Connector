# 60 — Padronização de UI/UX do painel admin do WPP Connector

**Data:** 2026-12-15
**Revisão:** 2 (corrige achados da revisão independente: Decisão 0 registrada, contratos fechados, estratégia de testes decidida, matriz de cobertura e ordem de sincronização com o Atlas)
**Repositório:** `project/Atlas-Hub-Wpp-Connector`
**Base analisada:** `master`/`develop` em `f4f6dfb` (working tree limpo antes deste plano)
**Status:** planejado; nenhum código de aplicação alterado; pronto para re-revisão e implementação após aprovação.
**Escopo:** `frontend/src`, `frontend/src/styles/index.css`, `frontend/tailwind.config.js`, `frontend/index.html`, `frontend/package.json`/`package-lock.json` (devDependencies de teste), `frontend/vitest.config.ts`, `frontend/DESIGN.md`, testes de UI e evidências visuais em `docs/implementation-plan/evidence/`. Não altera backend, contratos de API, autenticação, filas ou regras de negócio.

## 1. Motivo e objetivo

O painel admin do WPP Connector já foi criado a partir do design system do Atlas-Hub-V2 e usa a maioria dos componentes de `frontend/src/components/ui`. A auditoria encontrou três grupos de inconsistência:

1. a fundação copiada do Atlas está dividida entre o que o DESIGN/plano 23 declara e o que o CSS/Tailwind aplica (radius 8, escala Tailwind 0, classes de animação inexistentes);
2. os componentes de UI do WPP ficaram em pontos diferentes do Atlas (`Modal` sem corpo rolável, `Checkbox` nativo dentro de `Field`, `EmptyState`/`Skeleton` divergentes), e os dois repositórios mantêm cópias manuais dos mesmos primitivos;
3. algumas telas e componentes de worker-health ainda têm exceções visuais: cores `emerald/amber` fora dos tokens `status-*`, raios arbitrários, skeletons manuais sem reproduzir o layout, um `<button>` cru, transições/animações ad hoc e métricas em caixas com estilos repetidos.

O objetivo é deixar o painel inteiro no mesmo padrão visual e de interação, sem redesenhar o produto, mantendo navy `#1B2B5E`, gold `#C49020`, logos e a paridade com o Atlas.

## 2. Decisão 0 — fundação visual (DECIDIDA em 2026-12-15, idêntica ao Atlas)

A divergência documentada foi analisada:

| Tema | Documento legado | Código atual | Decisão |
| --- | --- | --- | --- |
| Fonte | Plano 23 cita Roboto/Montserrat; `DESIGN.md` não fixa | Roboto em `index.html`, `tailwind.config.js` e `index.css` | **Adotar Roboto** |
| Raio | Plano 23: “radius 0 no chrome de produto” (`docs/implementation-plan/23-ATLAS-DESIGN-SYSTEM-ADMIN.md:28`) | `--radius: 8px`; `tailwind.config.js` mapeia a escala para 0; componentes usam `rounded-[8px]/[6px]/[4px]/[9999px]` | **Adotar raios 4px (`sm`), 6px (`md`), 8px (`default`), 9999px (`full`)** e corrigir o Tailwind |
| Labels | Não fixado no `DESIGN.md` | `.form-label` em caixa normal | **Adotar caixa normal** e documentar |

**Justificativa:** consolida o padrão já implementado nos componentes compartilhados e deve ser idêntico ao Atlas-Hub-V2 para manter paridade. A F0 atualiza `frontend/DESIGN.md` e o plano 23 para registrar tokens, contratos, motion e exceções. Não há decisão pendente antes de codar.

## 3. Evidências da auditoria

### 3.1 Fundação e tokens

- `frontend/src/styles/index.css` (1161 linhas) é a base copiada do CSS do Atlas, com os mesmos problemas: `--radius` 8px, escala Tailwind 0, `transition-all`, animações de modal/popover sem utilitário de saída, `prefers-reduced-motion` global no final.
- `frontend/tailwind.config.js` replica o tema do Atlas (cores, fontes, borderRadius 0, animações). O `index.html` carrega Roboto e Montserrat.
- `frontend/DESIGN.md` define princípios e componentes, mas não cobre raios/fontes/motion e não há teste que impeça regressão de classes/estilos.
- Hex no frontend WPP: **não há hex em `src/**/*.tsx`**; `src/styles/index.css` contém hex em definições de tokens (`:root`, linhas 8–28) e em utilitários de marca (ex.: `#001f4e`, `#ffffff`, gradientes). A F0 mantém hex apenas em tokens `:root`/gradientes de marca documentados e converte os demais em `var(--token)`.

### 3.2 Componentes de UI vs Atlas

| Componente | WPP atual | Divergência |
| --- | --- | --- |
| `Modal` | `frontend/src/components/ui/modal/index.tsx` | Não tem `max-h-[calc(100dvh-2rem)]`, layout flex column nem corpo `overflow-y-auto`; fechamento é `<Dialog.Close>` com classes cruas, não `IconButton` |
| `ConfirmDialog` | `confirm-dialog/index.tsx` | Já usa `Button`, mas mantém `rounded-[8px]` explícito no ícone/texto |
| `HelpHint` | `help-hint/index.tsx` | Já usa `IconButton` (o Atlas está atrás aqui) |
| `EmptyState` | `empty-state/index.tsx` | Tem `size`/`variant`, mas `rounded-[8px]` fixo |
| `Skeleton` | `skeleton/index.tsx` | Não tem `SkeletonFilterBar`, `SkeletonCard`, `SkeletonPage`; páginas montam skeletons manualmente |
| `Field` | `field/index.tsx` | Exporta `Field`, `Input`, `Textarea` e um `Checkbox` nativo (`<input type="checkbox">`), diferente do `Checkbox` custom do Atlas |
| `button`, `badge`, `card`, `alert`, `segmented-control`, `toggle-chip`, `icon-button`, `nav-button`, `tooltip`, `data-table`, `stat-card`, `toast-provider` | presentes | Precisam acompanhar os contratos/tokens unificados; `Button success` usa utilitário ad hoc; `SegmentedControl` usa raios 6/4 arbitrários |

A cópia manual já causou divergência: o WPP tem `Button`/`Card`/`Field`/`Alert`/`IconButton` que o Atlas não tem; o Atlas tem `Modal` com scroll e `SkeletonPage` que o WPP não tem.

### 3.3 Controles crus

- `<select>` nativo: **0** (o WPP já usa `Select` do Radix).
- `<input>`/`<textarea>` cru: apenas dentro de `components/ui/field/index.tsx` (esperado).
- `<button>` cru: 4 primitivas internas (`button`, `nav-button`, `segmented-control`, `toggle-chip`, esperado) + **1 violação em página**: `src/pages/EndpointsPage.tsx:1548` (linha expansível do histórico de requests).

### 3.4 Páginas e componentes com exceções visuais

- **`ConnectionPage.tsx`:** hero `section` com `rounded-[10px]`, `bg-navy`, `shadow-navy-sm` (linha 458); cores `emerald`/`amber` no status (linhas 466–467); skeletons manuais (linhas 415–450); `rounded-[8px]/[6px]/rounded-full` em 11 linhas; `animate-ping`/`animate-pulse` no modal de QR; transições/hover ad hoc.
- **`EndpointsPage.tsx`** (1686 linhas): `<button>` cru na linha 1548; `rounded-[6px]/[8px]` em blocos de formulário, JSON, histórico e `code` (linhas 877, 1168, 1358, 1519, 1547, 1654, 1658); `max-w-3xl`/`max-w-2xl`/`max-w-5xl`/`max-w-md` em `Modal` sem prop de tamanho; spinner inline `RefreshCw animate-spin` (linha 1536); skeleton manual com `Card`+`Skeleton` (linhas 843–860); blocos JSON/código sem primitiva compartilhada.
- **Worker health (`components/worker-health/*`):** `WorkerHealthSummaryCard`, `WorkerQueuePanel`, `WorkerDlqPanel` repetem caixas de métrica com `rounded-[6px] border border-border p-3`; `WorkerHealthChecks` repete linhas de check com `rounded-[6px]`; `WorkerActivityChart` usa `rounded-t-[3px]`; `WorkerStatusBanner`/`WorkerHealthSummaryCard` usam `Card className="p-0"` + cabeçalho `bg-muted/30 p-6`; cards com espaçamentos `mt-4`/`mt-5`/`p-6` variados; `FailureDetailsModal` usa `Modal max-w-2xl`, caixa de preview `rounded-[6px]` e `DetailRow` local.
- **`Layout.tsx` / `AuthShell.tsx`:** avatar `rounded-[9999px]` `h-8 w-8`; overlay mobile sem animação e com backdrop `bg-black/40` diferente do Modal (`bg-navy-dark/40 backdrop-blur-[2px]`); `AuthShell` card `rounded-[8px]`.
- **`JobsPage`, `QueuePage`, `ApiKeysPage`, `DashboardPage`, `LoginPage`:** `Select` de filtro com `h-9 py-1 text-xs` (sem tamanho oficial); `pre`/`code`/caixas de token com `rounded-[6px]` e fundos `bg-muted/30`/`bg-muted/40` variados; skeletons manuais; `Modal max-w-2xl` por `className`.

### 3.5 Contagem de estilos ad hoc e testes existentes

- `rounded-*` em 25 arquivos (58 linhas); a maioria `rounded-[8px]/[6px]/[9999px]`.
- Cores hard-coded em 1 arquivo (`ConnectionPage`, 2 linhas `emerald`/`amber`).
- Hex em `.tsx`: 0; hex em `index.css`: tokens/utilitários de marca (ver §3.1).
- Testes frontend existentes: `frontend/src/lib/api/client.test.ts` e `frontend/eslint-rules/require-action-button-loading.test.js` (teste de regra ESLint, não de UI). Não há testes de UI/componentes.

## 4. Sistema alvo

### 4.1 Fundação

- Aplicar a decisão registrada: Roboto + raios 4/6/8/9999 + labels em caixa normal.
- Sincronizar `frontend/tailwind.config.js`, `frontend/src/styles/index.css`, `frontend/index.html` e `frontend/DESIGN.md` com o Atlas (tokens, raios, sombras, alturas, motion, utilidades), ajustando apenas imports/aliases e o que for específico do WPP.
- Tokens de sombra/raio/altura idênticos ao plano do Atlas: `shadow-sm`, `shadow-card`, `shadow-modal`; raios 4/6/8/9999; alturas `sm` 36px / `md` 44px / `lg` 48px; hex permitido em `:root` e gradientes de marca documentados, demais cores via `var(--token)`.
- Criar utilitários de animação `animate-modal-in/out`, `animate-overlay-in/out`, `animate-popover-in/out` e `.animate-in` (220ms); remover classes mortas (`fade-in-0`, `zoom-in-95`, `animate-out`); trocar `transition-all` por transições específicas; manter `prefers-reduced-motion`.
- Unificar backdrop de overlays (`bg-navy-dark/40 backdrop-blur-[2px]`) e transições de painéis laterais/modais.

### 4.2 Contratos de componentes (sincronizados com o Atlas)

- **`Button`/`IconButton`:** variantes `primary|secondary|outline|ghost|danger|success|navy|gold|link`; tamanhos `sm` (`h-9 px-3 text-xs`), `md` (`h-11 px-5 text-sm`), `lg` (`h-12 px-7 text-base`), `icon` (`h-9 w-9 p-0`); `isLoading` troca ícone por `Spinner` e desabilita; `success` usa `.btn-success` (`@apply btn bg-status-success px-5 py-2.5 text-white hover:opacity-90`), sem utilitário ad hoc.
- **`Field`/`Input`/`Textarea`/`Select`/`Checkbox`:**
  - `Field` permanece composicional (`label?`, `htmlFor`, `hint?`, `error?`, `required?`, `className?`, `children`) e renderiza `id="${htmlFor}-hint"`/`id="${htmlFor}-error"`;
  - `Input`/`Textarea`: `invalid?`, `describedBy?`; aplicam `aria-invalid` e `aria-describedby`; caller passa `id={htmlFor}`;
  - remover o `Checkbox` nativo de `field/index.tsx`; usar o `Checkbox` custom (ícone check) do Atlas (`checked`, `onChange`, `label?`, `id?`, `disabled?`, `className?`, `ariaLabel?`, `invalid?`);
  - `Select`: mantém Radix; adicionar `size?: 'sm' | 'md'` (padrão `md`; `sm` = `h-9 py-1 text-xs`), `invalid?`, `describedBy?`; animação `animate-popover-in/out` e `shadow-modal`.
- **`Modal`:**
  - `size?: 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '3xl' | '4xl' | '5xl'` mapeando 1:1 para `max-w-sm`…`max-w-5xl` (padrão `lg`); `className` não deve carregar largura/altura/overflow;
  - painel `flex max-h-[calc(100dvh-2rem)] w-full flex-col rounded-[8px] border border-border bg-card p-6 shadow-modal`, header `shrink-0`, corpo `min-h-0 flex-1 overflow-y-auto overscroll-contain pr-1`; fechamento `<Dialog.Close asChild><IconButton label="Fechar" variant="outline">…</IconButton></Dialog.Close>`;
  - mapeamento das chamadas atuais: `FailureDetailsModal`/`ApiKeysPage`/`EndpointsPage` teste (`max-w-2xl` → `2xl`), `EndpointsPage` criação (`max-w-3xl` → `3xl`), `EndpointsPage` histórico (`max-w-5xl` → `5xl`), modal auxiliar `max-w-md` → `md`;
  - `ConfirmDialog` usa `Modal size="md"` + `Button`.
- **`Card`/`CardHeader`:** `Card` adiciona `variant?: 'default' | 'navy'` (padrão `default`; navy aplica `card-navy text-white`); `className` continua controlando padding (`p-5`/`p-6`/`p-0`), sem quebrar usos atuais.
- **`EmptyState`:** manter `size`/`variant`, usar raios/tokens oficiais.
- **`Skeleton`:** portar do Atlas `SkeletonPage`, `SkeletonFilterBar`, `SkeletonCard` (mesmos contratos/props do Atlas), com alturas `sm`/`md`; usar em todas as páginas com layout conhecido.
- **`MetricTile`** (primitiva específica do WPP em `components/ui/metric-tile`): `label: string`, `value: ReactNode`, `footer?: ReactNode`, `className?`; base `rounded-[6px] border border-border bg-card p-3`, label `text-[11px] text-muted-foreground`, valor `text-lg font-semibold text-foreground`, footer `mt-1`. Usado em `WorkerHealthSummaryCard`, `WorkerQueuePanel` e `WorkerDlqPanel`; `WorkerHealthChecks` usa linhas `rounded-[6px] border border-border p-3` (token `rounded-md`), sem forçar métrica onde não há.
- **`CodeBlock`/`CodeInline`/`CodeTextarea`** (sincronizados do Atlas, criados na F1 do Atlas): `CodeBlock({ children, className?, maxHeight?: 'sm'|'md'|'lg'|'none' })` com `<pre>` `overflow-auto rounded-[6px] border border-border bg-muted/30 p-3 font-mono text-xs text-foreground` e `max-h-48`/`max-h-80`/`max-h-[55vh]`; `CodeInline` `<code>` `rounded-[4px] border border-border bg-muted/40 px-1 py-0.5 font-mono text-[11px] text-foreground`; `CodeTextarea` para editor (não usado hoje no WPP, sincronizado por paridade).
- **`DetailList`/`DetailRow`** (sincronizados do Atlas): `DetailList` com `divide-y divide-border`; `DetailRow({ label, value, mono? })` grid `grid-cols-[130px_minmax(0,1fr)] gap-3 py-2 text-sm`; usado em `FailureDetailsModal` e blocos de token.
- **Sem Popover novo no WPP:** o painel não tem `DatePicker`/`LabelPicker`; `Select`/`Tooltip`/Dropdowns existentes permanecem Radix.

### 4.3 Movimento e interação

Mesmos tokens do Atlas: 150ms controles; modal/overlay 200ms entrada (`cubic-bezier(0.16, 1, 0.3, 1)`) / 150ms saída; popover/select/menu 160ms/120ms; `.animate-in` 220ms; progresso 300ms; animar opacidade/transform; spinners/skeletons sem animação decorativa extra; `prefers-reduced-motion` respeitado.

## 5. Fases de implementação

### F0 — Fundação e paridade de tokens

Arquivos: `frontend/src/styles/index.css`, `frontend/tailwind.config.js`, `frontend/index.html`, `frontend/DESIGN.md`, `docs/implementation-plan/23-ATLAS-DESIGN-SYSTEM-ADMIN.md`.

1. Aplicar a decisão registrada (Roboto + raios 4/6/8/9999 + labels caixa normal).
2. Corrigir escala de raios/sombras, alturas e utilitários de animação; remover classes mortas; normalizar hex de utilitários para `var(--token)` (manter tokens em `:root` e gradientes de marca documentados).
3. Atualizar `DESIGN.md` com tokens, contratos, motion e exceções; registrar que os primitivos genéricos são sincronizados a partir de `project/Atlas-Hub-V2/frontend/src/components/ui` e que `MetricTile` é específica do WPP.
4. Atualizar o plano 23 para o padrão real.

Aceite: `npm run build`/`lint`/`test` existentes passam; nenhuma classe de animação sem definição; tokens documentados.

### F1 — Sincronizar primitivas com o Atlas

**Pré-requisito de ordem:** a F1 do plano do Atlas-Hub-V2 cria `Popover`, `CodeBlock`/`CodeInline`/`CodeTextarea`, `DetailList`/`DetailRow`, `Modal` com tamanhos, `Field`/`Input`/`Textarea`/`Select`/`Checkbox` e `SkeletonPage`. A F1 do WPP deve ocorrer **depois** da F1 do Atlas (ou no mesmo release coordenado, com diff/checklist conferido contra os contratos da §4.3 do plano do Atlas). `MetricTile` é criada e mantida no WPP.

Arquivos: `frontend/src/components/ui/**`, `frontend/src/test/setup.ts` (novo), `frontend/vitest.config.ts`, `frontend/package.json`/`package-lock.json` (devDependencies de teste), testes `frontend/src/components/ui/**/*.test.tsx`.

1. **Dependências de teste (decidido):** adicionar em `devDependencies` `@testing-library/react`, `@testing-library/user-event` e `@testing-library/jest-dom`; criar `src/test/setup.ts` com `import '@testing-library/jest-dom/vitest'`; em `vitest.config.ts`, adicionar `setupFiles: './src/test/setup.ts'`, `restoreMocks: true`, `clearMocks: true` (espelhando o Atlas).
2. **Primitivas base, em ordem:** `Button`/`IconButton` (`.btn-success`), `Field`/`Input`/`Textarea` (sem Checkbox nativo), `Checkbox` custom, `Select` (`size`/`invalid`/`describedBy`/animação), `Modal` (contrato §4.2), `ConfirmDialog`, `SegmentedControl`/`ToggleChip`/`NavButton`/`Badge`/`Alert`/`Card` (`variant`)/`StatCard`/`Tooltip`/`ToastProvider`, `Skeleton` (+ `SkeletonPage`/`SkeletonFilterBar`/`SkeletonCard`).
3. **Primitivas derivadas:** sincronizar `CodeBlock`/`CodeInline`/`CodeTextarea` e `DetailList`/`DetailRow` do Atlas; criar `MetricTile` específica do WPP.
4. **Testes de componentes:** `Button` loading/disabled/variantes; `Field`/`Input` erro/hint/aria; `Select` teclado/empty/disabled/`size="sm"`; `Checkbox` toggle/disabled; `Modal` Escape/foco/scroll/conteúdo alto/tamanhos; `ConfirmDialog`; `Skeleton`; `MetricTile`; `CodeBlock`/`DetailList`.
5. Executar os testes existentes (`src/lib/api/client.test.ts` e `eslint-rules/require-action-button-loading.test.js`) sem regressão.

Aceite: paridade de contrato documentada no `DESIGN.md`; primitivas sem estilos ad hoc; testes de UI novos e existentes passando.

### F2 — Telas com exceções visuais

1. **`src/pages/ConnectionPage.tsx`**
   - trocar `emerald`/`amber` por tokens `status-success`/`status-warning` e `Badge`/classes semânticas;
   - substituir hero `rounded-[10px]` por `Card variant="navy"` (com padding `p-6 sm:p-8`) e remover raios arbitrários dos cartões/itens;
   - substituir skeleton manual por composição `SkeletonPage`/`SkeletonCard` fiel ao grid (mesmo grid `xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]`, hero + 2 cards laterais);
   - trocar `animate-ping`/`animate-pulse` do QR por `Spinner`/estados padrão;
   - padronizar `EmptyState`, botões copiar/revogar e modais QR/link com `Modal`/`Button` oficiais;
   - remover transições/hover ad hoc.
2. **`src/pages/EndpointsPage.tsx`**
   - trocar `<button>` da linha expansível (linha 1548) por `Button` ghost ou `IconButton` com `aria-expanded`;
   - usar `FormSection` nos blocos de formulário/variantes/envs/webhooks e `Card`/`CardHeader` na lista;
   - usar `CodeBlock`/`CodeInline` para JSON/teste/histórico e `DetailList` quando couber;
   - aplicar `Modal size`: criação `3xl`, teste `2xl`, histórico `5xl`, auxiliar `md`; remover `max-w-*` de `className`;
   - trocar skeleton manual por `SkeletonPage`/`SkeletonCard` fiel à lista de endpoints;
   - substituir spinner inline por `Spinner`/estado de `Button`;
   - reduzir `rounded-[...]` a tokens.
3. **`src/components/worker-health/*`**
   - `WorkerHealthSummaryCard`, `WorkerQueuePanel`, `WorkerDlqPanel`: substituir caixas de métrica repetidas por `MetricTile`;
   - `WorkerHealthChecks`: manter linhas de check com `rounded-md border border-border p-3` (token 6px) e `Badge`/ícones padrão;
   - padronizar `Card`/`CardHeader` e espaçamentos (`p-6`, `mt-4`/`mt-5` únicos);
   - `WorkerActivityChart`: manter gráfico, alinhar barras/raios/tooltips aos tokens;
   - `FailureDetailsModal`: usar `DetailList`/`DetailRow`, `CodeBlock maxHeight="sm"` para preview e `Modal size="2xl"`;
   - manter `EmptyState size="sm" variant="plain"`.
4. **`Layout.tsx` e `AuthShell.tsx`**
   - avatar com raio pill/token (`rounded-full` = 9999 após F0), `h-8 w-8`;
   - overlay mobile com animação/backdrop padrão do Modal (`bg-navy-dark/40 backdrop-blur-[2px]`);
   - `AuthShell` usando tokens de card/raio, preservando composição de login.
5. **`JobsPage`, `QueuePage`, `ApiKeysPage`, `DashboardPage`, `LoginPage`, `WorkerHealthPage`**
   - `JobsPage`: `Select size="sm"` no filtro; `pre` → `CodeBlock`; skeleton manual → `SkeletonPage`/cards fiéis;
   - `ApiKeysPage`: `Modal size="2xl"`, blocos de token com `CodeBlock`/`DetailList`, skeleton via `SkeletonPage` se aplicável;
   - `QueuePage`/`DashboardPage`/`WorkerHealthPage`: skeletons manuais → `SkeletonPage`/`SkeletonStats`/`SkeletonTable` fiéis, mantendo colunas/alturas;
   - `LoginPage`: manter composição `AuthShell`, validar `Field`/`Input`/`Button`/`Alert` e foco;
   - revisar `Alert`/`EmptyState`/`Badge`/`Spinner` para consistência.

Aceite: zero `<button>` cru em páginas; zero `emerald/amber`; zero `rounded-[...]` ad hoc fora de tokens/exceções documentadas; todas as páginas/componentes da §6.2 com loading fiel; modais com scroll/foco/teclado e tamanhos oficiais.

### F3 — Revisão de shells, estados e acessibilidade

1. Conferir `PageHeader`, `page-content`, `DataTable`/`StatCard`, `ToastProvider`, `ConfirmProvider` em todas as rotas da §6.2.
2. Validar estados default/hover/focus/disabled/loading/empty/error/success em formulários, tabelas e cards.
3. Testar teclado: navegação da sidebar/mobile, modais (Escape/foco), selects, botões de ação, toasts.
4. Registrar verificação visual em 1440×900, 1024×768, 768×1024 e 390×844 e `prefers-reduced-motion` conforme §7.

### F4 — Documentação e validação final

1. Atualizar `frontend/DESIGN.md`, `docs/implementation-plan/23-ATLAS-DESIGN-SYSTEM-ADMIN.md`, criar `docs/implementation-plan/61-UI-UX-STANDARDIZATION-IMPLEMENTATION.md` com motivo, decisão, o que mudou, validação, riscos e arquivos afetados, e atualizar `CHANGELOG.md` (exigência do `AGENTS.md`).
2. Rodar `cd frontend && npm run format && npm run lint && npm run build && npm test`; backend não é alterado, mas validar que o build do frontend continua compatível com os contratos existentes.
3. Registrar evidências visuais/keyboard em `docs/implementation-plan/evidence/2026-12-15-ui-refinement/`.

## 6. Matrizes de rastreabilidade e cobertura

### 6.1 Requisitos → tarefas → verificação

| Requisito de origem | Tarefa(s) | Verificação |
| --- | --- | --- |
| Análise completa do frontend WPP | §3 + §6.2 | Inventário conferido por grep e matriz de rotas/componentes |
| Padronizar todas as telas/componentes | F1–F3 + §6.2 | Checklist visual/keyboard por rota/componente nos 4 breakpoints + critérios de pronto |
| Selectboxes padronizados | F1 `Select` (`size`/invalid/aria) + F2 `JobsPage` | Testes `Select` + `grep <select` zero em páginas |
| Modais | F1 `Modal`/`ConfirmDialog` + F2 mapeamento de tamanhos | Testes de foco/Escape/scroll/tamanho + teclado manual |
| Inputs/checkboxes/Field | F1 `Field`/`Input`/`Textarea`/`Checkbox` | Testes de aria/invalid + testes de Login/Endpoints |
| Transições/animações/reduced motion | F0 tokens/motion + F1/F2 aplicação | `grep` classes mortas zero; teste manual reduced motion; screenshots |
| Cores/raios/tokens/hex | F0 tokens + F2 Connection/worker/telas | `grep` `emerald/amber` zero; `rounded-[` reduzido; checklist visual |
| Skeletons fiéis ao layout | F1 `SkeletonPage` + F2 páginas | Lista da §6.2 conferida; inspeção visual loading vs final |
| Documentação e testes | F4 + §7 | `npm run format/lint/build/test` e docs/CHANGELOG atualizados |

### 6.2 Matriz completa de rotas/páginas e componentes

| Rota/arquivo | Evidências atuais | Ação | Verificação |
| --- | --- | --- | --- |
| `/login` — `src/pages/LoginPage.tsx` | Usa `AuthShell`, `Field`/`Input`/`Button`/`Alert`; sem estilos ad hoc relevantes | F1 (componentes sincronizados) + F3 revisão | Teclado/foco, login local/Cognito, 4 breakpoints |
| `/` — `src/pages/DashboardPage.tsx` | `SkeletonStats` + 3 `Card` com skeletons manuais; 3 `rounded-[4px]` em skeleton | F2.5: `SkeletonPage`/composição fiel; tokens | Loading vs final sem salto; visual 4 breakpoints |
| `/connection` — `src/pages/ConnectionPage.tsx` | `emerald/amber`, `rounded-[10px]`, 11 `rounded-*`, 14 `Skeleton`, `animate-ping/pulse` | F2.1 completo | Screenshots loading/conectado/desconectado; modal QR; teclado |
| `/queue` e `/dlq` — `src/pages/QueuePage.tsx` | `SkeletonStats`, 2 `Skeleton`, `Card`/`DataTable`; sem controle cru | F2.5: composição de skeleton fiel; revisão de estados | Visual fila/DLQ com e sem itens; loading |
| `/jobs` — `src/pages/JobsPage.tsx` | `Select` com `h-9 py-1 text-xs`; `pre rounded-[6px]`; 8 `Skeleton`; 2 `rounded-*` | F2.5: `Select size="sm"`, `CodeBlock`, skeleton fiel | Filtro/teclado; loading; visual |
| `/worker` — `src/pages/WorkerHealthPage.tsx` + `components/worker-health/*` | Página com 3 `Skeleton`; 12 componentes com caixas/raios/espaçamentos variados | F2.3 + skeleton fiel da página | Loading vs final; estados saudável/degradado/crítico; modal falha |
| `/endpoints` — `src/pages/EndpointsPage.tsx` | 1 `<button>` cru (l.1548), 8 `rounded-*`, 9 `Skeleton`, 4 `max-w-*`, spinner inline `animate-spin` | F2.2 completo + `Modal size` 3xl/2xl/5xl/md | Criar/editar/testar/histórico; teclado; loading; visual |
| `/api-keys` — `src/pages/ApiKeysPage.tsx` | `Modal max-w-2xl`, `rounded-[8px]/[6px]`, 1 `Skeleton` | F2.5: `Modal size="2xl"`, `CodeBlock`/`DetailList`, skeleton | Criar/revogar/copiar token; modal; visual |
| Shell — `src/components/Layout.tsx`, `AuthShell.tsx`, `ProtectedRoute.tsx` | Avatar `rounded-[9999px]`, overlay mobile `bg-black/40` sem animação, `AuthShell` card `rounded-[8px]` | F2.4 + F3 | Navegação desktop/mobile, foco, overlay, login |
| Provedores — `ConfirmProvider`, `ToastProvider` | Dependem de `Modal`/`Button`/`IconButton` | F1/F3 | Confirmação destrutiva, toasts, foco/Escape |

**Componentes worker-health (12):**

| Componente | Evidência | Ação | Verificação |
| --- | --- | --- | --- |
| `FailureDetailsModal.tsx` | `Modal max-w-2xl`, preview `rounded-[6px]`, `DetailRow` local | `Modal size="2xl"`, `DetailList`/`DetailRow`, `CodeBlock` | Modal com job/DLQ, teclado, scroll |
| `WorkerActivityChart.tsx` | `rounded-t-[3px]`, barras próprias | Alinhar raios/tooltips a tokens | Gráfico vazio/preenchido, visual |
| `WorkerDlqPanel.tsx` | 3 `rounded-[6px]` em métricas/lista | `MetricTile` + tokens | Contagens/lista/modal, visual |
| `WorkerFailuresPanel.tsx` | `Card`/`EmptyState`/`WorkerJobsTable` ok | Revisão de espaçamento/tokens | Lista cheia/vazia/truncada |
| `WorkerHealthChecks.tsx` | Linha `rounded-[6px]` | Linha com `rounded-md` tokenizado; `Badge`/ícones | Checks PASS/WARN/FAIL/UNKNOWN |
| `WorkerHealthSummaryCard.tsx` | 3 caixas `rounded-[6px]`, skeleton local | `MetricTile`, skeleton fiel ao card | Loading/indisponível/saudável/degradado/crítico |
| `WorkerJobsTable.tsx` | `DataTable`/`Badge`/`Button` ok | Revisão de tokens/colunas | Tabela vazia/cheia; ação detalhes |
| `WorkerKpiGrid.tsx` | `StatCard`s ok | Revisão de acentos/valores | 5 KPIs; loading via página |
| `WorkerQueuePanel.tsx` | 3 caixas `rounded-[6px]` | `MetricTile`, link/button tokenizados | Fila disponível/indisponível/crítica |
| `WorkerStatusBanner.tsx` | `Card p-0`, `rounded-[8px]` ícone, header `bg-muted/30 p-6` | Padronizar com `Card`/`CardHeader` e tokens | Status/cache/refresh; teclado |
| `WorkerStuckJobsPanel.tsx` | `Card`/`EmptyState`/`WorkerJobsTable` ok | Revisão de espaçamento/tokens | Lista cheia/vazia/truncada |

### 6.3 Inventário de arquivos afetados

- Fundação: `frontend/src/styles/index.css`, `frontend/tailwind.config.js`, `frontend/index.html`, `frontend/DESIGN.md`.
- UI: `frontend/src/components/ui/*` (25 arquivos atuais + novos `metric-tile`, `code-block`, `detail-list`, `popover` não necessário no WPP) e novos testes.
- Telas: `frontend/src/pages/{ConnectionPage,EndpointsPage,JobsPage,QueuePage,ApiKeysPage,DashboardPage,LoginPage,WorkerHealthPage}.tsx`.
- Worker health: `frontend/src/components/worker-health/*` (12 componentes).
- Shells: `frontend/src/components/{Layout,AuthShell}.tsx`, `ProtectedRoute.tsx`.
- Testes/config: `frontend/src/test/setup.ts` (novo), `frontend/vitest.config.ts`, `frontend/package.json`, `frontend/package-lock.json`, `frontend/src/**/*.test.tsx`.
- Docs: `frontend/DESIGN.md`, `docs/implementation-plan/23-ATLAS-DESIGN-SYSTEM-ADMIN.md`, `docs/implementation-plan/60-UI-UX-STANDARDIZATION-PLAN.md`, `docs/implementation-plan/61-UI-UX-STANDARDIZATION-IMPLEMENTATION.md` (novo), `CHANGELOG.md`.

## 7. Testes e validação

### 7.1 Estratégia decidida

- **Testes de componentes:** adicionar `@testing-library/react`, `@testing-library/user-event` e `@testing-library/jest-dom` em `devDependencies` + `src/test/setup.ts` + `setupFiles` no `vitest.config.ts` (justificado no plano/changelog; sem impacto em produção).
- **Casos obrigatórios:** `Button`/`IconButton` (loading/disabled/variantes), `Field`/`Input`/`Textarea` (erro/hint/aria), `Select` (teclado/empty/disabled/size), `Checkbox` (toggle/disabled), `Modal` (Escape/foco/scroll/conteúdo alto/tamanhos), `ConfirmDialog`, `SkeletonPage`/`MetricTile`/`CodeBlock`/`DetailList`, e fluxos de `EndpointsPage` (abrir/fechar histórico, expandir linha via botão acessível), `ConnectionPage` (modal QR/link) e `JobsPage` (filtro).
- **Testes existentes:** manter `frontend/src/lib/api/client.test.ts` e `frontend/eslint-rules/require-action-button-loading.test.js` passando.
- **Comandos:** `cd frontend && npm run format && npm run lint && npm run build && npm test`.

### 7.2 Validação visual e manual (sem adicionar Playwright ao projeto)

- Usar navegador/Playwright MCP externo ao build para capturar screenshots em 1440×900, 1024×768, 768×1024 e 390×844 das rotas/estados da §6.2, salvando antes/depois em `docs/implementation-plan/evidence/2026-12-15-ui-refinement/`.
- Checklist manual: Tab/Shift+Tab, Enter/Space/Escape, foco visível, zoom 200%, `prefers-reduced-motion`, contraste, ausência de overflow/clipping, estados default/hover/focus/disabled/loading/empty/error/success.
- Sem commit/push/deploy automático; cada fase pode ser entregue em PR próprio.

## 8. Riscos e mitigação

- **Paridade manual entre repos:** a F1 do WPP depende da F1 do Atlas (ordem registrada na §5); sincronizar com checklist/diff no `DESIGN.md`; `MetricTile` é extensão específica do WPP documentada.
- **`EndpointsPage` e `ConnectionPage` grandes/críticas:** migrar por blocos com testes de fluxo (criar/editar/testar endpoint, gerar link/QR) e validação manual; não alterar lógica de formulário/API.
- **Dependências de teste:** adicionar somente em `devDependencies`, atualizar lockfile e justificar no documento de implementação/changelog.
- **Mudança de raio/fonte/tokens:** decisão já registrada; validar screenshots por fase.
- **Regras ESLint rígidas do WPP:** imports via `@/`, sem comentários, condições nomeadas, sem magic numbers/strings em produção; qualquer refatoração deve respeitar isso.
- **Sem commit/push/deploy sem autorização explícita.**

## 9. Critérios de pronto

- Decisão 0 aplicada e idêntica ao Atlas; `DESIGN.md`/plano 23 alinhados.
- Primitivas sincronizadas com o Atlas (Modal com scroll + IconButton + tamanhos, Field sem Checkbox nativo, Select com size, SkeletonPage, CodeBlock/DetailList) e testadas; `MetricTile` documentada como extensão WPP.
- Zero `<button>`/`<select>`/`<input>`/`<textarea>` cru fora de `components/ui` e exceções documentadas.
- Zero cores `emerald/amber` fora de tokens; raios/transições/tokens/hex de utilitários consistentes; skeletons fiéis ao layout; modais com foco/Escape/scroll/tamanho oficial; todas as rotas/componentes da §6.2 verificados.
- `npm run format`, `npm run lint`, `npm run build`, `npm test` passando; evidências visuais/keyboard registradas; `CHANGELOG.md` e documento de implementação atualizados.
