# Re-revisão independente — 60 — Padronização de UI/UX do WPP Connector

**Plano revisado:** `docs/implementation-plan/60-UI-UX-STANDARDIZATION-PLAN.md` (revisão 2, 2026-12-15)
**Revisão anterior:** `docs/implementation-plan/60-UI-UX-STANDARDIZATION-PLAN-REVIEW.md` — REJECTED
**Repositório/base:** `project/Atlas-Hub-Wpp-Connector`, `master`/`develop` em `f4f6dfb`; somente documentação alterada.
**Resultado:** **APPROVED** — os achados bloqueantes H1–H4 e os achados M1–M3/L1 da revisão anterior foram endereçados no plano revisado, com decisão registrada, contratos fechados, estratégia de testes decidida, matriz de cobertura e ordem de sincronização com o Atlas. Restam apenas observações não bloqueantes.

## 1. Verificação dos achados anteriores

| Achado | Status | Evidência na revisão 2 |
| --- | --- | --- |
| H1 — Decisão 0 aberta | Corrigido | §2 registra decisão idêntica ao Atlas: Roboto + raios 4/6/8/9999 + labels em caixa normal, com atualização de `DESIGN.md` e plano 23 na F0 |
| H2 — Contratos indefinidos | Corrigido | §4.1–§4.2 definem tokens de sombra/raio/altura/hex, `.btn-success`, `Button`/`Select` sizes, `Field`/`Input`/`Textarea`/`Checkbox`, `Modal` sizes com mapeamento das chamadas atuais, `Card variant`, `MetricTile`, `CodeBlock`/`CodeInline`/`CodeTextarea` e `DetailList`/`DetailRow` |
| H3 — Testes/dependências não resolvidos | Corrigido | §5 F1.1 decide `@testing-library/react` + `user-event` + `jest-dom` em devDependencies, `src/test/setup.ts` e `setupFiles`/mocks no `vitest.config.ts`; §7.1 lista casos obrigatórios; §7.2 define validação visual via navegador/Playwright MCP externo com screenshots; inclui `npm run format` |
| H4 — Sem matriz completa de rotas/componentes | Corrigido | §6.1 (requisitos → tarefas → verificação) e §6.2 (todas as rotas, páginas, shell/provedores e os 12 componentes worker-health com evidência/ação/verificação) |
| M1 — Evidências contraditórias | Corrigido | §3.1 qualifica hex: 0 em `.tsx`, tokens/utilitários em `index.css` com regra na F0; §3.5 cita os dois testes existentes (`client.test.ts` e `require-action-button-loading.test.js`) |
| M2 — Ordem de sincronização/ownership | Corrigido | §5 F1 registra pré-requisito de executar após a F1 do Atlas (ou release coordenado com diff/checklist), `CodeBlock`/`DetailList` sincronizados do Atlas e `MetricTile` como extensão específica do WPP |
| M3 — Conflito de aceite F1×F2/F3 | Corrigido | F1 ordena primitivas base → derivadas → testes; F2/F3 tratam páginas/estados; aceite da F1 restrito ao escopo da fase |
| L1 — Formatação/documentação incompletas | Corrigido | F4 inclui `npm run format`, nomeia `DESIGN.md`, plano 23, novo `61-UI-UX-STANDARDIZATION-IMPLEMENTATION.md` e `CHANGELOG.md` |

## 2. Checagem de novas contradições

- A matriz §6.2 está alinhada às evidências verificadas (48 `.tsx`, 8 páginas com `/queue`/`/dlq` compartilhando `QueuePage`, 12 componentes worker-health, 1 `<button>` cru em `EndpointsPage:1548`, `emerald/amber` em `ConnectionPage`).
- `MetricTile` foi restringida aos painéis de métrica (`WorkerHealthSummaryCard`, `WorkerQueuePanel`, `WorkerDlqPanel`); `WorkerHealthChecks` usa linha tokenizada `rounded-md`, sem forçar métrica onde não há.
- O mapeamento de `Modal size` (`2xl`, `3xl`, `5xl`, `md`) é coerente com os `max-w-*` atuais e com o contrato 1:1 definido na §4.2.
- A ordem Atlas→WPP elimina o risco de o WPP criar primitivas genéricas com contrato divergente.

## 3. Rastreabilidade, arquitetura e testes

- Cobertura de requisitos: todos os itens do pedido têm tarefa e verificação na §6.1/§6.2.
- Arquitetura/padrões: sem alteração de backend/API/autenticação/filas; respeita `AGENTS.md` (imports `@/`, sem comentários, condições nomeadas, sem magic numbers/strings em produção, documentação/changelog); dependências de teste restritas a `devDependencies` e justificadas.
- Testes: dependência/configuração decididas, casos por primitiva/fluxo definidos, testes existentes preservados e validação visual com roteiro/screenshots.

## 4. Observações não bloqueantes

- Atualizar `package-lock.json` no mesmo PR da F1 ao adicionar as devDependencies de teste.
- Confirmar na implementação que o `eslint` do WPP aceita os arquivos de teste com as regras customizadas (testes são exceção às regras de magic numbers/strings/condições nomeadas/funções inline, mas imports devem permanecer via `@/`).
- Manter o diretório de evidências enxuto (screenshots representativos por fase/rota).

## 5. Próximo estágio

Plano **aprovado** para implementação. Seguir o fluxo do repositório (impact analysis/standards enforcement quando aplicável) e implementar em PRs incrementais por fase; a F1 do WPP deve aguardar a F1 do Atlas. Sem commit/push/deploy sem autorização explícita.
