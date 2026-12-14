# Implementation Plan — Atlas Hub WPP Connector

Documentação de planejamento do conector de WhatsApp do Atlas Hub e do painel administrativo.

**Status atual:** Fase 1 (fundação local) implementada; Fases 2–9 pendentes.

> Nota: os caminhos `src/...` e `admin/...` citados nos documentos históricos referem-se à estrutura anterior. A estrutura atual é `backend/` e `frontend/`.

## Objetivo

Construir uma API e um painel administrativo para:

- enfileirar mensagens de texto;
- enviar mensagens via Baileys;
- simular um ritmo humano de presença, leitura e digitação;
- parear e revogar conexões do WhatsApp;
- acompanhar fila e DLQ;
- gerar e revogar API keys;
- operar tudo localmente antes de publicar na AWS.

## Decisões principais

| Tema                  | Decisão                                                  |
| --------------------- | -------------------------------------------------------- |
| Runtime               | 100% AWS Lambda + API Gateway + DynamoDB + SQS           |
| Worker                | Lambda acionada por SQS com `reservedConcurrency: 1`     |
| Fila                  | SQS FIFO com DLQ                                         |
| Persistência          | DynamoDB                                                 |
| Conteúdo              | Somente texto                                            |
| Cooldown              | Aleatório entre 90s e 110s                               |
| Pareamento            | Lambda dedicada com QR Code e auth state no DynamoDB     |
| Admin                 | React + Vite + TypeScript em AWS Amplify                 |
| Autenticação do admin | Amazon Cognito                                           |
| API keys              | Gerenciadas pelo admin e validadas por Lambda authorizer |
| Desenvolvimento       | 100% local com DynamoDB Local e ElasticMQ                |

## Ordem de leitura

