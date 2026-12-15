# Revisão independente — 60 — Padronização de UI/UX do WPP Connector

**Plano revisado:** `docs/implementation-plan/60-UI-UX-STANDARDIZATION-PLAN.md` (versão única, 2026-12-15)
**Repositório/base:** `project/Atlas-Hub-Wpp-Connector`, `master`/`develop` em `f4f6dfb`; o plano é untracked e não há alteração de código de aplicação.
**Requisito de origem:** análise completa dos frontends Atlas-Hub-V2 e WPP Connector e criação de planos para padronizar todas as telas/componentes (selectboxes, modais, inputs, animações/transições etc.).
**Escopo da revisão:** plano, repositório em modo somente leitura, `AGENTS.md` da raiz, `frontend/DESIGN.md`, `docs/implementation-plan/23-ATLAS-DESIGN-SYSTEM-ADMIN.md`, scripts/configurações de teste e componentes do frontend.
**Limitações:** não foi executada validação visual em navegador nem build/testes; a revisão verificou o plano contra arquivos, símbolos, scripts e evidências citadas.
**Resultado geral:** **REJECTED** — o diagnóstico é em grande parte procedente e o escopo está alinhado ao pedido, mas há decisão de produto aberta, contratos de novas primitivas sem definição executável, dependência/estratégia de testes não resolvida e ausência de matriz de cobertura página × problema × verificação.

## 1. Achados (ordenados por severidade)

### H1 — Decisão 0 de fundação visual continua aberta e é bloqueante
- **Severidade:** High (bloqueia implementação)
- **Evidência:** o plano declara a Decisão 0 como bloqueante e compartilhada com o Atlas (`§2`), sem escolha registrada. O repositório confirma a contradição: `docs/implementation-plan/23-ATLAS-DESIGN-SYSTEM-ADMIN.md:28` afirma “radius 0 no chrome de produto” e `:30` cita Roboto/Montserrat; `frontend/src/styles/index.css` define `--radius: 8px`; `frontend/tailwind.config.js` mapeia a escala de raio para 0; os componentes usam `rounded-[8px]/[6px]/[4px]/[9999px]`. A mesma decisão precisa ser tomada no Atlas-Hub-V2.
- **Impacto:** F0–F4 mudam de alvo visual, diff e critérios de aceite conforme a escolha; implementar antes da decisão gera retrabalho e divergência entre os dois painéis.
- **Remediação:** registrar a decisão aprovada (preferencialmente Roboto + raios 4/6/8/9999, como recomendado) no plano/ADR, de forma idêntica ao Atlas; só então atualizar `frontend/DESIGN.md`, plano 23, CSS e Tailwind.
- **Bloqueia?** Sim.

### H2 — Contratos das novas primitivas e de alterações de API estão indefinidos
- **Severidade:** High (bloqueia F1/F2)
- **Evidência:** o plano manda criar `MetricTile`/`MiniStat`, `CodeBlock`, `DetailList`/`DetailRow` “ou equivalentes” (`§4.2`, `§5 F1.2`) sem props, variantes, estados, semântica HTML, acessibilidade, estilos/tokens exatos ou testes. Também deixa em aberto:
  - `Card` “adicionar variante/uso para hero navy” e `padding` consistente (`§4.2`);
  - `Modal` “tamanhos oficiais `sm|md|lg|xl|2xl` (ou prop `size`)” sem mapear larguras/alturas;
  - `Button success` via `.btn-success` “ou combinação tokenizada” (`§4.2`);
  - `Select` “usar `size=\"sm\"` oficial ... ou manter `h-9` via classe sancionada” (`§5 F2.5`), mas o `Select` atual não tem prop `size` e a F1 não define adicioná-la.
- **Impacto:** o implementador precisa inventar APIs, variantes e comportamento visual; as decisões podem divergir do Atlas e quebrar a paridade que o plano promete.
- **Remediação:** incluir na F1 tabela de contrato para cada primitiva (props, variantes, tamanhos, estados, acessibilidade, tokens e testes). Decidir explicitamente `size` do `Select`, variante navy de `Card`, `.btn-success`, tamanhos de `Modal` e nomes/APIs finais das primitivas novas; remover “ou equivalente”/“se necessário”.
- **Bloqueia?** Sim.

