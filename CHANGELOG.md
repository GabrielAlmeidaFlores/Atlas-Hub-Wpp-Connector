# Changelog

Todas as mudanças relevantes deste projeto são documentadas neste arquivo.

O formato segue [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/) e o projeto usa versionamento semântico.

## [Unreleased]

### Added

- Política de pacing do worker com warm-up, rampa diária e quotas por minuto, hora e dia.
- Modelo de digitação com WPM, distribuições log-normal/Gaussiana e pausas de pensamento.
- Cooldown aplicado também após falha terminal e retry.
- Modo shadow e kill switch da política de envio.

- Padronização da UI do admin com componentes reutilizáveis (`Button`, `Field`, `Input`, `Textarea`, `Checkbox`, `Badge`, `Card`, `Alert`, `SegmentedControl`, `ToggleChip`).
- Documentação do design system em `admin/DESIGN.md`.
- Refinamento visual: empty states compactos, status de conexão traduzidos e hero de conexão rebalanceado.
- Variantes de mensagem por endpoint com estratégias `fixed`, `random`, `weighted`, `time_window` e `round_robin`.
- Variáveis dinâmicas (`envs`) por endpoint, editáveis no admin e utilizáveis em paths/templates via `env.CHAVE`.
- ENVs tipadas por endpoint com `string`, `number`, `boolean`, `null`, objeto e array JSON.
- Suporte a `env.CHAVE` em `mapping.to`, `mapping.idempotencyKey`, templates, `requiredPaths` e condições.
- Resolução de JID individual e de grupo como destinatário em `mapping.to`.
- Webhooks de saída por endpoint, com múltiplos destinos, secret Bearer write-only e eventos `message.sent`/`message.failed`.
- Fila FIFO `WebhookQueue` com DLQ, `webhookWorker` e alarme de DLQ.
- Prevenção de loop de webhook por `origin = webhook`, retry para `409` e idempotência por `deliveryId`.
- Editor de webhooks no admin, com ativação, eventos, conteúdo opcional e teste de destino.
- Editor de variantes no endpoint do admin, com peso, janela de horário, timezone e fallback.
- Auditoria de `variantId`, `strategy` e `endpointId` nos jobs.
- Teste dry-run de endpoint com horário simulado.
- Links assinados de conexão (`/connect/{token}`) com validade configurável, uso único e revogação automática dos pendentes.
- Tela **Conexão → Links de conexão** no admin, com geração, cópia, listagem e revogação.
- Endpoints admin `POST/GET /admin/connection/links` e `DELETE /admin/connection/links/{linkId}`.
- `StateRepository.listByPk` para listar itens por partição.
- Constantes, tipos e serviço de links de conexão.
- Testes unitários e de handler para links de conexão.
- Runbook `docs/runbooks/CONNECTION-LINKS.md`.
- Access log do API Gateway sem `$context.path` para não expor tokens de link.
- Planejamento completo do conector e do painel administrativo em [`docs/implementation-plan`](./docs/implementation-plan/README.md).
- Decisão de arquitetura 100% AWS Lambda + API Gateway + DynamoDB + SQS.
- Planejamento do worker Baileys com fila FIFO, cooldown aleatório e comportamento humano.
- Planejamento do fluxo de pareamento por QR Code com persistência de sessão no DynamoDB.
- Planejamento do painel admin em AWS Amplify com autenticação Cognito.
- Planejamento de API keys gerenciadas pelo painel admin.
- Planejamento do ambiente de desenvolvimento 100% local com DynamoDB Local e ElasticMQ.
- Revisão adversarial do plano em `docs/implementation-plan/09-PLAN-REVIEW.md`.
- Tarefas executáveis por arquivo e símbolo em `docs/implementation-plan/10-DETAILED-TASKS.md`.
- Segunda revisão com fechamento de lacunas em `docs/implementation-plan/11-RE-REVIEW.md`.
- Runbooks de pareamento, DLQ, queda do worker e rotação de API key.
- Contrato de requeue manual de jobs com falha.
- Correção do fluxo local de pareamento antes do worker.
- Definição de memória, MFA, KMS e WAF para a primeira fase.
- Detalhamento das condições de aprovação em `docs/implementation-plan/12-APPROVAL-CONDITIONS.md`.
- Fase 1 — fundação local:
  - dependências AWS SDK, Baileys 7.0.0, QR Code, ULID, JWT e ferramentas locais;
  - `local/docker-compose.yml` com DynamoDB Local e ElasticMQ;
  - `local/elasticmq.conf` com filas FIFO e DLQ;
  - scripts `local:infra`, `local:down`, `local:tables`, `local:seed` e `local:reset`;
  - `local/create-infra.ts`, `local/reset.ts` e `local/seed.ts`;
  - `.env.local.example`;
  - clients DynamoDB e SQS com suporte a endpoint local;
  - módulo de hash/geração de API key;
  - testes de helpers de ambiente;
  - `serverless.yml` mantido em `nodejs20.x` (compatível com Serverless Framework 3); Node 22+ no ambiente local;
  - validação completa da Fase 1 em `docs/implementation-plan/13-PHASE1-VALIDATION.md`.
