# 37 — Variantes de mensagem por endpoint

> **Revisão 2** — corrige os achados da revisão 38: semântica do fallback no `time_window`, inventário de `JobsPage`, testes afetados, `mapping.text` opcional e `await` do `map`.

## 1. Objetivo

Permitir que o template de mensagem de um endpoint dinâmico tenha várias variantes e uma estratégia de seleção (fixa, aleatória, ponderada, por horário ou rodízio), mantendo o padrão atual de **um template por endpoint/slug**.

A escolha da variante acontece no enfileiramento, o texto final é renderizado com o payload do endpoint e o job guarda a variante usada para auditoria.

## 2. Contexto verificado

- O template atual vive em `endpoint.mapping.text` (`src/shared/endpoints/types.ts`).
- A validação de `mapping.text` está em `src/shared/endpoints/validation.ts` (`endpointMappingSchema`).
- A renderização usa `renderTemplate` (`src/shared/endpoints/template.ts`) com placeholders `{{...}}`.
- O mapeamento atual está em `src/shared/endpoints/mapping.ts` (`mapEndpointPayload`), síncrono.
- `EndpointService.map` (`src/shared/endpoints/service.ts`) delega para `mapEndpointPayload`.
- O handler público `src/functions/webhook-ingest.ts` chama `dependencies.endpoints.map(...)` e depois `enqueueMessage`.
- O teste dry-run do admin (`src/functions/admin-endpoints.ts`) também chama `endpoints.map(...)`.
- `EndpointService` já recebe `StateRepository`, usado pelo rate limit.
- `StateRepository.incrementCounter(pk, sk, ttlSeconds)` já existe e é atômico.
- O job é criado por `enqueueMessage` (`src/shared/messages/create-message.ts`) e persistido por `buildJobItem` (`src/shared/messages/dynamo-job-repository.ts`).
- O schema do job (`src/shared/messages/schemas.ts`) usa `.loose()`, então campos novos opcionais não quebram itens antigos.
- O admin de endpoints (`admin/src/pages/EndpointsPage.tsx`) edita `mapping.to`, `mapping.text` e `mapping.idempotencyKey`.
- Não há tabela nova necessária; variantes ficam no item do endpoint.
- `npm run lint`, `npm run build`, `npm test`, `npm run test:integration` e `npm run package:dev` são os gates atuais.

## 3. Escopo

### Incluído

- Variantes embutidas no `mapping` do endpoint.
- Estratégias `fixed`, `random`, `weighted`, `time_window` e `round_robin`.
- Janela por variante: dias da semana + início/fim (sem cruzar meia-noite).
- Timezone por endpoint (padrão `America/Sao_Paulo`).
- Fallback para `time_window`.
- Seleção no enfileiramento.
- Renderização da variante com os placeholders atuais.
- Job guarda `variantId`, `strategy` e `endpointId`.
- Editor de variantes no modal de endpoint do admin.
- Teste dry-run mostrando a variante escolhida e o texto renderizado.
- Compatibilidade total com endpoints que usam `mapping.text`.

### Fora de escopo

- Catálogo separado/reutilizável de templates.
- Variantes na API geral `/messages` (continua texto fixo).
- Mídia (imagem/áudio/vídeo).
- Janelas que cruzam meia-noite.
- Estratégia por contato (`recipient_hash`), por dia isolado, por campanha ou por tag.
- Métricas de entrega/leitura por variante (só auditoria de seleção).
- A/B test estatístico.

## 4. Requisitos

### Funcionais

