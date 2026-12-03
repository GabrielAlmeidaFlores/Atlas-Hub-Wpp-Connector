# 35 — Análise de impacto: links de conexão

## 1. Resumo executivo

A implementação é **aditiva** e reutiliza a tabela `state`, o `ConnectionService`, o `PairingTrigger` e a Lambda de pareamento existentes. O impacto direto fica restrito ao novo fluxo de links e à tela **Conexão**. Há três superfícies compartilhadas que exigem cuidado:

1. **Formato global de access log** em `serverless.yml` (remoção de `$context.path`).
2. **`StateRepository`** (novo método `listByPk` em uma interface compartilhada).
3. **`markPairing`/`clearPairing`**, que apagam `AUTH/creds`, reutilizados no novo handler.

Gate: **CLEAR WITH CONDITIONS**.

## 2. Plano e revisão analisados

- Plano: `docs/implementation-plan/32-connection-links-plan.md` (Revisão 2).
- Revisão: `docs/implementation-plan/34-connection-links-rereview.md` (APPROVED WITH CONDITIONS).
- Repositório: `project/Atlas-Hub-Wpp-Connector`, branch `master`.
- Estado local: alterações não commitadas anteriores em `admin/src/components/ui/modal/index.tsx`, `admin/src/pages/EndpointsPage.tsx`, `docs/implementation-plan/README.md` e docs de planejamento. Não fazem parte deste escopo, mas serão preservadas.
- Método: inspeção estática read-only.

## 3. Grafo de impacto confirmado

| Origem                     | Dependência                | Evidência                                       | Impacto                                             |
| -------------------------- | -------------------------- | ----------------------------------------------- | --------------------------------------------------- |
| `ConnectLinkService`       | `StateRepository.listByPk` | `src/shared/state/state-repository.ts`          | novo método na interface                            |
| `StateRepository`          | `DynamoStateRepository`    | `src/shared/state/dynamo-state-repository.ts`   | nova `QueryCommand`                                 |
| `StateRepository`          | `MemoryStateRepository`    | `src/shared/state/memory-state-repository.ts`   | novo filtro                                         |
| `StateRepository`          | consumidores existentes    | `ConnectionService`, `EndpointService`, workers | nenhum uso novo obrigatório; compatível             |
| `connect-link` handler     | `ConnectionService`        | `src/shared/connection/connection-service.ts`   | `markPairing`, `clearPairing`, `getStatus`, `getQr` |
| `connect-link` handler     | `PairingTrigger`           | `src/shared/connection/pairing-trigger.ts`      | invocação da Lambda existente                       |
| `admin-connection` handler | `ConnectLinkService`       | `src/functions/admin-connection.ts`             | novas rotas                                         |
| `AuditAction`              | audit handlers             | `src/shared/audit/types.ts`                     | união aditiva                                       |
| `serverless.yml`           | access log global          | `provider.logs.restApi.format`                  | remove `path` de todas as rotas                     |
| `serverless.yml`           | nova Lambda/IAM/rotas      | `functions`/`resources`                         | recurso adicional                                   |
| `ConnectionPage.tsx`       | `API_BASE_URL` + API admin | `admin/src/lib/env.ts`, `client.ts`             | nova seção de UI                                    |

## 4. Contratos afetados

- `StateRepository`: novo método abstrato `listByPk(pk, maxItems?)`. Implementações no repo: apenas `DynamoStateRepository` e `MemoryStateRepository` (confirmado por busca). Não há mocks estruturais adicionais.
- `AuditAction`: novos valores `CONNECTION_LINK_CREATE` e `CONNECTION_LINK_REVOKE`. Não há `switch` exaustivo sobre `AuditAction` no repositório; adição é compatível.
- Rotas novas: `GET /connect/{token}`, `POST /connect/{token}/start`, `POST/GET/DELETE /admin/connection/links*`. Não há colisão com rotas existentes.
- `GET /connection/qr` existente **não muda de contrato**.
- Formato de access log: mudança global de observabilidade, não de contrato de API.

## 5. Comportamentos existentes em risco

| Comportamento                                    | Risco | Cenário                                                           | Mitigação                                                                                   |
| ------------------------------------------------ | ----- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| QR público atual (`GET /connection/qr`)          | Baixo | Nenhuma alteração no handler; apenas o log global muda            | Rodar testes existentes de `connection-qr`/`admin-connection-qr` e smoke test               |
| `markPairing`/`clearPairing` apagam `AUTH/creds` | Médio | Novo `POST /start` pode ser chamado quando há sessão válida       | `create` retorna `409` para `PAIRED`/`CONNECTED`; só permitir link quando `UNPAIRED`; teste |
| Access logs de todas as rotas                    | Médio | Remover `path` pode quebrar dashboards/alerts que usam esse campo | Manter `resourcePath`; verificar dashboards antes do deploy                                 |
| Listagem/escrita na `state`                      | Baixo | Novo `Query` na partição `CONNECT_LINK`                           | Partição isolada; sem colisão; cap 50                                                       |
| Admin `ConnectionPage`                           | Baixo | Nova seção pode afetar layout/estado do QR                        | Build/lint; teste manual da tela                                                            |
| Autorização admin                                | Baixo | Novas rotas herdam `requireCognito`/`requireAdminMaster`          | Testes 403                                                                                  |
| Rate limit                                       | Baixo | Chaves novas `CONNECT_LINK_RATE#*`                                | Prefixo isolado                                                                             |

## 6. Persistência e dados

