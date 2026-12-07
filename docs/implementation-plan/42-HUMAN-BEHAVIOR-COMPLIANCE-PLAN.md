# 42 — Plano: comportamento humano, pacing e conformidade

**Status:** plano em revisão. Nenhum código de aplicação foi alterado.
**Repositório:** `project/Atlas-Hub-Wpp-Connector`.
**Escopo:** correções 3–7 do diagnóstico de comportamento humano, incluindo pausas de digitação. Item 1 (Cloud API) adiado; opt-in/opt-out fora do escopo.
**Regra:** não executar commit, push ou deploy sem autorização explícita.
**Decisão de escopo (2026-12-07):** o item 1, migração para Cloud API oficial, fica adiado. O conector continuará usando Baileys por decisão de produto, com risco de conformidade explicitamente aceito.

## 1. Objetivo e escopo

Reduzir sinais artificiais de automação no worker de WhatsApp, mantendo Baileys como provider atual por decisão de produto.

### 1.1 Fora do escopo

- Cloud API oficial da Meta;
- opt-in, opt-out e lista de supressão;
- rotas administrativas de consentimento;
- tentativa de burlar mecanismos do WhatsApp.

### 1.2 Escopo implementável

1. warm-up e rampa diária para conexões novas;
2. quotas por minuto, hora e dia;
3. cooldown após falha terminal e retry;
4. distribuições estatísticas no lugar de `randomInt` uniforme;
5. modelo de digitação por WPM com pausas de pensamento durante a digitação.

O risco de conformidade do Baileys permanece explicitamente aceito.

## 2. Contexto atual verificado

### 2.1 Comportamento existente

- `backend/src/worker/whatsapp/human-behavior.ts:81-122` executa:
  - presença `available`;
  - leitura de mensagens não lidas;
  - delay de leitura;
  - presença `composing`;
  - refresh de `composing` a cada 8 segundos;
  - presença `paused`;
  - envio do texto.
- `backend/src/shared/core/constants.ts:363-370` define:
  - digitação de 1–3 segundos por caractere, limitada a 120 segundos;
  - cooldown de 90–110 segundos;
  - refresh de presença a cada 8 segundos;
  - delay de leitura de 1,5–4 segundos.
- `backend/src/worker/index.ts:167-176` aplica cooldown somente quando o resultado é `SENT`.
- `backend/src/worker/state/pacing.ts` persiste apenas `nextAllowedAt`.
- `backend/src/worker/state/worker-lock.ts` serializa o uso do socket por um único worker.
- `backend/src/shared/connection/connection-service.ts` guarda status, telefone e `lastConnectedAt`, mas não guarda data de pareamento ou início do warm-up.

### 2.2 O que não existe

- warm-up de conexão;
- rampa diária;
- quota por minuto, hora ou dia;
- cooldown após falha;
- distribuição log-normal/Gaussiana de tempos;
- pausas de digitação durante o texto;
- teste estatístico dos tempos gerados.

### 2.3 Research e contexto externo

As decisões de conformidade devem partir das regras oficiais, não apenas de práticas de mercado.

- WhatsApp Business Messaging Policy: automação comercial deve usar a plataforma oficial; contatos exigem opt-in.
  - https://whatsappbusiness.com/policy/
- WhatsApp Messaging Guidelines: uso de clientes não oficiais e automação adversária é vedado.
  - https://www.whatsapp.com/legal/messaging-guidelines
- WhatsApp Help Center: produtos não são destinados a automação em massa; contas podem ser banidas por classificadores.
  - https://faq.whatsapp.com/5957850900902049
- Cloud API oficial oferece envio, marcação de leitura, typing indicator, templates e webhooks de status.
  - https://developers.facebook.com/documentation/business-messaging/whatsapp/typing-indicators
  - https://developers.facebook.com/documentation/business-messaging/whatsapp/messages/send-messages
- Baileys é um cliente não oficial; o projeto informa que não é afiliado ao WhatsApp e não garante ausência de bloqueio.
  - https://github.com/WhiskeySockets/Baileys

Conclusão: **nenhuma simulação de comportamento garante 100% de aderência ou ausência de banimento**. Como o produto decidiu continuar com Baileys, o risco de restrição/banimento permanece alto e deve ser tratado como risco aceito, não como algo eliminado pelos ajustes de timing.