### H3 — Estratégia de testes de UI e dependências não resolvidas
- **Severidade:** High (bloqueia aceite de regressão)
- **Evidência:** `§5 F1.3` deixa em aberto adicionar `@testing-library/react` + `@testing-library/user-event` “ou, se não aprovado, testes com `react-dom/test-utils` + `act`”. Hoje `frontend/package.json` não tem `@testing-library/*`; `frontend/vitest.config.ts` usa `jsdom` e `include` de testes, mas não tem setup file para cleanup/matchers. O plano também trata Playwright como “opcional/recomendado ... se o pipeline permitir” (`§5 F4.3`), sem comando/roteiro executável, e não lista os testes existentes afetados (há `frontend/src/lib/api/client.test.ts` e `frontend/eslint-rules/require-action-button-loading.test.js`).
- **Impacto:** os testes de componentes previstos na F1 não têm dependência, configuração e critérios fechados; a validação visual pode não acontecer ou ficar subjetiva; regressões em `ConnectionPage`/`EndpointsPage` não têm rede de segurança definida.
- **Remediação:** decidir agora a abordagem de testes (recomendado adicionar `@testing-library/react` + `@testing-library/user-event` em `devDependencies` e `setupFiles` no `vitest.config.ts`; alternativa sem dependência deve vir com exemplo de harness e limitações). Definir roteiro de validação visual com comandos ou checklist manual com screenshots; listar casos de teste por primitiva e fluxos críticos (endpoints, conexão/QR/link, jobs, API keys, worker health).
- **Bloqueia?** Sim.

### H4 — Ausência de matriz de cobertura página/componente × problema × ação × verificação
- **Severidade:** High (bloqueia o critério “todas as telas e componentes”)
- **Evidência:** o plano lista grupos de arquivos e inventário em `§6`, mas não enumera todas as rotas/páginas (8 páginas, com `/queue` e `/dlq` compartilhando `QueuePage`, `WorkerHealthPage`, etc.) nem os 12 componentes de `worker-health` com problema/ação/aceite individual. A F3.1 cita rotas para conferência, porém sem checklist de problemas e critérios de aceite por rota; não há matriz requisito→tarefa→teste.
- **Impacto:** não é demonstrável que o pedido de análise/padronização completa foi atendido; componentes de worker-health e todas as páginas podem ser parcialmente revisados sem que o aceite detecte omissões.
- **Remediação:** adicionar apêndice com matriz de todas as rotas/páginas e componentes compartilhados (arquivo, problemas encontrados, fase/tarefa, teste/validação), e matriz de requisitos do pedido (selects/modais/inputs/transições/componentes) → tarefa → verificação.
- **Bloqueia?** Sim.

### M1 — Evidências do plano têm afirmações contraditórias com o repositório
- **Severidade:** Medium
- **Evidência:**
  - `§3.5` afirma “Nenhum hex hard-coded no frontend do WPP”; `frontend/src/styles/index.css` contém hex em tokens e utilidades (ex.: `--navy: #1b2b5e`, `#001f4e`, `#ffffff`, `#e2e8f0`), embora não haja hex em `.tsx`. A afirmação precisa ser qualificada (`src/**/*.tsx`) e o plano deve tratar os hex do CSS/landing utilities.
  - `§3.5` afirma “Sem testes de UI/componentes hoje; existe apenas `src/lib/api/client.test.ts`”; existe também `frontend/eslint-rules/require-action-button-loading.test.js` (teste de regra ESLint, não de UI), então “existe apenas” é falso como escrito.
- **Impacto:** a auditoria perde precisão e pode deixar hex do CSS fora do escopo de padronização sem decisão explícita.
- **Remediação:** corrigir as afirmações no plano (qualificar `src/**/*.tsx` vs `index.css`; citar os dois testes existentes) e incluir no escopo a decisão sobre hex em tokens/utilitários CSS.
- **Bloqueia?** Não, mas corrigir antes da implementação.