- Sem migração. Novos itens usam `pk = CONNECT_LINK`, `sk = <linkId>`.
- A tabela `state` já tem TTL habilitado; novos itens usam `ttl`.
- Não há leitura/escrita em tabelas de jobs, endpoints, API keys ou audit além do registro de auditoria.
- O `Query` por `pk = CONNECT_LINK` não afeta itens `CONNECTION`, `AUTH`, `PAIRING`, `LOCK`, `HEARTBEAT`, `PACING` ou `RATE#*`.
- Rollback: itens podem ser removidos por `deleteByPk('CONNECT_LINK')` ou TTL.

## 7. Segurança e privacidade

- Token em URL: mitigado por `no-store`, `no-referrer`, `X-Frame-Options`, CSP e uso único.
- Token em access log: **risco confirmado** no estado atual; o plano remove `$context.path`. Condição: validar em dev.
- `markPairing` apaga credenciais Baileys. Como o link só é criado com conexão `UNPAIRED`, a operação é esperada. Ainda assim, o teste deve cobrir que uma conexão ativa nunca chega ao `POST /start` (409).
- O `error` de access log pode conter mensagens; o handler não deve incluir token.
- O link não é vinculado a número (decisão do produto). Risco residual alto, aceito, com validade curta e uso único.
- Auditoria sem token.

## 8. Concorrência e assincronismo

- `PairingTrigger` invoca a Lambda de pareamento; o worker já tem lock (`PAIRING`/`socket`). Chamadas duplicadas não criam dois workers, mas geram invocações.
- O plano evita re-disparo quando o status já é `PAIRING` e limita `POST /start` a 10/min.
- Corrida entre `create` e início de pareamento: o `create` verifica status; se o status mudar entre a checagem e o `put`, pode existir link durante `PAIRING`. Impacto baixo; o `resolve` trata.
- Corrida entre dois admins criando links: ambos podem revogar/criar; o último vence. Baixo; single-admin.
- `GET` grava `USED`/`EXPIRED`; falha de escrita é tolerada (warn) sem bloquear a página.

## 9. Performance e operação

- `Query` na partição `CONNECT_LINK` com `Limit` 50: custo baixo.
- `GET` da página de QR a cada 3s: ~20 req/min por página; abaixo do limite de 60/min. Cada request faz `getStatus`, `getQr` e talvez `put` (uma vez).
- `POST /start` invoca Lambda de pareamento (timeout 900s, 1024 MB). Limite 10/min e não re-disparo reduzem custo.
- Remoção de `path` do log global reduz observabilidade de rotas sem parâmetro; `resourcePath` cobre templates.
- Novos alarmes recomendados: erros 5xx em `connectLink`, volume de 429, falhas de invocação do pairing.

## 10. Registro de riscos

| ID  | Risco                                      | Severidade | Probabilidade          | Mitigação                                         | Verificação                     |
| --- | ------------------------------------------ | ---------- | ---------------------- | ------------------------------------------------- | ------------------------------- |
| I1  | Token em access log                        | Alta       | Alta (se não corrigir) | remover `$context.path`                           | grep + CloudWatch em dev        |
| I2  | `clearPairing` apaga AUTH com sessão ativa | Média      | Baixa                  | 409 em `PAIRED`/`CONNECTED`                       | teste admin 409 + teste handler |
| I3  | Dashboards dependem de `path`              | Média      | Desconhecida           | manter `resourcePath`; verificar dashboards       | checklist de deploy             |
| I4  | Link sem vínculo de número                 | Alta       | Média                  | validade curta, uso único, admin-only, rate limit | revisão de segurança            |
| I5  | Re-disparo do pairing                      | Média      | Média                  | 10/min + não re-disparar em `PAIRING`             | teste handler                   |
| I6  | Corrida create x pairing                   | Baixa      | Baixa                  | `resolve` tolerante; status efetivo               | teste manual                    |
| I7  | Query hot partition                        | Baixa      | Baixa                  | cap 50; volume baixo                              | observação                      |
| I8  | Falha de escrita no GET                    | Baixa      | Baixa                  | warn + página terminal                            | teste de serviço                |

## 11. Testes de regressão obrigatórios

- `src/shared/connection/connection-service.test.ts` (status, markPairing, clearPairing).
- `src/functions/admin-connection-qr.test.ts`.
- `src/functions/admin-connection.test.ts` (rotas antigas + novas).
- `src/shared/state/memory-state-repository.test.ts` + integração Dynamo.
- `src/functions/messages-create.test.ts` e `webhook-ingest.test.ts` (não devem regredir).
- Smoke manual: QR público antigo continua funcionando.
- Verificação de access log em dev.

## 12. Implantação e rollback

- Ordem: backend (state/handlers/serverless) → admin.
- A mudança de access log é global; implantar junto com o backend e verificar logs imediatamente.
- Rollback: reverter `serverless.yml` e redeploy; remover itens `CONNECT_LINK` se necessário.
- Nenhum dado existente é migrado ou apagado.

## 13. Suposições e lacunas de evidência

- Não há evidência no repositório de dashboards/alerts do CloudWatch que consumam `path`; precisa de verificação operacional.
- Não foi possível confirmar em runtime o formato de `$context.resourcePath` para `/connect/{token}`; validar em dev.
- Não há teste de navegador automatizado para o admin; validação será manual/build.
- A decisão de não vincular número é do produto; o risco residual é aceito explicitamente.

## 14. Gate

**CLEAR WITH CONDITIONS**

Condições antes/durante a implementação:

1. Validar em dev que o access log não contém `cl_` e que `resourcePath` é `/connect/{token}`.
2. Verificar dashboards/alerts que possam depender de `path`.
3. Confirmar `409` com conexão ativa e que `markPairing`/`clearPairing` não são chamados nesse estado.
4. Confirmar CSP e o botão em navegador real.
5. Rodar a suíte de regressão existente antes do deploy.

A clearance de impacto não substitui a aprovação do plano nem a execução dos testes.
