# 11 — Segunda revisão (doublecheck)

## 1. Escopo

- Revisão independente dos documentos 00 a 10 e dos 4 runbooks.
- Data: 2026-12-02.
- Método: leitura integral, busca por contradições, checagem de links, confronto com o repositório e validação de comandos existentes.
- Nenhuma implementação foi executada.

## 2. Resultado

**APPROVED WITH CONDITIONS.**

Não restam achados críticos ou altos em aberto. As condições restantes são confirmações de produto e de ambiente.

## 3. Achados da segunda revisão

| ID    | Severidade | Achado                                                                                                                                     | Correção aplicada                                                            |
| ----- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------- |
| D-001 | High       | `GET /admin/queue` dizia “peek da fila”, mas `ReceiveMessage` na fila principal incrementa `ApproximateReceiveCount` e pode acelerar a DLQ | Fila principal passou a usar jobs do DynamoDB; somente a DLQ usa peek        |
| D-002 | High       | Runbook de DLQ mandava reprocessar via API, mas não existia endpoint de requeue                                                            | Adicionado `POST /admin/jobs/{id}/requeue` nos contratos, tarefas e runbook  |
| D-003 | High       | Fluxo local iniciava o worker antes do pareamento, podendo segurar mensagens e confundir o teste                                           | Ordem local corrigida: pairing antes do worker                               |
| D-004 | Medium     | Em modo local, `GET /admin/connection/qr` não deixava claro que não invoca Lambda                                                          | Documentado que o modo local usa `pairing:dev`                               |
| D-005 | Medium     | Resposta de fila misturava `approximateReceiveCount` com jobs do DynamoDB                                                                  | Contrato separado: `attempts` para jobs; `approximateReceiveCount` só na DLQ |
| D-006 | Medium     | `OutboundQueue.peek` conflitava com a regra de não fazer peek na fila principal                                                            | Renomeado para `peekDlq`                                                     |
| D-007 | Medium     | Memória do worker estava como “512 MB (avaliar 1024 MB)”                                                                                   | Definido 1024 MB                                                             |
| D-008 | Medium     | `AUTH_MODE=local` não tinha guarda explícita contra uso em AWS                                                                             | Adicionado critério de falha em AWS                                          |
| D-009 | Medium     | MFA/KMS/WAF estavam vagos (“opcional”, “se possível”)                                                                                      | Escopo definido: MFA/WAF fora da fase 1; KMS CMK em prod                     |
| D-010 | Low        | `admin` poderia ser lintado pelas regras do backend                                                                                        | Tarefa 7.1 adiciona `admin/**` aos ignores e lint próprio                    |
| D-011 | Low        | Lockfile e `.prettierignore` do admin não estavam explícitos                                                                               | Incluídos na tarefa 7.1                                                      |
| D-012 | Low        | Limite de 20 API keys não tinha teste                                                                                                      | Adicionado aos testes obrigatórios                                           |
| D-013 | Low        | Runbook de DLQ não deixava claro o que não pode ser reenfileirado                                                                          | Regras de requeue adicionadas                                                |
| D-014 | High       | Requeue reutilizava o mesmo `MessageDeduplicationId` e podia ser descartado pela janela de dedupe FIFO                                     | Dedupe alterado para `messageId#attempts`                                    |
| D-015 | Medium     | Falha de publish deixava o item de idempotência preso, impedindo retry com a mesma chave                                                   | Item de idempotência é removido em falha de publish                          |

## 4. Verificação de consistência

| Item                                                          | Resultado                                       |
| ------------------------------------------------------------- | ----------------------------------------------- |
| API keys com `tokenHash`/`tokenId`/owner index                | Consistente                                     |
| Grupo Cognito `ADMIN_MASTER`                                  | Consistente                                     |
| QR autenticado por Cognito                                    | Consistente                                     |
| `maxReceiveCount: 20`                                         | Consistente                                     |
| Idempotência com `TransactWriteItems`                         | Consistente                                     |
| `UNKNOWN` com resolução manual                                | Consistente                                     |
| Requeue manual                                                | Consistente após correção                       |
| Fila principal sem peek                                       | Consistente após correção                       |
| Retenção: jobs 30 dias, unread 7 dias, QR 60s, audit 180 dias | Consistente                                     |
| Runtime `nodejs20.x` (Serverless 3)                           | Consistente                                     |
| ESLint raiz x admin                                           | Consistente no plano; ajuste real na tarefa 7.1 |
| Links locais da documentação                                  | Todos resolvem                                  |
| Runbooks referenciados                                        | Todos existem                                   |