## 3. Decisões de arquitetura

| Tema | Decisão |
| --- | --- |
| Produção comercial | Manter Baileys por decisão de produto, com risco aceito |
| Cloud API oficial | Adiada; fora do escopo deste plano |
| Política de envio | Admission control apenas no enfileiramento |
| Estado | Usar a tabela `state` existente; sem nova tabela no MVP |
| Distribuições | Log-normal/Gaussiana com RNG injetável |
| Pausas | `composing` → `paused` → `composing` durante o texto |
| Warm-up | Bloqueio de 30 min no primeiro pareamento e rampa diária |
| Cooldown | Aplicado após `SENT`, `FAILED` e `RETRY` |
| Rollout | Flags de configuração e backfill controlado |

## 4. Modelo de política de envio

### 4.1 Estado da conexão

Adicionar ao `ConnectionSnapshot`/estado de conexão:

- `pairedAt`: primeira vez que a conexão ficou `PAIRED`/`CONNECTED`;
- `warmupCompletedAt`: quando o warm-up mínimo terminou;
- `reconnectedAt`: última reconexão, para warm-up curto.

Persistência:

- atributos em `STATE_PK_CONNECTION/STATE_SK_STATUS`:
  - `pairedAt`;
  - `warmupCompletedAt`;
  - `reconnectedAt`;
- `setStatus` grava `pairedAt` na primeira transição para `PAIRED`/`CONNECTED`;
- `setStatus` grava `reconnectedAt` quando a conexão volta a ficar pronta após um período não pronto;
- `markPairing` remove `pairedAt` e `warmupCompletedAt`;
- `clearPairing` remove os três atributos;
- o reset operacional é feito por `backend/scripts/reset-send-policy.ts`, não por rota pública.

Backfill:

- script novo `backend/scripts/backfill-send-policy.ts`;
- conexão existente sem `pairedAt` recebe `pairedAt = lastConnectedAt ?? now`;
- `warmupCompletedAt = pairedAt` para conexão já validada;
- script idempotente e executado uma única vez antes de ativar a política.

### 4.2 Modelo de quota

A quota é por conexão, não por endpoint. O endpoint mantém seu rate limit atual; a quota de conexão é uma segunda camada.

Chaves de state:

```text
SEND_POLICY / connection
SEND_POLICY / quota:minute:<epoch-minute>
SEND_POLICY / quota:hour:<epoch-hour>
SEND_POLICY / quota:day:<yyyy-mm-dd>
```

Regras:

- a reserva é feita **no enfileiramento**, não no envio;
- job duplicado por idempotência não consome quota;
- se criação ou publicação do job falhar, a reserva é liberada;
- falha de envio não devolve quota, pois a reserva já representa a tentativa admitida;
- jobs já existentes na fila não são bloqueados por quota ou warm-up no worker;
- o worker só aplica cooldown curto e timing;
- a reserva usa uma operação atômica por bucket; não usar leitura seguida de escrita sem condição;
- se qualquer bucket estourar, a requisição retorna `429` sem criar job.

Ordem de avaliação:

```text
autenticação
→ validação do payload
→ idempotência
→ rate limit do endpoint
→ warm-up
→ quota de conexão
→ criação do job
→ publicação na fila
```

`retryAfterSeconds` deve ser calculado até o fim do bucket bloqueado:

- warm-up: até `warmupCompletedAt`;
- minuto: até o próximo minuto;
- hora: até a próxima hora;
- dia: até a próxima meia-noite no fuso configurado.

A reserva atômica exige uma nova operação no repositório de state:

```ts
interface ReserveSendPolicyInput {
  readonly connectionId: string;
  readonly nowMs: number;
  readonly warmupCompletedAtMs: number;
  readonly limits: SendPolicyLimits;
}

interface ReserveSendPolicyResult {
  readonly allowed: boolean;
  readonly reason?: 'WARMUP' | 'QUOTA_MINUTE' | 'QUOTA_HOUR' | 'QUOTA_DAY';
  readonly retryAfterSeconds?: number;
}

reserveSendPolicy(input: ReserveSendPolicyInput): Promise<ReserveSendPolicyResult>;
releaseSendPolicy(input: ReleaseSendPolicyInput): Promise<void>;
```

