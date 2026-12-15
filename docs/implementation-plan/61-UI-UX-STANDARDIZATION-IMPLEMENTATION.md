# 61 — Implementação da padronização de UI/UX do admin

**Plano:** `docs/implementation-plan/60-UI-UX-STANDARDIZATION-PLAN.md` (revisão 2)
**Data:** 2026-12-15
**Status:** implementação parcial registrada no working tree; sem commit/push/deploy.

## Motivo e decisão

Aplicar a Decisão 0 aprovada (Roboto; raios 4/6/8/9999; labels em caixa normal) e sincronizar as primitivas com o Atlas-Hub-V2, eliminando divergências de modal, field/checkbox, tokens e estilos ad hoc.

## O que mudou

- **Tokens/Tailwind:** `frontend/tailwind.config.js` e `frontend/src/styles/index.css` com raios 4/6/8/9999, sombras `sm/card/card-lift/modal`, animações de overlay/popover, alturas `sm/md/lg`, `.btn-success`, transições específicas e tokens exatos para hex de utilidades (`--navy-deep`, `--gold-bright`, `--gold-text`, `--gold-hover`, `--green-accent`, `--bg-soft`).
- **Primitivas sincronizadas do Atlas:** `Modal` (tamanhos sm…5xl, corpo rolável, header fixo, `IconButton`), `Field`/`Input`/`Textarea` (sem Checkbox nativo; `invalid`/`describedBy`), `Checkbox` custom, `Select` (`size`, `invalid`, `describedBy`, animação de popover), `Button` (`.btn-success`), `Card` (`variant="navy"`), `SkeletonPage`/`SkeletonFilterBar`/`SkeletonCard`, `CodeBlock`/`CodeInline`/`CodeTextarea`, `DetailList`/`DetailRow`.
- **Nova primitiva WPP:** `MetricTile` em `frontend/src/components/ui/metric-tile`, com teste.
- **Telas/worker health:** `EndpointsPage` migrou os 6 Checkboxes para o componente custom, botão da linha expansível para `Button`, modais para `size`, blocos de JSON/texto para `CodeBlock`; `ConnectionPage` usa `Card variant="navy"` e tokens de status com contraste em fundo escuro; `Layout`/`AuthShell` usam raio pill/backdrop padrão; `WorkerHealthSummaryCard`/`WorkerQueuePanel`/`WorkerDlqPanel` usam `MetricTile`; `WorkerHealthChecks` usa raio tokenizado; `FailureDetailsModal` usa `Modal size="2xl"`, `DetailList`/`DetailRow` e `CodeBlock`; `JobsPage` usa `Select size="sm"`.
- **Raios:** classes arbitrárias `rounded-[4px]/[6px]/[8px]/[10px]/[12px]/[9999px]` normalizadas para tokens Tailwind em `frontend/src`.
- **Testes/config:** adicionadas devDependencies `@testing-library/react`, `@testing-library/user-event`, `@testing-library/jest-dom`; criado `frontend/src/test/setup.ts`; `vitest.config.ts` com `setupFiles`, `restoreMocks`, `clearMocks`; testes novos para `Modal`, `MetricTile`, `Field`, `Select`.
- **Docs:** `frontend/DESIGN.md`, plano 23 e `CHANGELOG.md` atualizados.

## Validação executada

- `npm run build` — passou.
- `npm run lint` — passou (0 warnings).
- `npm test` com `VITE_API_BASE_URL=/dev VITE_AUTH_MODE=local` — 4 arquivos, 18 testes passando (o `.env.local` local aponta para a API de produção e faz o teste do client esperar `/dev/messages`; sem override o teste local falha por configuração de ambiente, não por esta mudança).
- `npx prettier --write` aplicado em `frontend/src`, `tailwind.config.js`, `vitest.config.ts`, `src/styles/index.css`.

## Riscos e pendências

- Validação visual/keyboard em navegador (1440/1024/768/390) e screenshots em `docs/implementation-plan/evidence/2026-12-15-ui-refinement/` ainda não executadas.
- Skeletons manuais de `ConnectionPage`/`EndpointsPage`/`DashboardPage`/`JobsPage` e ajustes finos de `ConnectionPage` (`animate-ping`/`animate-pulse` do QR) e raios residuais em `index.css`/páginas não foram totalmente migrados.
- Sincronização de primitivas depende do diff manual com o Atlas; revisar paridade antes de commit.
- Sem commit/push/deploy sem autorização explícita.

## Arquivos afetados (principais)

`frontend/tailwind.config.js`, `frontend/src/styles/index.css`, `frontend/src/components/ui/**`, `frontend/src/components/worker-health/**`, `frontend/src/components/{Layout,AuthShell}.tsx`, `frontend/src/pages/**`, `frontend/src/test/setup.ts`, `frontend/vitest.config.ts`, `frontend/package.json`, `frontend/package-lock.json`, `frontend/DESIGN.md`, `docs/implementation-plan/23-ATLAS-DESIGN-SYSTEM-ADMIN.md`, `docs/implementation-plan/61-UI-UX-STANDARDIZATION-IMPLEMENTATION.md`, `CHANGELOG.md`.