- RF1: Endpoint pode ter `mapping.text` (fixo) ou `mapping.variants` (lista), nunca os dois.
- RF2: Cada variante tem `variantId`, `text`, `weight` (1–1000, padrão 1), `enabled` (padrão true) e `schedule` opcional.
- RF3: `schedule` tem `days` (1–7), `start` e `end` (`HH:mm`), com `start < end`.
- RF4: `selection.strategy` é obrigatório quando há variantes.
- RF5: `selection.timezone` é IANA; padrão `America/Sao_Paulo`.
- RF6: `time_window` exige `fallbackVariantId` válido e pelo menos uma variante com `schedule`.
- RF7: Seleção ocorre no enfileiramento, antes de criar o job.
- RF8: `fixed` escolhe a primeira variante ativa.
- RF9: `random` sorteia uniformemente entre as ativas.
- RF10: `weighted` sorteia por peso entre as ativas.
- RF11: `time_window` considera apenas variantes com `schedule` que casa; sorteia por peso entre elas; usa o fallback somente quando nenhuma casar.
- RF12: `round_robin` alterna na ordem do array entre as ativas, usando contador atômico por endpoint.
- RF13: O texto da variante é renderizado com `{{...}}`; placeholder ausente gera erro.
- RF14: O job guarda o texto final, `variantId`, `strategy` e `endpointId`.
- RF15: O teste dry-run retorna `variantId` e `strategy` sem enviar.
- RF16: Admin permite criar, editar, duplicar, remover e desativar variantes.
- RF17: Endpoints antigos com `mapping.text` continuam funcionando sem migração.

### Não funcionais

- RNF1: Sem nova tabela, Lambda ou permissão IAM.
- RNF2: Seleção determinística nos testes via injeção de `randomInt` e `now`.
- RNF3: Sem log de texto renderizado, telefone ou payload.
- RNF4: Validação Zod na borda e no schema de endpoint.
- RNF5: `EndpointService.map` passa a ser assíncrono por causa do contador de rodízio.
- RNF6: Compatibilidade com itens existentes no DynamoDB.
- RNF7: Gates: `lint`, `build`, `test`, `test:integration`, `package:dev`, `package:prod` e admin `lint/build/test`.

## 5. Decisões

| Tema            | Decisão                                                     |
| --------------- | ----------------------------------------------------------- |
| Escopo          | Variantes dentro do endpoint (`mapping`)                    |
| Compatibilidade | `mapping.text` vira variante única implícita                |
| Seleção         | No enfileiramento                                           |
| Estratégias     | `fixed`, `random`, `weighted`, `time_window`, `round_robin` |
| `time_window`   | Filtra e depois sorteia por peso                            |
| Janela          | Por variante, dias 1–7, sem cruzar meia-noite               |
| Timezone        | Por endpoint, padrão `America/Sao_Paulo`                    |
| Rodízio         | Contador atômico no state por `endpointId`                  |
| Fallback        | Obrigatório para `time_window`                              |
| Job             | Guarda `variantId`, `strategy`, `endpointId`                |
| Admin           | Editor de variantes no modal do endpoint                    |
| `/messages`     | Texto fixo no MVP                                           |
| Nova tabela     | Não                                                         |

## 6. Comportamento alvo

### 6.1 Formato do `mapping`

```json
{
  "to": "body.card.fields.<whatsapp>.value",
  "selection": {
    "strategy": "time_window",
    "timezone": "America/Sao_Paulo",
    "fallbackVariantId": "v3"
  },
  "variants": [
    {
      "variantId": "v1",
      "text": "Bom dia, {{body.card.title}}! ...",
      "weight": 70,
      "enabled": true,
      "schedule": { "days": [1, 2, 3, 4, 5], "start": "08:00", "end": "12:00" }
    },
    {
      "variantId": "v2",
      "text": "Boa tarde, {{body.card.title}}! ...",
      "weight": 30,
      "enabled": true,
      "schedule": { "days": [1, 2, 3, 4, 5], "start": "12:00", "end": "18:00" }
    },
    {
      "variantId": "v3",
      "text": "Olá! Podemos conversar?",
      "weight": 1,
      "enabled": true
    }
  ]
}
```

Formato antigo continua válido:

```json
{ "to": "body.phone", "text": "Olá, {{body.name}}!" }
```

### 6.2 Seleção

Ordem de avaliação:

1. Filtrar variantes `enabled`.
2. Se não houver nenhuma ativa → `ENDPOINT_VARIANT_NO_ENABLED`.
3. Aplicar a estratégia:
   - `fixed`: primeira ativa.
   - `random`: índice uniforme.
   - `weighted`: sorteio por `weight`.
   - `time_window`: pool normal = variantes `enabled` com `schedule` que casa no timezone; se o pool estiver vazio, usa `fallbackVariantId`; se houver múltiplas, sorteio por peso.
     Variante sem `schedule` não entra no pool normal; só pode ser fallback.
   - `round_robin`: `count = incrementCounter(...)`; índice `(count - 1) % ativas.length`.