Implementação escolhida: `TransactWriteItems` sobre os três buckets. A transação só confirma se todos os buckets estiverem abaixo do limite; se qualquer condição falhar, nenhum contador é incrementado. Em falha de criação/publicação do job, `releaseSendPolicy` decrementa os três buckets de forma transacional. O `incrementCounter` atual não é suficiente para checar limite e incrementar sem condição.

### 4.3 Limites iniciais

Valores configuráveis, com defaults conservadores:

| Limite | Default | Observação |
| --- | --- | --- |
| Cold warm-up | 30 min | após primeiro pareamento |
| Reconnect warm-up | 1 min | após reconexão |
| Rampa dia 1 | 20 envios | por conexão |
| Rampa dia 2 | 50 envios | por conexão |
| Rampa dia 3 | 100 envios | por conexão |
| Rampa dia 4+ | 200 envios | por conexão |
| Por minuto | 3 envios | por conexão |
| Por hora | 20 envios | por conexão |
| Cooldown mínimo | 45 s | distribuição com cauda |
| Cooldown máximo | 180 s | pausa maior ocasional |

Os limites devem ser constantes/configuração, não números mágicos.

### 4.4 Onde a política é aplicada

1. **Entrada HTTP**
   - `POST /hooks/{slug}` e `POST /messages` executam a ordem da seção 4.2.
   - Se warm-up ou quota bloquear, retornam `429` com `retryAfterSeconds` e não criam job.

2. **Worker**
   - não bloqueia por quota ou warm-up;
   - aplica cooldown e timing;
   - jobs já enfileirados foram admitidos antes e seguem para envio;
   - se a política for desligada por kill switch, warm-up e quota são ignorados, mas cooldown e timing continuam.

3. **Webhooks de saída**
   - `429` do endpoint de destino continua sendo retry no `webhookWorker`;
   - não há nova verificação de quota no `webhookWorker`.

### 4.5 Configuração e kill switch

Constantes em `backend/src/shared/core/constants.ts`:

```text
SEND_POLICY_WARMUP_COLD_MS
SEND_POLICY_WARMUP_RECONNECT_MS
SEND_POLICY_RAMP_DAY_1
SEND_POLICY_RAMP_DAY_2
SEND_POLICY_RAMP_DAY_3
SEND_POLICY_RAMP_DAY_4_PLUS
SEND_POLICY_MAX_PER_MINUTE
SEND_POLICY_MAX_PER_HOUR
SEND_POLICY_MAX_PER_DAY
SEND_POLICY_COOLDOWN_MIN_MS
SEND_POLICY_COOLDOWN_MAX_MS
```

Env:

```text
SEND_POLICY_ENABLED=false
SEND_POLICY_SHADOW=true
```

Regras:

- `SEND_POLICY_ENABLED=false` desliga warm-up e quota;
- `SEND_POLICY_SHADOW=true` calcula e registra o que seria bloqueado sem bloquear;
- a primeira ativação em produção usa `SEND_POLICY_SHADOW=true` e `SEND_POLICY_ENABLED=false`, apenas com logs;
- cooldown e timing continuam ativos independentemente;
- a primeira ativação em produção usa `shadow mode` apenas com logs, sem bloqueio;
- depois de validar os logs, `SEND_POLICY_ENABLED=true`;
- o kill switch deve ser documentado no runbook.

## 5. Opt-in e opt-out — fora do escopo

Por decisão de produto, o conector não implementará opt-in, opt-out, lista de supressão nem rotas administrativas de consentimento nesta fase.

Essa decisão não altera a política do WhatsApp: o risco de conformidade permanece e o envio deve continuar limitado a operações internas de baixo volume com destinatários que já esperam a mensagem.

## 6. Modelo de digitação e pausas

Criar `backend/src/worker/whatsapp/human-timing.ts` com funções puras, RNG injetável e nenhuma dependência de `Date.now`.

```ts
interface TimingSegment {
  readonly presence: 'composing' | 'paused';
  readonly durationMs: number;
}

interface TimingPlan {
  readonly segments: readonly TimingSegment[];
  readonly typingDurationMs: number;
  readonly totalDurationMs: number;
  readonly wpm: number;
  readonly pauseCount: number;
}
```

### 6.1 Amostragem