## 5. Cobertura de requisitos

| Requisito                    | Documento  | Tarefas             | Teste                   |
| ---------------------------- | ---------- | ------------------- | ----------------------- |
| API de envio de texto        | 03         | 2.x, 4.1            | contrato + unitário     |
| Fila SQS FIFO e worker único | 03, 04     | 2.9, 6.2, 6.6       | integração + E2E        |
| Cooldown aleatório           | 04         | 6.3, 6.5            | fake timers             |
| Comportamento humano         | 04         | 5.5, 6.5            | socket fake             |
| QR e pareamento              | 03, 04, 05 | 4.4, 5.7, 5.8       | E2E local + manual      |
| Auth state no DynamoDB       | 04         | 5.2                 | unitário + integração   |
| Admin: conexão               | 03, 05     | 4.3, 4.4, 7.5       | contrato + componente   |
| Admin: fila/DLQ              | 03, 05     | 4.5, 4.9, 7.6       | integração + componente |
| Admin: jobs e requeue        | 03, 05     | 4.6, 7.8            | contrato + componente   |
| Admin: API keys              | 03, 05     | 3.x, 7.7            | unitário + contrato     |
| Cognito                      | 03, 05     | 3.7, 3.8, 8.4       | contrato + manual       |
| Amplify                      | 05, 07     | 7.11, 8.10          | build + manual          |
| Ambiente local               | 02         | 1.x, 2.10           | integração + E2E        |
| Observabilidade              | 06, 07     | 6.4, 8.7            | inspeção + caos         |
| Segurança e auditoria        | 06         | 3.7, 4.13, 5.2, 8.5 | testes negativos        |
| Documentação                 | 00, 08     | Fase 0              | inspeção                |

## 6. Repositório

| Claim                        | Status     | Evidência                                     |
| ---------------------------- | ---------- | --------------------------------------------- |
| Só existe health             | Verificado | `src/functions/health.ts`                     |
| ESLint customizado           | Verificado | `eslint-rules/index.mjs`                      |
| Alias `@/`                   | Verificado | `tsconfig.json`, `vitest.config.ts`           |
| Scripts locais implementados | Verificado | `package.json`, `local/*.ts`                  |
| Runtime AWS `nodejs20.x`     | Alinhado   | Serverless 3 + Baileys 7 suportam Node 20     |
| Admin ainda não existe       | Planejado  | tarefa 7.x                                    |
| Local implementado           | Verificado | `local/`, `npm run local:*`                   |
| Baileys 7.0.0                | Verificado | `npm view`                                    |
| Padrão de API token do Atlas | Verificado | `Atlas-Hub-V2/backend/src/shared/api-token/*` |

## 7. Correções aplicadas nesta revisão

1. `GET /admin/queue` sem peek na fila principal.
2. `POST /admin/jobs/{id}/requeue`.
3. Ordem do fluxo local corrigida.
4. Modo local do QR documentado.
5. Contrato de fila corrigido (`attempts` x `approximateReceiveCount`).
6. `peekDlq` no lugar de `peek`.
7. Memória do worker definida em 1024 MB.
8. Guarda de `AUTH_MODE=local`.
9. Escopo de MFA/KMS/WAF definido.
10. `admin/**` no lint raiz e lint próprio.
11. Lockfile e `.prettierignore` do admin.
12. Teste de limite de API keys.
13. Regras de requeue no runbook de DLQ.
14. Dedupe FIFO por `messageId#attempts`.
15. Remoção da idempotência em falha de publish.

## 8. Condições restantes

Detalhamento completo em [`12-approval-conditions.md`](./12-approval-conditions.md).

As recomendações foram aceitas em 2026-12-02. Permanecem apenas pendências operacionais:

1. Criar o User Pool próprio e o grupo `ADMIN_MASTER` na Fase 8.
2. Implementar a revelação auditada de texto na Fase 7.
3. Alocar o número/device de teste antes da Fase 5.
4. Criar o repositório remoto e o app Amplify na Fase 8.
5. Aprovar o piloto de 30 dias antes do rollout de produção.

## 9. Conclusão

O plano está internamente consistente, rastreável e executável. As lacunas técnicas identificadas na primeira e na segunda revisão foram fechadas. A implementação pode começar pela Fase 1 após as confirmações da seção 8.