4. Renderizar o texto da variante escolhida com `renderTemplate`.
5. Se placeholder faltar → erro existente `ENDPOINT_TEMPLATE_MISSING:<path>`.
6. Se texto final > `ENDPOINT_TEXT_MAX_LENGTH` → `TEXT_TOO_LONG`.

### 6.3 Janela de horário

- `days`: 1 = segunda, 7 = domingo.
- `start`/`end` em `HH:mm`; `start < end`.
- Elegível se `days` contém o dia local e `start <= agora < end`.
- Variante sem `schedule` **não** participa do pool normal do `time_window`; ela só pode ser usada como `fallbackVariantId`.
- O fallback é usado **somente** quando nenhuma variante agendada casar.
- `time_window` exige pelo menos uma variante com `schedule` (validação).
- Cálculo do horário local via `Intl.DateTimeFormat` com `timeZone`.

### 6.4 Rodízio

- Chave: `ENDPOINT_VARIANT_COUNTER#<endpointId>` / `counter` no state.
- TTL: 1 ano (renovado a cada incremento).
- `incrementCounter` retorna 1-based; índice `(count - 1) % ativas.length`.
- Retry de job não re-seleciona; a seleção já aconteceu no enfileiramento.
- Requisição duplicada por idempotência pode consumir um slot do rodízio; limitação documentada.

### 6.5 Contratos

`EndpointMappingResult` ganha:

```ts
readonly variantId?: string;
readonly strategy?: EndpointSelectionStrategy;
```

`EndpointTestResponse` do admin ganha os mesmos campos.

Job ganha:

```ts
readonly variantId?: string;
readonly strategy?: string;
readonly endpointId?: string;
```

## 7. Arquitetura e design

- `src/shared/endpoints/variant-selection.ts`: regras puras de seleção + tempo + pesos.
- `src/shared/endpoints/mapping.ts`: orquestra condições, paths, telefone, seleção e renderização.
- `src/shared/endpoints/service.ts`: `map` passa a ser `async` e injeta `state`/`randomInt`.
- `src/functions/webhook-ingest.ts`: `await` no map e passa `variantId`/`strategy` ao job.
- `src/functions/admin-endpoints.ts`: `await` no map do teste; aceita `now` opcional para simular horário.
- `src/shared/messages/*`: campos opcionais de auditoria no job.
- `admin/src/pages/EndpointsPage.tsx`: editor de variantes e estratégia.

Alternativas rejeitadas:

- Tabela/catálogo separado de templates: o produto quer manter o padrão por endpoint.
- Seleção no worker: quebraria a estabilidade do retry.
- Estratégia por contato no MVP: adiada.
- `Scan`/nova tabela: desnecessários.

## 8. Modelo de dados

Sem tabela nova. O item `ENDPOINT#<id>` passa a aceitar:

```text
mapping:
  to
  text?
  variants?:
    - variantId
      text
      weight
      enabled
      schedule?: { days[], start, end }
  selection?:
    strategy
    timezone?
    fallbackVariantId?
  idempotencyKey?
```

- `text` e `variants` são mutuamente exclusivos.
- `selection` é obrigatório com `variants` e proibido com `text`.
- Endpoints antigos não precisam de migração.
- TTL/limpeza: sem mudanças.
- Rodízio usa o state existente com TTL de 1 ano.

## 9. Validação

Adicionar em `src/shared/endpoints/validation.ts`:

- `endpointVariantScheduleSchema`
- `endpointVariantSchema`
- `endpointSelectionSchema`
- `endpointMappingSchema` com `superRefine`

Regras:

- `variants` 1–20 itens.
- `variantId` `^[A-Za-z0-9_-]{1,64}$`, único no array.
- `text` 1–4096.
- `weight` inteiro 1–1000, default 1.
- `enabled` default true.
- `schedule.days` 1–7, sem duplicatas, mínimo 1.
- `schedule.start`/`end` `HH:mm`; `start < end`.
- `timezone` válida via `Intl.DateTimeFormat` em try/catch.
- `fallbackVariantId` existe no array e está `enabled`.
- `time_window` exige fallback e pelo menos um schedule.
- `text` XOR `variants`; `selection` só com `variants`.