- `sampleGaussian(mean, stdDev, min, max, rng)` com Box-Muller;
- `sampleLogNormal(median, sigma, min, max, rng)`;
- WPM: normal truncada, média 45, desvio 12, faixa 25–70;
- read delay: log-normal, mediana 5 s, sigma 0,6, faixa 2–30 s;
- 5% de chance de read delay longo entre 30 e 120 s;
- cooldown: log-normal, mediana 90 s, sigma 0,45, faixa 45–300 s;
- pausa longa: a cada 20 envios, 5–15 min, controlada por contador de state.

### 6.2 Algoritmo de digitação

```text
1. amostrar wpm
2. baseTypingMs = textLength / (wpm * 5 / 60) * 1000
3. baseTypingMs = clamp(baseTypingMs, 800, 180000)
4. pauseCount:
   - textLength < 80  → 0
   - 80–199          → rng < 0.5 ? 1 : 0
   - 200–399         → 1 + (rng < 0.5 ? 1 : 0)
   - >= 400          → 2 + (rng < 0.4 ? 1 : 0)
5. para cada pausa:
   - duração = sampleLogNormal(1500, 0.5, 800, 4000)
6. dividir baseTypingMs em pauseCount + 1 segmentos composing
   - proporções aleatórias, mínimo de 500 ms por segmento
7. intercalar composing e paused
8. garantir totalDurationMs <= 180000
9. quebrar cada composing em blocos de refresh de 8 s
   - cada bloco envia composing novamente
10. enviar paused final
11. enviar texto
```

Regras:

- pausas não contam como composing;
- `typingDurationMs` é a soma dos segmentos `composing`;
- `totalDurationMs` inclui pausas e deve respeitar o cap;
- se a quebra de 8 s produzir bloco menor que 100 ms, agregar ao bloco anterior;
- não enviar `paused` se `pauseCount` for zero antes do `paused` final.

### 6.3 Testes estatísticos

- RNG determinístico com seed;
- 1.000 amostras: média de WPM dentro de 45 ± 2;
- nenhum valor fora de 25–70;
- pausas dentro de 0–3;
- nenhuma duração negativa ou acima do cap;
- texto curto nunca excede 1 pausa;
- texto longo produz ao menos 2 pausas em pelo menos 40% das amostras;
- sequência de presença sempre alterna composing/paused e termina com paused antes do envio.

## 7. Cloud API oficial — adiada

A migração para Cloud API oficial não faz parte deste plano. Ela exigiria:

- troca do modelo de socket por transport HTTP;
- webhook de mensagens e status da Meta;
- templates aprovados e janela de 24h;
- variáveis e segredos específicos da Meta;
- mudança do fluxo de leitura, typing e presença.

Decisão: continuar com Baileys. O risco de não conformidade com os termos do WhatsApp permanece e deve ser monitorado.

## 8. Arquivos previstos

### Backend

- `src/worker/whatsapp/human-behavior.ts`
- novo `src/worker/whatsapp/human-timing.ts`
- novo `src/worker/state/send-policy.ts`
- `src/worker/state/pacing.ts`
- `src/worker/config.ts`
- `src/worker/index.ts`
- `src/worker/queue/processor.ts`
- `src/shared/core/constants.ts`
- `src/shared/connection/connection-service.ts`
- `src/shared/connection/types.ts`
- `src/shared/endpoints/types.ts`
- `src/shared/endpoints/validation.ts`
- `src/shared/endpoints/mapping.ts`
- `src/shared/endpoints/service.ts`
- `src/functions/webhook-ingest.ts`
- `src/functions/messages-create.ts`
- `src/functions/admin-connection.ts`
- `src/shared/messages/create-message.ts`
- `src/shared/messages/types.ts`
- `src/shared/messages/schemas.ts`
- `src/shared/state/state-repository.ts`
- `src/shared/state/dynamo-state-repository.ts`
- `src/shared/state/memory-state-repository.ts`
- `src/functions/webhook-worker.ts`
- novo `backend/scripts/backfill-send-policy.ts`
- novo `backend/scripts/reset-send-policy.ts`

### Documentação

- `CHANGELOG.md`;
- `README.md`;
- `docs/runbooks/worker-outage.md`;
- `.env.local.example`.

### Infra

- `serverless.yml` para envs e IAM;
- `local/create-infra.ts` se novos estados precisarem de simulação local;
- `.env.local.example`.

## 9. Fases de implementação