- Fase 2 — contratos e persistência:
  - schemas Zod de mensagem, fila e job;
  - tipos de status e paginação;
  - `DynamoJobRepository` e `MemoryJobRepository`;
  - `DynamoStateRepository` e `MemoryStateRepository`;
  - `OutboundQueue` com publish, receive, delete e peek de DLQ;
  - testes unitários e de integração;
  - validação em `docs/implementation-plan/14-PHASE2-VALIDATION.md`.
- Fase 3 — autenticação e API keys:
  - tipos, erros, validação e serviço de API keys;
  - repositórios DynamoDB e memória;
  - Lambda authorizer Cognito + API key;
  - modo local protegido por `LOCAL_MODE`;
  - helpers de auth e respostas 201/403/409/500;
  - endpoints admin de criação, listagem e revogação;
  - testes unitários e de integração;
  - validação em `docs/implementation-plan/15-PHASE3-VALIDATION.md`.
- Fase 4 — API pública e admin:
  - `POST /messages` e `GET /messages/{id}`;
  - handlers admin de jobs, fila, DLQ, conexão e QR;
  - auditoria de ações administrativas;
  - `ConnectionService`, trigger de pareamento e QR SVG/HTML;
  - `deleteByPk` no state repository;
  - mascaramento de telefone e `textPreview`;
  - respostas `accepted` e `gone`;
  - testes unitários e de integração;
  - validação em `docs/implementation-plan/16-PHASE4-VALIDATION.md`.
- Fase 5 — Baileys e pareamento:
  - `DynamoDbAuthState` com credenciais e Signal keys;
  - connection manager Baileys;
  - pairing worker com QR, open, loggedOut e timeout;
  - locks de pareamento/socket e liberação no finally;
  - pareamento local em `pairing:dev`;
  - testes com socket fake;
  - validação em `docs/implementation-plan/17-PHASE5-VALIDATION.md`.
- Fase 6 — Worker e fila:
  - unread tracker;
  - human behavior com presença, leitura e digitação;
  - conversão E.164 para JID;
  - processor de jobs com transições de status;
  - worker SQS com lock, heartbeat e partial batch response;
  - pacing/cooldown persistido;
  - testes unitários;
  - validação em `docs/implementation-plan/18-PHASE6-VALIDATION.md`.
- Fase 7 — Admin frontend:
  - scaffold Vite/React/TypeScript com Tailwind;
  - auth Cognito/local;
  - cliente HTTP autenticado;
  - dashboard, conexão/QR, fila/DLQ, jobs e API keys;
  - `amplify.yml`;
  - testes do cliente HTTP;
  - validação em `docs/implementation-plan/19-PHASE7-VALIDATION.md`.
- Fase 8 — Infraestrutura AWS:
  - `serverless.yml` com 13 funções, authorizer, Cognito, DynamoDB, SQS/DLQ, IAM e alarmes;
  - authorizer nativo `REQUEST` com TTL 0;
  - variáveis `AUTH_MODE` e `LOCAL_MODE` configuráveis;
  - leitura de `Authorization` sem diferenciar maiúsculas/minúsculas;
  - suporte local a `routeArn`;
  - plugin `plugins/local-env.cjs` para refs CloudFormation no offline;
  - validação local de health, admin, fila, DLQ, jobs e API keys;
  - validação em `docs/implementation-plan/20-PHASE8-VALIDATION.md`.
- Token público de QR em SSM:
  - leitura em runtime com `@aws-sdk/client-ssm`;
  - precedência `QR_ACCESS_TOKEN` > `QR_SSM_PARAMETER_NAME`;
  - cache por cold start e deduplicação de chamadas;
  - IAM `ssm:GetParameter` nas funções públicas;
  - documentação de criação e rotação.