`endpointTestSchema` ganha `now?: string` (ISO) opcional.

## 10. Inventário de arquivos e símbolos

### Novos

| Arquivo                                                         | Responsabilidade                                                                   |
| --------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `src/shared/endpoints/variant-selection.ts`                     | `selectEndpointVariant`, `matchesSchedule`, `weightedPick`, `resolveTimezoneParts` |
| `src/shared/endpoints/variant-selection.test.ts`                | Testes das estratégias                                                             |
| `src/functions/admin-endpoints.test.ts`                         | Testes do handler admin/dry-run (arquivo novo)                                     |
| `docs/implementation-plan/37-endpoint-message-variants-plan.md` | Este plano                                                                         |

### Modificados

| Arquivo                                             | Símbolo                                              | Mudança                                    |
| --------------------------------------------------- | ---------------------------------------------------- | ------------------------------------------ |
| `src/shared/core/constants.ts`                      | constantes                                           | variantes, estratégias, timezone, contador |
| `src/shared/endpoints/types.ts`                     | `EndpointMapping`, `EndpointMappingResult`           | variantes/seleção e resultado              |
| `src/shared/endpoints/validation.ts`                | `endpointMappingSchema`, `endpointTestSchema`        | novos schemas                              |
| `src/shared/endpoints/mapping.ts`                   | `mapEndpointPayload`                                 | seleção assíncrona                         |
| `src/shared/endpoints/service.ts`                   | `EndpointService.map`                                | async + `randomInt`                        |
| `src/functions/webhook-ingest.ts`                   | uso de `map`/`enqueueMessage`                        | await e metadados                          |
| `src/functions/admin-endpoints.ts`                  | `ROUTE_TEST`                                         | await + `now`                              |
| `src/shared/messages/types.ts`                      | `MessageJob`, `CreateQueuedJobInput`                 | campos opcionais                           |
| `src/shared/messages/schemas.ts`                    | `messageJobSchema`                                   | campos opcionais                           |
| `src/shared/messages/create-message.ts`             | `EnqueueMessageInput`                                | campos opcionais                           |
| `src/shared/messages/dynamo-job-repository.ts`      | `buildJobItem`                                       | persistir campos                           |
| `src/shared/messages/memory-job-repository.ts`      | `createQueued`                                       | persistir campos                           |
| `admin/src/lib/api/types.ts`                        | `EndpointMapping`, `EndpointTestResponse`, `JobView` | variantes/resultado/campos do job          |
| `admin/src/pages/EndpointsPage.tsx`                 | formulário                                           | editor de variantes; `mapping.text ?? ''`  |
| `admin/src/pages/JobsPage.tsx`                      | `JobView`                                            | exibir `variantId`/`strategy`              |
| `src/shared/endpoints/endpoints.test.ts`            | testes                                               | `map` async + variantes                    |
| `src/functions/webhook-ingest.test.ts`              | testes                                               | variante no job                            |
| `src/shared/messages/memory-job-repository.test.ts` | testes                                               | campos de auditoria                        |
| `docs/implementation-plan/03-api-and-data.md`       | endpoint                                             | documentar mapping                         |
| `docs/implementation-plan/README.md`                | índice                                               | incluir 37                                 |
| `CHANGELOG.md`                                      | histórico                                            | registrar feature                          |

### Não mudam

- `src/functions/messages-create.ts` (API geral continua texto fixo).
- `src/worker/*` (o job já chega com texto final).
- `serverless.yml` (sem nova Lambda/IAM/tabela).
- `local/create-infra.ts` (state já existe).

## 11. Constantes

