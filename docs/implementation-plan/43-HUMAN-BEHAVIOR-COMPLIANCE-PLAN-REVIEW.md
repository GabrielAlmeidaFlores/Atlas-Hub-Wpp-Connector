# 43 — Revisão independente do plano 42

## 1. Escopo da revisão

- Plano revisado: `docs/implementation-plan/42-HUMAN-BEHAVIOR-COMPLIANCE-PLAN.md`.
- Repositório: `project/Atlas-Hub-Wpp-Connector`.
- Revisão baseada no estado atual do working tree.
- Instruções aplicáveis: `AGENTS.md`.
- Nenhum código de aplicação foi alterado durante esta revisão.
- Nenhum commit, push ou deploy foi executado.

## 2. Resultado

**REJECTED** para implementação imediata.

O plano está bem direcionado e cobre os requisitos aprovados de pacing, warm-up, quotas, cooldown e timing. Porém ainda faltam decisões operacionais que impedem uma implementação segura, especialmente:

- comportamento de jobs já enfileirados quando o warm-up ou a quota bloqueia o envio;
- semântica exata de contagem de quota e rollback;
- algoritmo executável do modelo de digitação e pausas;
- estratégia de testes e rollout verificável.

## 3. Findings

### H-01 — Jobs já enfileirados podem ir para DLQ quando a quota bloqueia

**Severidade:** Alta  
**Bloqueia implementação:** Sim  
**Evidência:** plano seções 4.4 e 9; implementação atual em `backend/src/worker/index.ts:161-164`.

O plano diz que o worker revalida a política antes do envio e retorna `RETRY` quando a quota bloqueia. Porém o worker atual retorna `batchItemFailures` e o SQS reentrega a mensagem. Para bloqueios de warm-up ou quota diária, isso pode consumir `maxReceiveCount` e mandar jobs legítimos para a DLQ antes do período permitido.

**Remediação obrigatória:**

- definir se a política será aplicada somente no enfileiramento, ou
- definir um mecanismo de deferimento para jobs já enfileirados;
- especificar comportamento para `RETRY` por política, incluindo tempo de espera, visibilidade, limite de tentativas e destino;
- adicionar teste cobrindo quota diária bloqueada sem DLQ indevida.

### H-02 — Semântica de contagem de quota e concorrência está indefinida

**Severidade:** Alta  
**Bloqueia implementação:** Sim  
**Evidência:** plano seções 4.2 e 4.4; `StateRepository.incrementCounter` em `backend/src/shared/state/state-repository.ts`.

O plano não define:

- se a quota é incrementada no enfileiramento ou após o envio;
- se uma requisição duplicada consome quota;
- se uma falha de envio devolve a quota;
- se a quota é por conexão, endpoint, API key ou global;
- se o incremento ocorre antes ou depois do rate limit existente do endpoint;
- como evitar contagem dupla em retries e chamadas concorrentes.

`incrementCounter` é atômico para incremento, mas não implementa sozinho um limite com rollback condicional.

**Remediação obrigatória:**

- documentar a ordem de avaliação: idempotência → rate limit → warm-up → quota → criação do job;
- definir se a quota é reservada no enfileiramento e liberada em falha;
- definir a chave e o escopo dos contadores;
- adicionar testes de concorrência e duplicidade.

### H-03 — O modelo de digitação ainda não é executável sem interpretação

**Severidade:** Alta  
**Bloqueia implementação:** Sim  
**Evidência:** plano seção 6.

O plano define WPM, faixas de pausa e presença, mas não define:

- como calcular a duração dos segmentos `composing` e `paused`;
- como distribuir as pausas dentro do texto;
- como o refresh de presença de 8 segundos interage com os segmentos;
- como o cap de 180 segundos é aplicado;
- como mensagens curtas e longas se comportam;
- qual tolerância estatística os testes devem validar.

Sem isso, dois implementadores podem produzir comportamentos diferentes.

**Remediação obrigatória:**

- especificar o algoritmo em pseudocódigo;
- definir fórmulas de duração e ordem dos segmentos;
- definir quantidade e posição das pausas;
- definir valores mínimos/máximos por segmento;
- definir testes com RNG determinístico e tolerâncias numéricas.

### M-01 — Persistência de `pairedAt` e backfill do warm-up não estão detalhados

**Severidade:** Média  
**Bloqueia implementação:** Não diretamente, mas afeta correção do warm-up  
**Evidência:** plano seções 4.1 e 9; `backend/src/shared/connection/connection-service.ts`.

O plano não detalha:

- onde `pairedAt`, `warmupCompletedAt` e `reconnectedAt` são persistidos;
- quando exatamente são gravados;
- como detectar reconexão;
- o que acontece ao limpar ou refazer o pareamento;
- como o backfill de conexão existente será executado e verificado.

**Remediação obrigatória:** definir os atributos, transições de status, reset no `clearPairing`/`markPairing`, comando de backfill e teste de compatibilidade com conexões existentes.

### M-02 — Estratégia de testes está incompleta

**Severidade:** Média  
**Bloqueia implementação:** Não, mas impede aprovação sem condições  
**Evidência:** plano seção 9.

O plano cita testes, mas não nomeia arquivos, casos e critérios verificáveis para:

- warm-up;
- quotas por minuto/hora/dia;
- cooldown após falha;
- comportamento de jobs já enfileirados;
- interactions com rate limit existente;
- modelo de digitação e pausas;
- respostas 429;
- admin.

**Remediação obrigatória:** criar matriz requisito → task → teste → comando, com casos de sucesso, limite, falha e concorrência.