- Validação E2E local do admin:
  - login, dashboard, conexão/QR, fila, DLQ, jobs e API keys em navegador real;
  - correção da rota `DELETE /admin/api-keys/{keyId}` no `serverless.yml`;
  - validação em `docs/implementation-plan/22-QR-SSM-AND-ADMIN-E2E-VALIDATION.md`.
- Deploy `dev` na AWS:
  - stack `atlas-hub-wpp-connector-dev` em `UPDATE_COMPLETE`;
  - endpoint `https://kdabqy5c7a.execute-api.sa-east-1.amazonaws.com/dev`;
  - 13 funções Lambda, 4 tabelas DynamoDB, 2 filas SQS, Cognito, API Gateway com logs, SNS e 3 alarmes;
  - validação de health, autenticação, status público e SSM;
  - concorrência reservada removida por limite da conta; SQS com `maximumConcurrency: 2` e locks do DynamoDB preservando a serialização;
  - validação em `docs/implementation-plan/26-DEPLOY-DEV-VALIDATION.md`.
- Alinhamento de IaC ao padrão Atlas Hub V2:
  - tag `STAGE` adicionada em tags, stack tags e recursos;
  - `Repository` alinhado para `Atlas-Hub-V2`;
  - nomes explícitos para tabelas DynamoDB e roles IAM;
  - API Gateway com access logging e execution logging;
  - assinatura SNS opcional via `OPS_ALERT_EMAIL`;
  - validação em `docs/implementation-plan/25-IAC-VALIDATION.md`.
- Admin publicado no Amplify:
  - app `atlas-hub-wpp-connector-admin-dev` (`d20o4ue1800qgn`);
  - branch `dev`;
  - URL `https://dev.d20o4ue1800qgn.amplifyapp.com`;
  - build com variáveis Cognito/API de produção;
  - rewrite SPA e `Cache-Control` configurados;
  - deploy via `create-deployment`/`start-deployment`, seguindo o padrão Atlas Hub V2.
- Login Cognito com primeiro acesso:
  - tratamento do desafio `NEW_PASSWORD_REQUIRED`;
  - tela para definir senha permanente;
  - associação do usuário inicial ao grupo `ADMIN_MASTER`.
- Admin com design system do Atlas:
  - tokens navy/gold, radius 0 e fontes Roboto/Montserrat;
  - componentes `PageHeader`, `StatCard`, `DataTable`, `Modal`, `Select`, `EmptyState`, `ConfirmDialog`, `ToastProvider`, `Tooltip`, `Skeleton` e `Spinner`;
  - shell com sidebar, logo, header e menu mobile;
  - login com `AuthShell`;
  - assets oficiais copiados para `admin/public`;
  - validação visual local em desktop e mobile;
  - registro em `docs/implementation-plan/23-ATLAS-DESIGN-SYSTEM-ADMIN.md`.
- Correção do pareamento local:
  - `pairing:dev` compila o worker com esbuild para compatibilidade com Baileys ESM;
  - admin atualiza o QR automaticamente enquanto o status for `PAIRING`;
  - mensagem de geração de QR no lugar do estado vazio durante o pareamento;
  - timeout de 90s no admin com mensagem acionável quando nenhum QR é gerado;
  - status `PAIRING` antigo sem QR é reportado como `UNPAIRED` sem escrita em leitura;
  - QR expirado deixa de ser retornado, mas o registro permanece para o cálculo de status;
  - worker atualiza o status ao receber QR e registra locks ocupados;
  - `pairing:reset` remove apenas locks, QR e status do pareamento, com proteção contra worker ativo e exit code de recusa;
  - decisão de TTL do QR registrada e aplicada em `docs/implementation-plan/24-PAIRING-QR-TTL-DECISION.md`;
  - timeout do admin reiniciado a cada QR novo;
  - `GET /admin/connection/qr` não inicia mais pareamento; apenas `POST /admin/connection/pair` dispara;
  - teste cobrindo leitura do QR sem mutação de estado;
  - status público deixa de reportar `PAIRING` após o QR expirar e a janela de graça;
  - TTL do QR alinhado ao timeout de QR do Baileys;
  - documentação de timeout, locks e reset no runbook de pareamento.
- Correções de robustez no admin:
  - tratamento de erro na carga inicial de API keys;
  - erro de atualização da lista separado do erro de criação/revogação;
  - imports absolutos nos componentes copiados;
  - datas formatadas nas telas de conexão e fila.