```text
ENDPOINT_VARIANT_MAX = 20
ENDPOINT_VARIANT_ID_MAX_LENGTH = 64
ENDPOINT_VARIANT_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/
ENDPOINT_VARIANT_WEIGHT_MIN = 1
ENDPOINT_VARIANT_WEIGHT_MAX = 1000
ENDPOINT_VARIANT_DEFAULT_WEIGHT = 1
ENDPOINT_SELECTION_STRATEGY_FIXED = 'fixed'
ENDPOINT_SELECTION_STRATEGY_RANDOM = 'random'
ENDPOINT_SELECTION_STRATEGY_WEIGHTED = 'weighted'
ENDPOINT_SELECTION_STRATEGY_TIME_WINDOW = 'time_window'
ENDPOINT_SELECTION_STRATEGY_ROUND_ROBIN = 'round_robin'
ENDPOINT_SELECTION_STRATEGIES = [...]
ENDPOINT_SELECTION_DEFAULT_TIMEZONE = 'America/Sao_Paulo'
ENDPOINT_VARIANT_SCHEDULE_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/
ENDPOINT_VARIANT_DAYS_MIN = 1
ENDPOINT_VARIANT_DAYS_MAX = 7
ENDPOINT_VARIANT_COUNTER_PK_PREFIX = 'ENDPOINT_VARIANT_COUNTER#'
ENDPOINT_VARIANT_COUNTER_SK = 'counter'
ENDPOINT_VARIANT_COUNTER_TTL_SECONDS = 31_536_000
ENDPOINT_VARIANT_NO_ENABLED = 'ENDPOINT_VARIANT_NO_ENABLED'
ENDPOINT_VARIANT_NO_MATCHING = 'ENDPOINT_VARIANT_NO_MATCHING'
```

## 12. Tarefas ordenadas

### T1 — Constantes e tipos

- Adicionar constantes.
- Atualizar `EndpointMapping` com `variants?`, `selection?` e `text?`.
- Adicionar `EndpointVariant`, `EndpointVariantSchedule`, `EndpointSelection`.

Critério: `npm run build` passa.

### T2 — Schemas Zod

- Implementar `endpointVariantScheduleSchema`, `endpointVariantSchema`, `endpointSelectionSchema`.
- Atualizar `endpointMappingSchema` com `superRefine`.
- Atualizar `endpointTestSchema` com `now?`.

Critério: testes de validação cobrem todos os casos de erro.

### T3 — Seleção de variante

- Criar `variant-selection.ts` com:
  - `resolveTimezoneParts(nowIso, timezone)`
  - `matchesSchedule(schedule, parts)`
  - `weightedPick(variants, randomInt)`
  - `selectEndpointVariant(mapping, source, deps)`
- Estratégias e rodízio.
- Erros tipados com códigos.

Critério: testes determinísticos para cada estratégia.

### T4 — Mapeamento e serviço

- `mapEndpointPayload` passa a `async` e usa `selectEndpointVariant`.
- `EndpointService.map` passa a `async` e injeta `state` + `randomInt`.
- Retornar `variantId`/`strategy`.
- Atualizar `await` em `src/functions/webhook-ingest.ts` e `src/functions/admin-endpoints.ts`.
- Atualizar os testes que chamam `map`.

Critério: `webhook-ingest`, `admin-endpoints` e testes compilam com `await`.

### T5 — Job e auditoria

- Adicionar `variantId`, `strategy`, `endpointId` em `MessageJob`, `CreateQueuedJobInput`, schema, memória e Dynamo.
- `EnqueueMessageInput` aceita os campos.
- `webhook-ingest` passa os campos.
- Admin jobs mostra a variante (`admin/src/pages/JobsPage.tsx` e `JobView`).
- Documentar que duplicata por idempotência pode consumir um slot do rodízio; o job retornado mantém a variante original.

Critério: job criado com variante; itens antigos continuam válidos; teste de duplicata no rodízio.

### T6 — Admin de endpoints

- Tipos do admin.
- Formulário com modo texto/variações.
- Editor de variantes, pesos, schedules, estratégia, timezone e fallback.
- Teste dry-run com campo opcional “Simular horário” (`now`) e resultado com `variantId`/`strategy`.
- No editor, usar `endpoint.mapping.text ?? ''` e derivar o modo de `endpoint.mapping.variants`.
- Gerar `variantId` no cliente com `crypto.randomUUID()` ao adicionar variante.
- Lista mostra contagem de variantes/estratégia.

Critério: admin `lint/build/test` passa.

### T7 — Documentação

- Atualizar `03-api-and-data.md`.
- Atualizar `README.md`.
- `CHANGELOG.md`.
- Runbook se necessário.

### T8 — Validação final

