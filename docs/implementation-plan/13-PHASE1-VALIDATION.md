# 13 — Validação da Fase 1

## 1. Escopo

Validação da fundação local implementada:

- dependências e lockfile;
- scripts locais;
- Docker Compose, DynamoDB Local e ElasticMQ;
- criação de tabelas, GSIs, TTL e redrive;
- seed de API key;
- clientes DynamoDB/SQS;
- helper de API key;
- runtime e build;
- documentação e estado do repositório.

Data: 2026-12-02.

## 2. Resultado

**APROVADO para seguir para a Fase 2.**

Nenhum bloqueador funcional. Há apenas uma dívida não bloqueante de CVEs em dependências de desenvolvimento.

## 3. Comandos executados

```text
npm ci
npm run format:check
npm run lint
npm run build
npm test
npm run package:dev
npm audit --omit=dev
npm run local:infra
npm run local:tables
npm run local:seed
npm run local:reset
npm run dev
GET /dev/health
```

## 4. Evidências

| Item              | Resultado                                                                      |
| ----------------- | ------------------------------------------------------------------------------ |
| `npm ci`          | Passou após sincronizar o lockfile                                             |
| Formatação        | Passou                                                                         |
| Lint              | 0 erros                                                                        |
| TypeScript        | Passou                                                                         |
| Testes            | 3 testes passando                                                              |
| Package dev       | Passou                                                                         |
| Audit produção    | 0 vulnerabilidades                                                             |
| Containers locais | DynamoDB Local e ElasticMQ ativos                                              |
| Tabelas           | `jobs`, `state`, `api_keys`, `audit`                                           |
| GSIs              | `status-createdAt-index`, `ownerId-createdAt-index`, `actorId-createdAt-index` |
| TTL               | Ativo em `jobs`, `state` e `audit`                                             |
| Fila principal    | FIFO ativa                                                                     |
| DLQ               | FIFO ativa                                                                     |
| Redrive           | `maxReceiveCount: 20`                                                          |
| API key local     | Persistida com hash                                                            |
| Health local      | HTTP 200                                                                       |

## 5. Achados e correções

| ID    | Severidade | Achado                                                    | Correção                                                         |
| ----- | ---------- | --------------------------------------------------------- | ---------------------------------------------------------------- |
| V-001 | Crítico    | `npm ci` falhava: lockfile fora de sincronia              | `npm install` regenerou o lockfile; `npm ci` passou              |
| V-002 | Alto       | DynamoDB Local não conseguia escrever no volume           | `user: root` no container local                                  |
| V-003 | Alto       | `UpdateTimeToLive` falhava na segunda execução            | Verificação com `DescribeTimeToLive` antes de atualizar          |
| V-004 | Alto       | Redrive sumia ao recriar o ElasticMQ                      | `create-infra` reaplica o redrive; documentação corrigida        |
| V-005 | Médio      | `local:seed` aceitava API key local vazia                 | Guarda explícita para `LOCAL_API_KEY`                            |
| V-006 | Médio      | Credenciais locais podiam ter default fora do modo local  | Defaults locais condicionados a `IS_LOCAL`                       |
| V-007 | Médio      | `nodejs22.x` não é aceito pelo Serverless Framework 3     | Runtime alinhado para `nodejs20.x`; Node 22+ local               |
| V-008 | Médio      | `dotenv-cli` v11 usa `dotenv run -f`                      | Scripts corrigidos                                               |
| V-009 | Baixo      | `local:reset` não recriava tabelas/seed                   | Script encadeia reset, tables e seed                             |
| V-010 | Baixo      | `local/elasticmq.conf` era descrito como fonte do redrive | Documentação corrigida: redrive é aplicado por `create-infra.ts` |

## 6. Dívida não bloqueante

`npm audit` completo reporta CVEs em dependências de desenvolvimento:

- `serverless@3.40.0`;
- `vitest@3.2.7` e `tinypool`;
- dependências transitivas de `simple-git`, `tar`, `decompress` e `uuid`.

`npm audit --omit=dev` retorna **0 vulnerabilidades**. A correção exige upgrades potencialmente breaking (Serverless 4 / Vitest 4) e está registrada no backlog.

## 7. Riscos residuais

- Baileys em Lambda ainda não foi exercitado; será validado nas Fases 5–6.
- O modo `AUTH_MODE=local` ainda não tem implementação de authorizer; pertence à Fase 3.
- O worker e o admin ainda não existem.
- O volume local do DynamoDB usa `user: root`; aceitável apenas no ambiente local.

## 8. Conclusão

A Fase 1 está funcional, testada e documentada. A Fase 2 pode começar com schemas, tipos, repositórios DynamoDB e producer/consumer SQS.
