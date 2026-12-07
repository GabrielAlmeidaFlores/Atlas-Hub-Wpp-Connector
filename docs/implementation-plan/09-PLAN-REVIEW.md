# 09 — Revisão do plano

## 1. Escopo da revisão

- Artefato revisado: `docs/implementation-plan/` (documentos 00 a 08).
- Repositório: `Atlas-Hub-Wpp-Connector`.
- Data da revisão: 2026-12-02.
- Método: leitura integral dos documentos, confronto com o código atual e com os padrões do Atlas Hub.
- Limitação: a revisão é documental; nenhuma implementação foi executada.

## 2. Resultado

**REJECTED antes das correções. Reavaliado em [`11-RE-REVIEW.md`](./11-RE-REVIEW.md) como APPROVED WITH CONDITIONS.**

O plano tem boa direção arquitetural, mas havia lacunas que impediam execução sem adivinhação:

- modelo de API key divergente do padrão já existente no Atlas Hub;
- ausência de fluxo claro para o admin obter/renderizar o QR de forma autenticada;
- contratos administrativos incompletos;
- comportamento do worker quando não pareado poderia levar mensagens para DLQ;
- falta de auditoria das ações administrativas;
- backlog sem tarefas por arquivo/símbolo;
- ausência de rollback e de matriz de rastreabilidade.

Após as correções aplicadas neste diretório, o status passa a **APPROVED WITH CONDITIONS**, com as condições listadas na seção 7.

## 3. Achados

| ID    | Severidade | Achado                                                             | Evidência                                                                 | Impacto                                           | Correção aplicada                                                             |
| ----- | ---------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------- | ------------------------------------------------- | ----------------------------------------------------------------------------- |
| R-001 | Critical   | Modelo de API key não seguia o padrão existente do Atlas Hub       | `Atlas-Hub-V2/backend/src/shared/api-token/*` e `api-authorizer.ts`       | Retrabalho e divergência de autenticação          | Plano alinhado a `tokenHash` como PK, `tokenId`, índice de owner e authorizer |
| R-002 | Critical   | Admin não tinha caminho autenticado para obter o QR                | `GET /connection/qr` exigia token externo sem explicar como o admin obtém | Admin não conseguiria parear de forma segura      | Adicionado `GET /admin/connection/qr` autenticado por Cognito                 |
| R-003 | Critical   | Worker não pareado poderia esgotar `maxReceiveCount` e ir para DLQ | Documento 04 dizia “retorna os itens como falha” sem política de retenção | Perda de mensagens ou DLQ indevida                | Adicionada política de hold, `maxReceiveCount` maior e alarme                 |
| R-004 | Critical   | Ações administrativas sem auditoria                                | Documento 05 não previa log de criação/revogação/exclusão                 | Falta de rastreabilidade e resposta a incidentes  | Adicionada tabela de auditoria e logs obrigatórios                            |
| R-005 | High       | Backlog sem arquivos, símbolos e critérios executáveis             | Documento 08 era uma lista macro                                          | Implementação exigiria adivinhação                | Criado `10-DETAILED-TASKS.md` com tarefas por arquivo/símbolo                 |
| R-006 | High       | Contratos admin incompletos                                        | Documento 03 listava rotas, mas não responses, erros e paginação          | Frontend e backend divergiriam                    | Contratos admin detalhados no documento 03                                    |
| R-007 | High       | Falta de GSI/índices para consultas administrativas                | Documento 03 não definia índice de jobs por status nem de API keys        | Consultas caras ou impossíveis                    | Índices definidos no documento 03                                             |
| R-008 | High       | Status `UNKNOWN` não tinha ação de resolução                       | Documento 03 dizia “intervenção manual” sem endpoint                      | Jobs ficariam presos                              | Adicionado `POST /admin/jobs/{id}/resolve`                                    |
| R-009 | High       | Amplify sem regra de SPA/rewrite                                   | Documento 05 só mostrava build                                            | Rotas como `/queue` retornariam 404 em produção   | Adicionada configuração de rewrite SPA                                        |
| R-010 | High       | Sem rollback e ordem de deploy                                     | Documento 07 não detalhava reversão                                       | Incidente em produção sem plano de retorno        | Adicionada seção de rollback e ordem de deploy                                |
| R-011 | High       | Sem matriz de rastreabilidade requisito → tarefa → teste           | Documentos 07 e 08                                                        | Requisitos poderiam ficar sem verificação         | Adicionada matriz no documento 10                                             |
| R-012 | Medium     | Política de conteúdo da fila/DLQ ambígua                           | Documento 03 dizia “não exibir conteúdo sensível”                         | Admin não saberia se pode ver o texto da mensagem | Definido: admin autenticado vê texto; logs nunca veem                         |
| R-013 | Medium     | Faltava matriz de variáveis de ambiente                            | Documentos 02, 04 e 05                                                    | Configuração local/prod divergiria                | Adicionada matriz no documento 10                                             |
| R-014 | Medium     | Faltava limite de taxa e cabeçalhos de segurança                   | Documento 06 citava throttling sem valores                                | Risco de abuso e clickjacking                     | Adicionados limites e headers                                                 |
| R-015 | Medium     | Faltava bootstrap de Cognito e API key inicial                     | Documento 07                                                              | Primeiro deploy ficaria inutilizável              | Adicionados passos de bootstrap                                               |
| R-016 | Low        | Nomes de grupos Cognito inconsistentes (`admin` vs padrão Atlas)   | Documento 05                                                              | Confusão de autorização                           | Padronizado `ADMIN_MASTER`                                                    |
| R-017 | Low        | Dependências e versões não estavam centralizadas                   | Documento 04                                                              | Risco de versões divergentes                      | Adicionada tabela de dependências no documento 10                             |

