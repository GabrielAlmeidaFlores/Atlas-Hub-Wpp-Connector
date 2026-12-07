# 44 — Re-revisão do plano 42

## 1. Escopo

- Plano revisado: `docs/implementation-plan/42-HUMAN-BEHAVIOR-COMPLIANCE-PLAN.md`.
- Revisão anterior: `docs/implementation-plan/43-HUMAN-BEHAVIOR-COMPLIANCE-PLAN-REVIEW.md`.
- Repositório: `project/Atlas-Hub-Wpp-Connector`.
- Nenhum código de aplicação foi alterado.
- Nenhum commit, push ou deploy foi executado.

## 2. Resultado

**APPROVED WITH CONDITIONS.**

Os findings bloqueantes da revisão anterior foram resolvidos no plano:

- H-01: warm-up/quota agora são admission control no enfileiramento; o worker não bloqueia jobs já enfileirados por quota.
- H-02: quota por conexão, ordem de avaliação, idempotência e rollback foram definidos; a reserva será transacional nos três buckets.
- H-03: o algoritmo de timing/pausas foi detalhado com pseudocódigo, segmentos, cap e critérios estatísticos.
- M-01: persistência, transições, reset e backfill de warm-up foram definidos.
- M-02: matriz de testes com arquivos e casos foi adicionada.
- M-03: constantes, envs, defaults, shadow mode e kill switch foram definidos.
- M-04: documentação e changelog foram incluídos.
- M-05: a fase de admin foi removida do escopo desta entrega.
- L-01: escopo e exclusões foram separados na seção 1.

## 3. Condições de implementação

1. `reserveSendPolicy` e `releaseSendPolicy` devem ser implementados com `TransactWriteItems` e cobertos por teste de concorrência e rollback.
2. O teste do algoritmo de timing deve validar o cap total de 180 s quando pausas e segmentos forem somados.
3. `SEND_POLICY_SHADOW=true` deve ser testado sem bloquear criação de jobs.
4. A transição de `reconnectedAt` deve ser testada para garantir que não seja gravada em toda atualização de status.
5. A matriz de testes deve ser executada com os comandos reais do backend (`format`, `lint`, `build`, `test`, `test:integration`, `package:dev`).
6. A documentação deve ser atualizada junto com a implementação, não depois.

## 4. Observações não bloqueantes

- A decisão de risco do Baileys continua aceita, mas deve permanecer visível no README/runbook.
- O shadow mode é a melhor forma de validar os limites antes de ativar bloqueios.
- A quota por conexão pode ser ajustada depois com dados reais de volume.

## 5. Próximo estágio

Executar a análise de impacto e o contrato de standards antes de iniciar a Fase 1. O plano está pronto para implementação após essas condições.