- Desacoplamento do provider de WhatsApp:
  - contrato neutro em `src/providers/whatsapp/types.ts`;
  - adaptador Baileys isolado em `src/providers/baileys/`;
  - `whatsAppProvider` como único ponto de seleção do provider;
  - worker e pareamento dependem apenas de `WhatsAppProvider`;
  - nenhum import de `@whiskeysockets/baileys` fora de `src/providers/baileys`;
  - worker e utilitários renomeados para `src/worker/whatsapp/`;
  - `delay`/`sleep` próprios em `src/shared/core/`;
  - documentação em `docs/implementation-plan/27-WHATSAPP-PROVIDER-ABSTRACTION.md`.
- Correção do pareamento após `515 — restart required`:
  - o worker salva as credenciais e reconecta com um novo socket;
  - o status `PAIRED` só é gravado quando a conexão abre de fato;
  - eventos de sockets antigos são ignorados;
  - falha ao fechar socket não impede a liberação dos locks;
  - teste cobrindo reconexão e `PAIRED` apenas no `open`;
  - documentação em `docs/implementation-plan/28-PAIRING-515-RECONNECT-FIX.md`.
- Correção do status e da prontidão de envio:
  - eventos de conexão após a conclusão não sobrescrevem mais `PAIRED` para `UNPAIRED`;
  - o envio espera `connection: open` em vez de apenas o WebSocket abrir;
  - teste cobrindo `close` após `open`;
  - envio real validado com as credenciais salvas;
  - documentação em `docs/implementation-plan/29-PAIRING-STATUS-AND-SEND-READINESS-FIX.md`.
- Alinhamento com as recomendações do Baileys:
  - logger dedicado e `getMessage` no socket;
  - `available` como presença de socket e `composing`/`paused` por chat;
  - listener de `messages.upsert` registrado antes de `waitForOpen`;
  - revisão de QR, reconexão, leitura e envio;
  - documentação em `docs/implementation-plan/30-BAILEYS-COMPLIANCE-AUDIT.md`.
- Tempo de digitação proporcional à mensagem:
  - duração aleatória entre 1 e 3 segundos por caractere;
  - teto de 120 segundos por envio;
  - atualização de presença `composing` durante todo o período.

### Changed

- Repositório reorganizado em `backend/` (API, Serverless, testes e infra local) e `frontend/` (painel admin), alinhado ao Atlas Hub V2.

### Fixed

- TTL dos contadores de state agora é gravado como epoch absoluto, evitando que o contador de rodízio expire prematuramente no DynamoDB.
- Contador de rodízio é liberado em erro de renderização, falha de enfileiramento e requisição duplicada.
- `time_window` não pode mais ser salvo sem variante ativa de fallback e sem ao menos uma janela de horário.
- Endpoints não podem ser salvos sem nenhuma variante ativa.
- Schedules só são enviados para endpoints com estratégia `time_window`.
- Modal de QR exibe erro de pareamento em vez de loader indefinido.
- Listagem de links ignora registros malformados em vez de falhar por completo.

## [Unreleased] — endpoints dinâmicos

### Added

- Endpoints HTTP configuráveis em `/hooks/{slug}`.
- Token de API por endpoint, com hash, prefixo e rotação.
- Mapeamento declarativo de payload, template e condições.
- Rate limit de 60 req/min por endpoint.
- Histórico de requests correlacionado com jobs.
- Administração de endpoints no painel admin.
- Plano e revisão em `docs/implementation-plan/31-DYNAMIC-ENDPOINTS-PLAN.md`.
- Runbook de rotação em `docs/runbooks/ENDPOINT-TOKEN-ROTATION.md`.

## [0.1.0] - 2026-12-02

### Added

- Scaffold inicial do `atlas-hub-wpp-connector`.
- Estrutura Serverless Framework 3 com TypeScript, esbuild e Node.js 22.
- Health check público em `GET /health`.
- Logger estruturado, respostas HTTP padronizadas e validação com Zod.
- Configuração estrita de TypeScript, ESLint e Prettier.
- Regras ESLint customizadas:
  - `atlas/no-magic-numbers`;
  - `atlas/no-magic-strings`;
  - `atlas/require-named-conditions`;
  - `atlas/no-inline-function-arguments`;
  - `atlas/no-relative-imports`.
- Alias de importação `@/` integrado ao TypeScript, Vitest e esbuild.
- Pipeline de qualidade com lint, typecheck, testes e package.
- Documentação inicial em `README.md`, `AGENTS.md` e `docs/ESLINT-RULES.md`.