### Fase 1 — Timing e distribuições

- criar `human-timing.ts`;
- substituir `randomInt` uniforme por amostragem normal/log-normal;
- adicionar pausas durante a digitação;
- manter refresh de presença;
- testes estatísticos com RNG determinístico.

### Fase 2 — Cooldown e pacing curto

- aplicar cooldown após `SENT`, `FAILED` e `RETRY`;
- persistir `nextAllowedAt` para qualquer resultado não `SKIPPED`;
- testes de worker e processor.

### Fase 3 — Quotas e warm-up

- criar `send-policy.ts` e `reserveSendPolicy`;
- persistir `pairedAt`, `warmupCompletedAt` e `reconnectedAt`;
- criar buckets atômicos de quota;
- integrar warm-up/quota em `webhook-ingest` e `messages-create`;
- respostas `429` com `retryAfterSeconds`;
- criar e executar o backfill de conexão existente;
- adicionar `SEND_POLICY_ENABLED` e modo shadow.

### Fase 4 — Observabilidade e documentação

- logs estruturados sem PII para bloqueios e cooldowns;
- métricas de bloqueios por política;
- runbook com kill switch, backfill e rollback;
- atualizar `CHANGELOG.md`, `README.md` e `.env.local.example`.

## 9.1 Matriz de testes

| Área | Arquivo | Casos |
| --- | --- | --- |
| timing | `src/worker/whatsapp/human-timing.test.ts` | médias, limites, pausas, cap, RNG determinístico |
| human behavior | `src/worker/whatsapp/human-behavior.test.ts` | sequência de presença, refresh, paused |
| cooldown | `src/worker/index.test.ts` | SENT, FAILED, RETRY, SKIPPED |
| política | `src/worker/state/send-policy.test.ts` | warm-up, buckets, rollback, kill switch |
| state atômico | `src/shared/state/dynamo-state-repository.integration.test.ts` | reserva concorrente e limite |
| webhook ingest | `src/functions/webhook-ingest.test.ts` | 429 warm-up/quota, sem job, duplicidade |
| messages create | `src/functions/messages-create.test.ts` | 429, idempotência, sem consumo em duplicata |
| config | `src/shared/core/env.test.ts` | defaults e override |
| documentação | revisão | CHANGELOG, README, runbook e `.env.local.example` |

Cada caso deve declarar entrada, saída, efeito persistido e comando de verificação.

## 10. Critérios de aceite

- Nenhum job é criado durante cold warm-up.
- Rampa diária e quotas por minuto/hora/dia respeitadas no enfileiramento.
- `429` retorna `retryAfterSeconds`.
- Job duplicado não consome quota.
- Falha de criação/publicação libera a reserva.
- `SEND_POLICY_ENABLED=false` desliga warm-up/quota.
- Cooldown aplicado após sucesso, falha e retry.
- Tempos de digitação aderentes a uma distribuição configurada.
- Pausas `paused`/`composing` ocorrem em mensagens longas.
- Testes estatísticos não dependem de aleatoriedade real.
- Todos os gates passam:
  - backend `format:check`, `lint`, `build`, `test`, `test:integration`, `package:dev`, `package:prod`;
  - frontend `format`, `lint`, `build`, `test`.

## 11. Riscos e mitigação

| Risco | Severidade | Mitigação |
| --- | --- | --- |
| Banimento por cliente não oficial | Alta | Risco aceito; volume baixo; pacing conservador |
| Quota bloquear integração em pico | Média | `429` com `retryAfter`; fila e retry no consumidor |
| Warm-up bloquear número existente | Média | backfill como aquecido no primeiro deploy |
| Estado de quota inconsistente entre workers | Média | worker lock + incremento atômico |
| Latência alta por pausas longas | Média | cap de tempo e teste de duração |
| Perda de mensagem por `429` | Média | consumidores com retry idempotente |

## 12. Fora de escopo

- tentar burlar detecção do WhatsApp;
- proxies residenciais ou troca de IP para evasão;
- automação de contas pessoais;
- disparo em massa;
- simulação de câmera, mídia ou presença em grupos.

## 13. Próximo passo

Revisar este plano, aprovar os limites de warm-up/quota e iniciar a Fase 1 (timing) como primeira entrega de código. Opt-in/opt-out e Cloud API permanecem fora do escopo.