- Backend: `format`, `lint`, `build`, `test`, `test:integration`, `package:dev`, `package:prod`.
- Admin: `format`, `lint`, `build`, `test`.
- E2E local: endpoint com random, weighted, time_window e round_robin.

## 13. Testes

### Validação

- Texto fixo válido.
- Variantes válidas.
- Texto + variantes → erro.
- Nenhum dos dois → erro.
- Variantes sem selection → erro.
- Schedule inválido, dias duplicados, start >= end.
- `fallbackVariantId` inexistente/desativado.
- `time_window` sem schedule/fallback.
- Timezone inválida.
- VariantId duplicado.

### Seleção

- `fixed` escolhe a primeira ativa.
- `random` com `randomInt` fixo.
- `weighted` respeita pesos.
- `time_window` manhã/tarde; fallback **não** aparece no pool normal; variante sem schedule só é usada como fallback.
- `round_robin` alterna e usa contador.
- Duplicata por idempotência não troca a variante do job existente.
- Timezone/DST com `Intl.DateTimeFormat`.
- Nenhuma ativa → erro.
- Todos os placeholders ausentes → erro no mapper.

### Mapping/serviço

- Endpoint legado (`text`) continua igual.
- Endpoint com variantes retorna `variantId`/`strategy`.
- Texto renderizado com placeholders.
- Texto acima do limite → erro.

### Webhook/admin

- Webhook cria job com variante.
- Idempotência retorna o mesmo job.
- Teste dry-run retorna variante.
- Admin cria/edita variantes.
- Admin 403 sem `ADMIN_MASTER`.

### Integração

- `incrementCounter` do rodízio no Dynamo local.

## 14. Rollout e rollback

- Mudança aditiva e compatível.
- Deploy backend e admin juntos.
- Sem migração.
- Rollback: reverter código; endpoints com `text` continuam válidos.
- Endpoints com `variants` deixariam de funcionar no código antigo; se necessário, manter `text` de fallback durante a transição.

## 15. Riscos

| Risco                              | Severidade | Mitigação                                   |
| ---------------------------------- | ---------- | ------------------------------------------- |
| Endpoint antigo quebrar            | Alta       | `text` continua válido; testes de regressão |
| `map` async mudar call sites       | Média      | Atualizar webhook/admin/testes; build       |
| Rodízio consumir slot em duplicata | Baixa      | Documentar; aceitável no MVP                |
| Timezone/DST                       | Média      | `Intl` com IANA; testes de horário          |
| Janela sem match                   | Média      | Fallback obrigatório                        |
| Texto renderizado grande           | Média      | Limite 4096 no mapper                       |
| Admin modal grande                 | Baixa      | Modal já tem scroll                         |
| `weight` todos zero                | Baixa      | Validação soma > 0                          |

## 16. Matriz de rastreabilidade

| Requisito | Tarefa | Teste                   |
| --------- | ------ | ----------------------- |
| RF1–RF6   | T1–T2  | validação               |
| RF7–RF14  | T3–T5  | seleção/mapping/webhook |
| RF15      | T4/T6  | dry-run                 |
| RF16      | T6     | admin                   |
| RF17      | T4/T5  | legado                  |
| RNF1      | —      | package                 |
| RNF2      | T3     | randomInt/now           |
| RNF3      | T3/T5  | revisão de logs         |
| RNF4      | T2     | validação               |
| RNF5      | T4     | build                   |
| RNF6      | T5     | itens antigos           |
| RNF7      | T8     | comandos                |

## 17. Perguntas resolvidas

- Variantes por endpoint, sem catálogo separado.
- Seleção no enfileiramento.
- Estratégias: random, weighted, time_window, round_robin (+ fixed).
- Time_window usa pesos.
- Sem janelas noturnas no MVP.
- `/messages` permanece texto fixo.
- Job guarda variante para auditoria.

## 18. Avaliação de prontidão

Status: **READY FOR REVIEW**.

- Comportamento atual e pontos de extensão verificados.
- Sem novas tabelas, Lambdas ou IAM.
- Compatibilidade preservada.
- Tarefas e testes mapeados.
- Nenhuma decisão bloqueante restante.

Próximo passo recomendado: `implementation-plan-review`.