### M-03 — Configuração, rollout e rollback não têm nomes e defaults

**Severidade:** Média  
**Bloqueia implementação:** Não, mas reduz segurança operacional  
**Evidência:** plano seções 3, 4.3, 8 e 9.

O plano menciona flags e configurações, mas não define nomes de constantes/envs, defaults, onde são lidos e como desligar a política em produção.

**Remediação obrigatória:** definir constantes em `backend/src/shared/core/constants.ts`, variáveis de ambiente, defaults e um kill switch explícito.

### M-04 — Documentação e changelog não estão na lista de tarefas

**Severidade:** Média  
**Bloqueia implementação:** Não, mas viola o Definition of Done do repositório  
**Evidência:** `AGENTS.md`; plano seção 8.

Não há tarefa para atualizar `CHANGELOG.md`, README/runbooks e `.env.local.example` com as novas políticas e limites.

**Remediação obrigatória:** incluir atualização de documentação e changelog.

### M-05 — A área de admin está descrita de forma vaga

**Severidade:** Média  
**Bloqueia implementação:** Não, mas não é executável como está  
**Evidência:** plano seção 9, Fase 4.

“Exibir política atual, aquecimento e quotas no admin” não define endpoint, contrato, componentes, estados de erro ou layout.

**Remediação obrigatória:** especificar a rota admin, o schema de resposta, a página/componente e os testes de UI, ou remover a fase do escopo inicial.

### L-01 — Numeração e escopo do plano podem confundir

**Severidade:** Baixa  
**Bloqueia implementação:** Não  
**Evidência:** plano seção 1.

O texto diz “correções 3–7” mas lista itens 1–7, incluindo itens fora do escopo. A leitura fica ambígua.

**Remediação:** separar “decisões” de “escopo implementável” ou renumerar os itens.

## 4. Traceability summary

| Requisito aprovado | Estado no plano | Teste definido | Status |
| --- | --- | --- | --- |
| Warm-up e rampa diária | Parcial | Não específico | Bloqueado por H-01/H-02/M-01/M-02 |
| Cooldown após falha | Parcial | Genérico | Precisa de casos concretos |
| Quotas minuto/hora/dia | Parcial | Não específico | Bloqueado por H-01/H-02 |
| Distribuições estatísticas | Parcial | Não específico | Bloqueado por H-03 |
| WPM e pausas de digitação | Parcial | Não específico | Bloqueado por H-03 |
| 429 com `retryAfterSeconds` | Parcial | Não específico | Depende de H-01/H-02 |
| Baileys mantido | Sim | N/A | Risco aceito, sem API oficial |
| Opt-in/opt-out | Fora do escopo | N/A | Decisão registrada |
| Cloud API | Fora do escopo | N/A | Decisão registrada |

## 5. Repository verification

Verificado no estado atual:

- `backend/src/worker/whatsapp/human-behavior.ts` existe.
- `backend/src/worker/whatsapp/human-behavior.test.ts` existe.
- `backend/src/worker/config.ts` existe.
- `backend/src/worker/state/pacing.ts` existe.
- `backend/src/worker/state/worker-lock.ts` existe.
- `backend/src/shared/connection/connection-service.ts` existe.
- `backend/src/shared/state/state-repository.ts` existe.
- `backend/src/functions/webhook-ingest.ts` existe.
- `backend/src/functions/messages-create.ts` existe.
- `backend/src/worker/queue/processor.ts` existe.
- `backend/src/shared/messages/create-message.ts` existe.
- O cooldown atual é aplicado somente em `SENT` (`backend/src/worker/index.ts:167-176`).
- O worker lock existe, mas não é suficiente para tornar a contagem de quota consistente com o admission control HTTP.

## 6. Architecture and standards

- A decisão de usar a tabela `state` existente está alinhada com o repositório.
- Não introduz nova tabela, dependência externa ou provider oficial.
- A remoção de opt-in/opt-out e Cloud API está registrada.
- A estratégia de flags/rollout ainda precisa de nomes e defaults.
- A separação entre `human-timing.ts`, `human-behavior.ts` e `send-policy.ts` é adequada.
- A integração com `webhook-ingest`, `messages-create` e `processJob` precisa respeitar os contratos atuais de erro e enfileiramento.

## 7. Required corrections before implementation

1. Resolver H-01: definir exatamente como jobs já enfileirados se comportam quando warm-up/quota bloqueiam.
2. Resolver H-02: definir semântica de contagem/reserva/rollback e ordem com idempotência/rate limit.
3. Resolver H-03: detalhar algoritmo de timing, pausas, segmentos e testes estatísticos.
4. Detalhar M-01: persistência e backfill de `pairedAt`/warm-up.
5. Criar matriz de testes requisito → task → teste.
6. Definir constantes, envs, defaults, flags e kill switch.
7. Incluir documentação/CHANGELOG.
8. Definir ou remover a fase de admin do escopo inicial.
9. Corrigir a numeração/escopo do plano.

## 8. Non-blocking recommendations

- Criar um teste de caos para quota bloqueada sem DLQ.
- Expor no admin o motivo do bloqueio (`WARMUP`, `QUOTA_MINUTE`, `QUOTA_HOUR`, `QUOTA_DAY`).
- Registrar logs estruturados apenas com IDs e códigos, sem telefone.
- Considerar um modo `shadow` que calcula o pacing sem bloquear, para comparar antes de ativar.
- Revisar os limites após uma semana de métricas reais.

## 9. Próximo estágio

Re-revisar o plano 42 depois das correções. Somente depois disso executar a análise de impacto e o contrato de standards antes de iniciar código.