### M2 — Ordem de sincronização entre Atlas e WPP e ownership das novas primitivas não está definida
- **Severidade:** Medium
- **Evidência:** `§3.2`/`§5 F0.3` dizem que o Atlas é a fonte canônica e o WPP sincroniza por checklist/diff, mas o Atlas planeja `CodeBlock`/tokens de código só na F5 e não planeja `MetricTile`/`DetailList`; o WPP planeja criar `MetricTile`, `CodeBlock`, `DetailList` já na F1. Não há ordem de PRs, versão de referência nem critério de “paridade concluída”.
- **Impacto:** o WPP pode criar primitivas que o Atlas não tem ou com contrato diferente, perpetuando a divergência manual que o plano quer eliminar.
- **Remediação:** definir explicitamente a ordem (ex.: Atlas F1/F5 cria/estabiliza as primitivas e o WPP só sincroniza depois; ou ambas as entregas incluem a mesma tabela de contrato/checklist e PRs coordenados) e onde ficam as primitivas específicas de worker-health (`MetricTile`/`DetailList`).
- **Bloqueia?** Não, mas deve ser resolvido antes de F1 entre os dois repositórios.

### M3 — Conflito de aceite entre F1 e F2/F3
- **Severidade:** Medium
- **Evidência:** `§5 F1` aceita “testes de UI passando” com a dependência ainda opcional (H3) e “primitivas sem estilos ad hoc”, mas F2 ainda altera `ConnectionPage`/`EndpointsPage` e F3 revisa estados; `§5 F1.1` manda atualizar `Modal`, `ConfirmDialog`, `Field`, `Button`, `SegmentedControl`, `Skeleton` sem ordem interna/dependência (ex.: `ConfirmDialog` depende de `Button` e `Modal`; `FailureDetailsModal`/Endpoints dependem de `CodeBlock`/`DetailList`/`Modal size`).
- **Impacto:** os limites de PR e os critérios de “fase concluída” não são verificáveis sem ordem de dependências.
- **Remediação:** ordenar tarefas dentro da F1 (tokens → primitivas base → composições), fazer o aceite da F1 referenciar apenas o que é entregue nela e mover ajustes de página para F2/F3.
- **Bloqueia?** Não, mas corrigir antes de executar.

### L1 — Validação de formatação/documentação não está completa no plano
- **Severidade:** Low
- **Evidência:** `frontend/DESIGN.md` lista `npm run format` e o `AGENTS.md` exige changelog + documento em `docs/implementation-plan/`; o plano valida apenas `lint`, `build` e `test` (`§5 F4.2`) e não nomeia o documento de implementação da mudança (além do próprio plano). `§6` cita “docs” genericamente.
- **Impacto:** formatação e rastreabilidade documental podem falhar no DoD do repositório.
- **Remediação:** incluir `npm run format` (ou verificação equivalente) na validação final e indicar os documentos que serão atualizados/criados (`frontend/DESIGN.md`, plano 23, novo documento de implementação, `CHANGELOG.md`).
- **Bloqueia?** Não.

## 2. Rastreabilidade de requisitos (resumo)

| Requisito de origem | Cobertura no plano | Status |
| --- | --- | --- |
| Análise completa dos dois projetos | Auditoria do WPP com evidências e comparação com Atlas no plano irmão | Parcial: duas afirmações de evidência precisam correção (M1) e falta matriz completa (H4) |
| Padronizar todas as telas/componentes | Fases F1–F3 + inventário `§6` | Parcial: sem matriz página/componente × ação × teste (H4) |
| Selectboxes | Já usa Radix; F2.5 define tamanho oficial | Parcial: `size` do `Select` não especificado (H2) |
| Modais/overlays | F1/F2 (Modal com scroll/IconButton/tamanhos) | Parcial: contrato de tamanhos e primitivas derivadas em aberto (H2) |
| Inputs/checkboxes/field | F1 sincroniza Field/Input/Checkbox | Coberto, mas falta contrato de API e setup de testes (H2/H3) |
| Transições/animações | F0/F1/F2 + tabela de movimento | Coberto; falta detalhar tokens/utilitários e validação executável (H3) |
| UI/UX padronizada | Critérios de pronto + F3/F4 | Parcial: decisão visual aberta (H1), cobertura e testes não mensuráveis (H3/H4) |

## 3. Verificação do repositório

