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

1. [`00-context-and-decisions.md`](./00-context-and-decisions.md) — contexto, escopo e decisões.
2. [`01-architecture.md`](./01-architecture.md) — arquitetura e fluxos.
3. [`02-local-development.md`](./02-local-development.md) — ambiente local e comandos.
4. [`03-api-and-data.md`](./03-api-and-data.md) — API pública/admin, DynamoDB e SQS.
5. [`04-baileys-worker-and-qr.md`](./04-baileys-worker-and-qr.md) — worker, Baileys e pareamento.
6. [`05-admin-panel-and-auth.md`](./05-admin-panel-and-auth.md) — painel, Amplify, Cognito e API keys.
7. [`06-security-and-risks.md`](./06-security-and-risks.md) — segurança, riscos e limites.
8. [`07-testing-and-rollout.md`](./07-testing-and-rollout.md) — testes, CI e rollout.
9. [`08-implementation-backlog.md`](./08-implementation-backlog.md) — fases, tarefas e critérios de aceite.
10. [`09-plan-review.md`](./09-plan-review.md) — revisão adversarial e achados.
11. [`10-detailed-tasks.md`](./10-detailed-tasks.md) — tarefas por arquivo, símbolo e teste.
12. [`11-re-review.md`](./11-re-review.md) — segunda revisão e fechamento das lacunas.
13. [`12-approval-conditions.md`](./12-approval-conditions.md) — detalhamento das 5 condições de aprovação.
14. [`13-phase1-validation.md`](./13-phase1-validation.md) — validação da fundação local.
15. [`14-phase2-validation.md`](./14-phase2-validation.md) — validação de contratos e persistência.
16. [`15-phase3-validation.md`](./15-phase3-validation.md) — validação de autenticação e API keys.
17. [`16-phase4-validation.md`](./16-phase4-validation.md) — validação da API pública e admin.
18. [`17-phase5-validation.md`](./17-phase5-validation.md) — validação de Baileys e pareamento.
19. [`18-phase6-validation.md`](./18-phase6-validation.md) — validação do worker e fila.
20. [`19-phase7-validation.md`](./19-phase7-validation.md) — validação do painel admin.
21. [`20-phase8-validation.md`](./20-phase8-validation.md) — validação da infraestrutura AWS e do ambiente local.
22. [`21-qr-ssm-and-admin-e2e-plan.md`](./21-qr-ssm-and-admin-e2e-plan.md) — plano de SSM do QR e E2E local do admin.
23. [`22-qr-ssm-and-admin-e2e-validation.md`](./22-qr-ssm-and-admin-e2e-validation.md) — validação do SSM e do admin em navegador.
24. [`23-atlas-design-system-admin.md`](./23-atlas-design-system-admin.md) — admin com design system e componentes do Atlas.
25. [`24-pairing-qr-ttl-decision.md`](./24-pairing-qr-ttl-decision.md) — decisão sobre TTL do QR e timeout do Baileys.
26. [`25-iac-validation.md`](./25-iac-validation.md) — validação do IaC contra o padrão Atlas Hub V2.
27. [`26-deploy-dev-validation.md`](./26-deploy-dev-validation.md) — deploy e validação da stack `dev`.
28. [`27-whatsapp-provider-abstraction.md`](./27-whatsapp-provider-abstraction.md) — desacoplamento do provider de WhatsApp.
29. [`28-pairing-515-reconnect-fix.md`](./28-pairing-515-reconnect-fix.md) — reconexão após `515`.
30. [`29-pairing-status-and-send-readiness-fix.md`](./29-pairing-status-and-send-readiness-fix.md) — status `PAIRED` e prontidão de envio.
31. [`30-baileys-compliance-audit.md`](./30-baileys-compliance-audit.md) — auditoria de conformidade com Baileys.
32. [`31-dynamic-endpoints-plan.md`](./31-dynamic-endpoints-plan.md) — plano de endpoints dinâmicos de entrada.
33. [`32-connection-links-plan.md`](./32-connection-links-plan.md) — plano de links assinados de conexão WhatsApp.
34. [`33-connection-links-plan-review.md`](./33-connection-links-plan-review.md) — revisão do plano de links de conexão.
35. [`34-connection-links-rereview.md`](./34-connection-links-rereview.md) — re-revisão do plano de links de conexão.
36. [`35-connection-links-impact-analysis.md`](./35-connection-links-impact-analysis.md) — análise de impacto dos links de conexão.
37. [`36-connection-links-standards.md`](./36-connection-links-standards.md) — contrato de padrões para implementação.
38. [`37-endpoint-message-variants-plan.md`](./37-endpoint-message-variants-plan.md) — plano de variantes de mensagem por endpoint.
39. [`38-endpoint-message-variants-plan-review.md`](./38-endpoint-message-variants-plan-review.md) — revisão do plano de variantes de mensagem.
40. [`39-endpoint-message-variants-rereview.md`](./39-endpoint-message-variants-rereview.md) — re-revisão do plano de variantes de mensagem.
41. [`40-endpoint-message-variants-impact-analysis.md`](./40-endpoint-message-variants-impact-analysis.md) — análise de impacto das variantes de mensagem.
42. [`41-endpoint-message-variants-standards.md`](./41-endpoint-message-variants-standards.md) — contrato de padrões para implementação.

## Princípios

- Local-first: toda funcionalidade deve rodar localmente antes de AWS.
- Nada de deploy, commit ou push sem autorização explícita.
- Segredos nunca no repositório.
- Logs sem PII, QR, credenciais ou conteúdo de mensagens.
- Versão do Baileys fixa e explícita.
- Mudanças incrementais, testáveis e documentadas.

## Próximo passo

Iniciar a Fase 1 do backlog: fundação local, dependências, configuração, schemas e repositórios DynamoDB.