## 4. Cobertura de requisitos

| Requisito                           | Documento | Tarefa principal | Teste                          |
| ----------------------------------- | --------- | ---------------- | ------------------------------ |
| Enfileirar mensagem de texto        | 03        | 10/Fase 2 e 4    | Unitário + contrato            |
| Worker único com SQS FIFO           | 03, 04    | 10/Fase 6        | Integração + E2E local         |
| Cooldown aleatório 90–110s          | 04        | 10/Fase 6        | Fake timers                    |
| Comportamento humano                | 04        | 10/Fase 5 e 6    | Socket fake                    |
| QR e pareamento                     | 04, 05    | 10/Fase 5        | E2E local + manual             |
| Auth state no DynamoDB              | 04        | 10/Fase 5        | Unitário + integração          |
| Admin: apagar/gerar conexão         | 03, 05    | 10/Fase 4 e 5    | Contrato + componente          |
| Admin: ver fila e DLQ               | 03, 05    | 10/Fase 4 e 7    | Integração + componente        |
| Admin: API keys                     | 03, 05    | 10/Fase 3        | Unitário + contrato            |
| Cognito para admin                  | 05        | 10/Fase 3 e 8    | Contrato + manual              |
| Amplify                             | 05        | 10/Fase 8        | Build + manual                 |
| Ambiente 100% local                 | 02        | 10/Fase 1        | Integração + E2E               |
| Observabilidade e alarmes           | 06, 07    | 10/Fase 8        | Inspeção + teste de caos local |
| Segurança e ausência de PII em logs | 06        | 10/Fase 3, 5, 8  | Revisão + testes negativos     |
| Documentação e changelog            | 00, 08    | 10/Fase 0        | Inspeção                       |

## 5. Verificação de repositório

| Claim do plano                    | Status     | Evidência                                                       |
| --------------------------------- | ---------- | --------------------------------------------------------------- |
| Projeto tem apenas health         | Verificado | `src/functions/health.ts`                                       |
| ESLint customizado existe         | Verificado | `eslint-rules/index.mjs`, `eslint.config.mjs`                   |
| Alias `@/` existe                 | Verificado | `tsconfig.json`, `vitest.config.ts`, `esbuild-plugins/`         |
| Scripts locais implementados      | Verificado | `package.json`, `local/*.ts`                                    |
| Baileys 7.0.0 é a versão atual    | Verificado | `npm view @whiskeysockets/baileys version`                      |
| Atlas usa Cognito + API tokens    | Verificado | `backend/src/functions/api-authorizer.ts`, `shared/api-token/*` |
| Atlas usa ID token do Cognito     | Verificado | `frontend/src/services/api.ts`                                  |
| `docs/implementation-plan` existe | Verificado | Documentos 00 a 10 + README                                     |
| Runtime AWS `nodejs20.x`          | Alinhado   | Serverless 3 suporta Node 20; Node 22+ no ambiente local        |
| ESLint raiz ignora admin          | Verificado | `eslint.config.mjs` já ignora `admin/**`                        |
| Runbooks referenciados existem    | Verificado | `docs/runbooks/*.md`                                            |

## 6. Correções aplicadas

1. API keys alinhadas ao padrão do Atlas Hub (`tokenHash` PK, `tokenId`, owner index, permission).
2. `GET /admin/connection/qr` autenticado por Cognito definido.
3. Política de hold do worker quando não pareado definida com `maxReceiveCount: 20`.
4. Auditoria de ações administrativas adicionada.
5. Tarefas por arquivo/símbolo detalhadas no documento 10.
6. Contratos admin, índices DynamoDB e resolução de `UNKNOWN` completados.
7. Rewrite SPA do Amplify adicionado.
8. Rollback e bootstrap de Cognito/API key adicionados.
9. Matriz de rastreabilidade e variáveis de ambiente adicionadas.

As confirmações de produto restantes estão na seção 7 e não bloqueiam a revisão técnica.

## 7. Condições para aprovação final

- ~~Revisar o documento 10 e confirmar que cada tarefa tem arquivo, símbolo, teste e critério de aceite.~~ Feito em `10-DETAILED-TASKS.md`.
- Confirmar o grupo Cognito `ADMIN_MASTER` e o User Pool próprio do conector.
- Confirmar que o admin pode ver o texto das mensagens da fila/DLQ.
- Confirmar que DLQ replay continua fora do escopo da primeira fase.
- Confirmar que o número de teste está disponível.

## 8. Recomendações não bloqueantes

- Adicionar provisioned concurrency ao worker apenas se a latência inicial for problema.
- Avaliar migração futura para ECS/Lightsail se presença contínua for necessária.
- Adicionar WAF ao API Gateway em produção.
- Adicionar testes de contrato com consumidores reais do Atlas Hub.
- Adicionar suporte a múltiplos números apenas depois de estabilizar o primeiro.