1. [`00-CONTEXT-AND-DECISIONS.md`](./00-CONTEXT-AND-DECISIONS.md) — contexto, escopo e decisões.
2. [`01-ARCHITECTURE.md`](./01-ARCHITECTURE.md) — arquitetura e fluxos.
3. [`02-LOCAL-DEVELOPMENT.md`](./02-LOCAL-DEVELOPMENT.md) — ambiente local e comandos.
4. [`03-API-AND-DATA.md`](./03-API-AND-DATA.md) — API pública/admin, DynamoDB e SQS.
5. [`04-BAILEYS-WORKER-AND-QR.md`](./04-BAILEYS-WORKER-AND-QR.md) — worker, Baileys e pareamento.
6. [`05-ADMIN-PANEL-AND-AUTH.md`](./05-ADMIN-PANEL-AND-AUTH.md) — painel, Amplify, Cognito e API keys.
7. [`06-SECURITY-AND-RISKS.md`](./06-SECURITY-AND-RISKS.md) — segurança, riscos e limites.
8. [`07-TESTING-AND-ROLLOUT.md`](./07-TESTING-AND-ROLLOUT.md) — testes, CI e rollout.
9. [`08-IMPLEMENTATION-BACKLOG.md`](./08-IMPLEMENTATION-BACKLOG.md) — fases, tarefas e critérios de aceite.
10. [`09-PLAN-REVIEW.md`](./09-PLAN-REVIEW.md) — revisão adversarial e achados.
11. [`10-DETAILED-TASKS.md`](./10-DETAILED-TASKS.md) — tarefas por arquivo, símbolo e teste.
12. [`11-RE-REVIEW.md`](./11-RE-REVIEW.md) — segunda revisão e fechamento das lacunas.
13. [`12-APPROVAL-CONDITIONS.md`](./12-APPROVAL-CONDITIONS.md) — detalhamento das 5 condições de aprovação.
14. [`13-PHASE1-VALIDATION.md`](./13-PHASE1-VALIDATION.md) — validação da fundação local.
15. [`14-PHASE2-VALIDATION.md`](./14-PHASE2-VALIDATION.md) — validação de contratos e persistência.
16. [`15-PHASE3-VALIDATION.md`](./15-PHASE3-VALIDATION.md) — validação de autenticação e API keys.
17. [`16-PHASE4-VALIDATION.md`](./16-PHASE4-VALIDATION.md) — validação da API pública e admin.
18. [`17-PHASE5-VALIDATION.md`](./17-PHASE5-VALIDATION.md) — validação de Baileys e pareamento.
19. [`18-PHASE6-VALIDATION.md`](./18-PHASE6-VALIDATION.md) — validação do worker e fila.
20. [`19-PHASE7-VALIDATION.md`](./19-PHASE7-VALIDATION.md) — validação do painel admin.
21. [`20-PHASE8-VALIDATION.md`](./20-PHASE8-VALIDATION.md) — validação da infraestrutura AWS e do ambiente local.
22. [`21-QR-SSM-AND-ADMIN-E2E-PLAN.md`](./21-QR-SSM-AND-ADMIN-E2E-PLAN.md) — plano de SSM do QR e E2E local do admin.
23. [`22-QR-SSM-AND-ADMIN-E2E-VALIDATION.md`](./22-QR-SSM-AND-ADMIN-E2E-VALIDATION.md) — validação do SSM e do admin em navegador.
24. [`23-ATLAS-DESIGN-SYSTEM-ADMIN.md`](./23-ATLAS-DESIGN-SYSTEM-ADMIN.md) — admin com design system e componentes do Atlas.
25. [`24-PAIRING-QR-TTL-DECISION.md`](./24-PAIRING-QR-TTL-DECISION.md) — decisão sobre TTL do QR e timeout do Baileys.
26. [`25-IAC-VALIDATION.md`](./25-IAC-VALIDATION.md) — validação do IaC contra o padrão Atlas Hub V2.
27. [`26-DEPLOY-DEV-VALIDATION.md`](./26-DEPLOY-DEV-VALIDATION.md) — deploy e validação da stack `dev`.
28. [`27-WHATSAPP-PROVIDER-ABSTRACTION.md`](./27-WHATSAPP-PROVIDER-ABSTRACTION.md) — desacoplamento do provider de WhatsApp.
29. [`28-PAIRING-515-RECONNECT-FIX.md`](./28-PAIRING-515-RECONNECT-FIX.md) — reconexão após `515`.
30. [`29-PAIRING-STATUS-AND-SEND-READINESS-FIX.md`](./29-PAIRING-STATUS-AND-SEND-READINESS-FIX.md) — status `PAIRED` e prontidão de envio.
31. [`30-BAILEYS-COMPLIANCE-AUDIT.md`](./30-BAILEYS-COMPLIANCE-AUDIT.md) — auditoria de conformidade com Baileys.
32. [`31-DYNAMIC-ENDPOINTS-PLAN.md`](./31-DYNAMIC-ENDPOINTS-PLAN.md) — plano de endpoints dinâmicos de entrada.
33. [`32-CONNECTION-LINKS-PLAN.md`](./32-CONNECTION-LINKS-PLAN.md) — plano de links assinados de conexão WhatsApp.
34. [`33-CONNECTION-LINKS-PLAN-REVIEW.md`](./33-CONNECTION-LINKS-PLAN-REVIEW.md) — revisão do plano de links de conexão.
35. [`34-CONNECTION-LINKS-REREVIEW.md`](./34-CONNECTION-LINKS-REREVIEW.md) — re-revisão do plano de links de conexão.
36. [`35-CONNECTION-LINKS-IMPACT-ANALYSIS.md`](./35-CONNECTION-LINKS-IMPACT-ANALYSIS.md) — análise de impacto dos links de conexão.
37. [`36-CONNECTION-LINKS-STANDARDS.md`](./36-CONNECTION-LINKS-STANDARDS.md) — contrato de padrões para implementação.
38. [`37-ENDPOINT-MESSAGE-VARIANTS-PLAN.md`](./37-ENDPOINT-MESSAGE-VARIANTS-PLAN.md) — plano de variantes de mensagem por endpoint.
39. [`38-ENDPOINT-MESSAGE-VARIANTS-PLAN-REVIEW.md`](./38-ENDPOINT-MESSAGE-VARIANTS-PLAN-REVIEW.md) — revisão do plano de variantes de mensagem.
40. [`39-ENDPOINT-MESSAGE-VARIANTS-REREVIEW.md`](./39-ENDPOINT-MESSAGE-VARIANTS-REREVIEW.md) — re-revisão do plano de variantes de mensagem.
41. [`40-ENDPOINT-MESSAGE-VARIANTS-IMPACT-ANALYSIS.md`](./40-ENDPOINT-MESSAGE-VARIANTS-IMPACT-ANALYSIS.md) — análise de impacto das variantes de mensagem.
42. [`41-ENDPOINT-MESSAGE-VARIANTS-STANDARDS.md`](./41-ENDPOINT-MESSAGE-VARIANTS-STANDARDS.md) — contrato de padrões para implementação.
43. [`42-HUMAN-BEHAVIOR-COMPLIANCE-PLAN.md`](./42-HUMAN-BEHAVIOR-COMPLIANCE-PLAN.md) — plano de comportamento humano, pacing e conformidade.
44. [`43-HUMAN-BEHAVIOR-COMPLIANCE-PLAN-REVIEW.md`](./43-HUMAN-BEHAVIOR-COMPLIANCE-PLAN-REVIEW.md) — revisão independente do plano 42.
45. [`44-HUMAN-BEHAVIOR-COMPLIANCE-REREVIEW.md`](./44-HUMAN-BEHAVIOR-COMPLIANCE-REREVIEW.md) — re-revisão do plano 42.
46. [`45-ADMIN-SAFETY-AND-ACTION-LOADING.md`](./45-ADMIN-SAFETY-AND-ACTION-LOADING.md) — confirmação de ações sensíveis, fallback de webhook e loading obrigatório.
47. [`46-STATUS-GROUP-NEW-LEAD-COPY.md`](./46-STATUS-GROUP-NEW-LEAD-COPY.md) — mensagem explícita de novo lead no grupo Atlas.
48. [`47-HUMAN-TIMING-INTEGER-BOUNDS-FIX.md`](./47-HUMAN-TIMING-INTEGER-BOUNDS-FIX.md) — correção de limites inteiros no timing humano.
49. [`48-JOBS-ALL-FILTER.md`](./48-JOBS-ALL-FILTER.md) — filtro “Todos” na página de Jobs.
50. [`49-WORKER-HEALTH-DASHBOARD-PLAN.md`](./49-WORKER-HEALTH-DASHBOARD-PLAN.md) — plano do painel de saúde do worker.
51. [`50-WORKER-HEALTH-DASHBOARD-PLAN-REVIEW.md`](./50-WORKER-HEALTH-DASHBOARD-PLAN-REVIEW.md) — revisão independente do plano 49.
52. [`51-WORKER-HEALTH-DASHBOARD-IMPLEMENTATION.md`](./51-WORKER-HEALTH-DASHBOARD-IMPLEMENTATION.md) — implementação do painel de saúde do worker.
53. [`53-DELIVERY-ACK-AND-RECIPIENT-VALIDATION-PLAN.md`](./53-DELIVERY-ACK-AND-RECIPIENT-VALIDATION-PLAN.md) — plano de entrega real, validação de destinatário e ACK.
54. [`54-DELIVERY-ACK-IMPLEMENTATION.md`](./54-DELIVERY-ACK-IMPLEMENTATION.md) — implementação dos status, validação de destinatário, ACK, timeout e worker daemon.
55. [`55-CONVERSATION-STARTED-WEBHOOK-PLAN.md`](./55-CONVERSATION-STARTED-WEBHOOK-PLAN.md) — plano (revisão 5) de confirmação real de entrega (`DELIVERED`/`READ`), webhook `message.delivered` com `metadata.cardId`, `card.move` no board e webhook genérico `message.received` com roteamento abstrato pelo último endpoint do contato.
56. [`56-CONVERSATION-STARTED-WEBHOOK-PLAN-REVIEW.md`](./56-CONVERSATION-STARTED-WEBHOOK-PLAN-REVIEW.md) — histórico: revisão do escopo anterior (`conversation.started`), posteriormente reorientado no plano 55.
57. [`57-CONVERSATION-STARTED-WEBHOOK-PLAN-REREVIEW.md`](./57-CONVERSATION-STARTED-WEBHOOK-PLAN-REREVIEW.md) — histórico: primeira re-revisão do escopo anterior.
58. [`58-CONVERSATION-STARTED-WEBHOOK-PLAN-REVIEW-2.md`](./58-CONVERSATION-STARTED-WEBHOOK-PLAN-REVIEW-2.md) — histórico: segunda revisão do escopo anterior.
59. [`59-CONVERSATION-STARTED-WEBHOOK-PLAN-REREVIEW-2.md`](./59-CONVERSATION-STARTED-WEBHOOK-PLAN-REREVIEW-2.md) — histórico: segunda re-revisão do escopo anterior; não cobre a revisão 4.

## Princípios

- Local-first: toda funcionalidade deve rodar localmente antes de AWS.
- Nada de deploy, commit ou push sem autorização explícita.
- Segredos nunca no repositório.
- Logs sem PII, QR, credenciais ou conteúdo de mensagens.
- Versão do Baileys fixa e explícita.
- Mudanças incrementais, testáveis e documentadas.

## Próximo passo

Iniciar a Fase 1 do backlog: fundação local, dependências, configuração, schemas e repositórios DynamoDB.
