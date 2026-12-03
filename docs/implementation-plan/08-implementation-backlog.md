# 08 — Backlog de implementação

## Fase 0 — Documentação

- [x] Criar `CHANGELOG.md`.
- [x] Criar `docs/implementation-plan`.
- [x] Documentar arquitetura, API, dados, worker, admin, segurança e testes.
- [x] Revisar o plano e registrar achados em `09-plan-review.md`.
- [x] Detalhar tarefas por arquivo/símbolo em `10-detailed-tasks.md`.
- [x] Executar a segunda revisão em `11-re-review.md`.
- [ ] Revisar o plano com o time.

**Pronto quando:** documentação revisada e aprovada.

> As tarefas executáveis, com arquivos, símbolos, dependências e testes, estão em [`10-detailed-tasks.md`](./10-detailed-tasks.md).

## Fase 1 — Fundação local

- [x] Adicionar dependências do projeto.
- [x] Criar `local/docker-compose.yml`.
- [x] Criar `local/elasticmq.conf`.
- [x] Criar script de tabelas e filas locais.
- [x] Criar `.env.local.example`.
- [x] Criar configuração de ambiente local.
- [x] Criar cliente DynamoDB/SQS com endpoint local.
- [x] Criar scripts `local:infra`, `local:down`, `local:tables`, `local:seed`, `local:reset`.
- [x] Implementar `local/create-infra.ts`, `local/reset.ts` e `local/seed.ts`.
- [x] Criar `src/shared/api-keys/crypto.ts`.
- [x] Validar health local e package dev.

**Pronto quando:** API sobe localmente e acessa DynamoDB/SQS locais. **Concluído.**

## Fase 2 — Contratos e persistência

- [x] Criar schemas Zod de mensagem.
- [x] Criar tipos de job, status e conexão.
- [x] Criar repositório de jobs.
- [x] Criar repositório de state.
- [x] Criar producer/consumer SQS.
- [x] Criar testes unitários e de integração.
- [ ] Criar repositório de API keys (movido para a Fase 3).

**Pronto quando:** job é criado, consultado e enfileirado localmente. **Concluído.**

## Fase 3 — Autenticação e API keys

- [x] Criar geração e hash de API key.
- [x] Criar repositório DynamoDB e memória.
- [x] Criar `ApiKeyService`.
- [x] Criar Lambda authorizer.
- [x] Criar modo de auth local.
- [x] Criar helpers de auth.
- [x] Criar endpoints admin de API keys.
- [x] Testes de escopo, revogação, expiração e limite.

**Pronto quando:** API key local e Cognito funcionam nos testes. **Concluído.**

## Fase 4 — API pública e admin

- [x] `POST /messages`.
- [x] `GET /messages/{id}`.
- [x] `GET /admin/connection`.
- [x] `GET /admin/connection/qr`.
- [x] `POST /admin/connection/pair`.
- [x] `DELETE /admin/connection`.
- [x] `GET /admin/queue`.
- [x] `GET /admin/dlq`.
- [x] `GET /admin/jobs`.
- [x] `POST /admin/jobs/{id}/resolve`.
- [x] `POST /admin/jobs/{id}/requeue`.
- [x] `POST /admin/jobs/{id}/reveal`.
- [x] Auditoria de ações admin.
- [x] Testes de handlers e contratos.

**Pronto quando:** todos os endpoints respondem localmente com auth. **Concluído.**

## Fase 5 — Baileys e pareamento

- [x] `DynamoDbAuthState`.
- [x] Connection manager.
- [x] Pairing worker.
- [x] QR no DynamoDB.
- [x] Endpoint de QR HTML (Fase 4).
- [x] Endpoint de status (Fase 4).
- [x] `pairing:dev`.
- [x] Testes com socket fake.

**Pronto quando:** QR é gerado, escaneado e sessão persiste no DynamoDB. **Concluído em código; teste real pendente.**

## Fase 6 — Worker e fila

- [x] Worker Lambda com SQS.
- [x] Lock de worker.
- [x] Pacing persistido.
- [x] Comportamento humano.
- [x] Unread tracker.
- [x] Heartbeat.
- [x] Tratamento de falhas e partial batch response.
- [x] Testes com fake timers e socket fake.

**Pronto quando:** worker processa lote local com cooldown correto. **Concluído em código; envio real pendente.**

## Fase 7 — Admin frontend

- [x] Scaffold Vite/React/TypeScript.
- [x] Tailwind e layout.
- [x] Login Cognito/local.
- [x] Dashboard de conexão.
- [x] Página de QR.
- [x] Fila e DLQ.
- [x] Jobs com resolve/requeue/reveal.
- [x] API keys.
- [x] Testes do cliente HTTP.
- [x] `amplify.yml`.

**Pronto quando:** admin roda em `localhost:5173` e consome a API local. **Concluído em código; deploy pendente.**

## Fase 8 — Amplify e infraestrutura AWS

- [x] `amplify.yml`.
- [x] User Pool, client e grupo `ADMIN_MASTER`.
- [x] API Gateway authorizers.
- [x] SQS/DLQ.
- [x] DynamoDB.
- [x] Lambdas.
- [x] IAM.
- [x] Alarmes.
- [x] SSM para QR token.
- [x] Deploy da stack em dev.
- [x] Deploy do admin no Amplify.

**Pronto quando:** stack dev sobe e o admin acessa a API dev. **Stack dev e admin no Amplify ativos em 2026-12-03; login/pareamento real pendentes. Ver [`26-deploy-dev-validation.md`](./26-deploy-dev-validation.md).**

## Fase 9 — Homologação e produção

- [ ] E2E local completo.
- [ ] E2E dev com número de teste.
- [ ] Revisão de segurança.
- [ ] Revisão de riscos.
- [ ] Aprovação explícita.
- [ ] Deploy prod.
- [ ] Pareamento prod.
- [ ] Monitoramento 24h.

**Pronto quando:** envio real controlado funciona e alarmes estão ativos.

## Dívida técnica registrada

- [ ] Avaliar upgrade para Serverless Framework 4 e Vitest 4 para eliminar CVEs de desenvolvimento.
- [ ] Revisar `npm audit` antes de cada release.
- [ ] Manter `npm audit --omit=dev` em zero.

## Dependências críticas

- Número de teste disponível.
- Cognito configurado com grupo `ADMIN_MASTER`.
- Conta AWS com permissões.
- Retenção definida em ADR-015.
- Aprovação para usar Baileys em produção.
- Correções do `09-plan-review.md` aplicadas (feito).
- Revisão do `10-detailed-tasks.md` pelo time.

## Definition of done global

- Código segue as regras ESLint.
- Testes passam.
- Sem segredos no repositório.
- Documentação atualizada.
- CHANGELOG atualizado.
- Nenhum deploy sem autorização explícita.