- **Verificado:** `frontend/DESIGN.md` (princípios, componentes, comandos); `docs/implementation-plan/23-ATLAS-DESIGN-SYSTEM-ADMIN.md:28-30`; `frontend/src/styles/index.css` (1161 linhas, tokens/hex/radius 8); `frontend/tailwind.config.js`; `frontend/package.json` (sem `@testing-library/*`, sem Playwright); `frontend/vitest.config.ts` (jsdom, sem `setupFiles`); `frontend/src/components/ui/*` (Modal sem scroll/IconButton; Field com Checkbox nativo; Skeleton sem SkeletonPage; EmptyState com size/variant); `frontend/src/pages/ConnectionPage.tsx` linhas 415–450, 458, 466–467 e `EndpointsPage.tsx` linha 1548; `frontend/src/components/worker-health/*`; `frontend/src/components/{Layout,AuthShell}.tsx`.
- **Contagens conferidas:** `<select>` nativo 0 em `src/**/*.tsx`; `<input>`/`<textarea>` cru só em `components/ui/field`; `<button>` cru em 4 primitivas + `EndpointsPage.tsx:1548`; `rounded-*` em 25 arquivos (58 linhas); 48 arquivos `.tsx`.
- **Testes existentes:** `frontend/src/lib/api/client.test.ts` e `frontend/eslint-rules/require-action-button-loading.test.js` (não há testes de UI/componentes).
- **Não verificado:** execução de lint/build/testes e validação visual real.

## 4. Arquitetura, padrões e dependências

- O plano preserva a separação backend/frontend e não altera contratos de API, autenticação ou filas.
- Respeita, em geral, as regras do `AGENTS.md` (imports `@/`, sem comentários, sem mocks em produção, documentação/changelog), mas a validação final precisa incluir formatação e documento de implementação (L1).
- A proposta de sincronizar primitivas manualmente a partir do Atlas precisa de ordem/ownership explícitos (M2).

## 5. Estratégia de testes e riscos

- **Lacunas:** dependência/configuração de testes de componentes não decidida (H3); casos de teste por primitiva não detalhados (H2); validação visual opcional sem comando/roteiro; ausência de testes de fluxo para endpoints/conexão.
- **Riscos bem identificados:** `EndpointsPage`/`ConnectionPage` grandes e críticas; paridade manual; regras ESLint rígidas; raio/fonte; sem commit/deploy automático.
- **Riscos adicionais:** `ConnectionPage`/`EndpointsPage` podem ter regressão de UX ao substituir `animate-ping`/`animate-pulse` por `Spinner` sem estados de carregamento equivalentes; primitivas novas duplicando tokens/estilos se o contrato não for fechado.

## 6. Correções obrigatórias antes de implementar

1. Resolver e registrar a Decisão 0, idêntica ao Atlas-Hub-V2.
2. Definir contratos completos de `MetricTile`/`CodeBlock`/`DetailList`/`DetailRow`, variante navy de `Card`, tamanhos de `Modal`, `size` do `Select`, `Button success` e tokens de sombra/raio/altura.
3. Resolver a estratégia de testes: dependência/test setup, casos por primitiva e fluxo, e roteiro executável de validação visual; corrigir a lista de testes existentes.
4. Adicionar matriz completa de rotas/páginas/componentes × problema × ação × verificação e matriz de requisitos.
5. Corrigir as afirmações de evidência (hex no CSS vs TSX; testes existentes) e definir o escopo de hex em `index.css`.
6. Definir ordem de sincronização/ownership das primitivas com o Atlas e corrigir o conflito de aceite F1×F2/F3.

## 7. Recomendações não bloqueantes

- Adicionar script/lint de regressão para impedir `<button>`/`<select>`/`rounded-[...]` ad hoc e classes de animação sem definição.
- Registrar screenshots antes/depois no diretório de documentação da mudança.
- Manter uma tabela de paridade de primitivas no `DESIGN.md` com data/commit de referência do Atlas.

## 8. Re-revisão

**Re-revisão obrigatória** após correções de H1–H4 e M1–M3. A re-revisão deve conferir contratos, matriz e decisões registradas no plano revisado, não apenas a menção de que foram tratados.
