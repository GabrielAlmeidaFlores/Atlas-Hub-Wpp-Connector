# 36 — Contrato de padrões: links de conexão

## 1. Escopo

- Plano aprovado: `docs/implementation-plan/32-CONNECTION-LINKS-PLAN.md` (Revisão 2).
- Revisão: `docs/implementation-plan/34-CONNECTION-LINKS-REREVIEW.md` (APPROVED WITH CONDITIONS).
- Impacto: `docs/implementation-plan/35-CONNECTION-LINKS-IMPACT-ANALYSIS.md` (CLEAR WITH CONDITIONS).
- Repositório: `project/Atlas-Hub-Wpp-Connector`, branch `master`.
- Instruções obrigatórias: `AGENTS.md` da raiz do conector.
- Este contrato não implementa código; define como implementar.

Status: **READY WITH CONDITIONS** (condições de runtime já registradas no impacto).

## 2. Regras mandatórias (com evidência)

### 2.1 Linguagem e formatação

| Regra                                                                                                                                | Evidência                                       | Verificação            |
| ------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------- | ---------------------- |
| TypeScript estrito, `exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`, `noPropertyAccessFromIndexSignature`, `noUnusedLocals` | `tsconfig.json`                                 | `npm run build`        |
| Prettier: aspas simples, semi, 100 colunas, trailing comma                                                                           | `.prettierrc`                                   | `npm run format:check` |
| Proibido comentários no código                                                                                                       | `AGENTS.md`                                     | revisão                |
| Proibido `any` sem justificativa                                                                                                     | `AGENTS.md` + `strictTypeChecked`               | `npm run lint`         |
| Imports absolutos com `@/`                                                                                                           | `AGENTS.md` + regra `atlas/no-relative-imports` | `npm run lint`         |
| Sem `console` fora do logger/local                                                                                                   | ESLint `no-console`                             | `npm run lint`         |

### 2.2 Regras customizadas de ESLint

| Regra                                | O que exige                                                                                                 |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| `atlas/no-magic-numbers`             | números fora de `const`/assignment precisam ser constantes nomeadas; `0` e `1` são permitidos               |
| `atlas/no-magic-strings`             | strings fora de `const`/assignment, chaves de objeto, imports e tipos precisam ser constantes               |
| `atlas/require-named-conditions`     | comparações, negações, `&&`/`                                                                               |     | `e testes de`if/while/for/ternário` devem estar em variáveis booleanas nomeadas |
| `atlas/no-inline-function-arguments` | callbacks passados como argumento precisam ser variáveis nomeadas (ex.: `.map(fn)`, não `.map((x) => ...)`) |
| `atlas/no-relative-imports`          | imports relativos proibidos                                                                                 |

Consequências práticas:

- `if (status === 'PAIRED')` é inválido; usar `const isPaired = status === CONNECTION_STATUS_PAIRED; if (isPaired)`.
- `.map((item) => item.linkId)` é inválido; criar `const toLinkId = (item: ConnectLinkRecord): string => item.linkId;` e usar `.map(toLinkId)`.
- Mensagens, rotas, códigos e chaves precisam de constantes locais ou em `src/shared/core/constants.ts`.
- `??` em `if`/ternário também precisa de variável nomeada; em assignment é permitido.

### 2.3 Arquitetura

| Regra                                             | Evidência              |
| ------------------------------------------------- | ---------------------- |
| Handlers em `src/functions/`                      | `AGENTS.md`            |
| Regras/serviços em `src/shared/`                  | `AGENTS.md`            |
| Persistência em `src/shared/state/`               | estrutura atual        |
| HTTP via helpers de `src/shared/http/response.ts` | `AGENTS.md`            |
| Validação de entrada com Zod                      | `AGENTS.md`            |
| Logger via `createLogger`                         | `AGENTS.md`            |
| Handlers retornam `Promise`                       | `AGENTS.md`            |
| Sem dependência nova                              | plano e `package.json` |
| Sem mock em caminho de produção                   | `AGENTS.md`            |

### 2.4 Erros e observabilidade

- Erros de domínio tipados em `src/shared/connection/link-errors.ts`.
- Mapeamento HTTP no handler; não vazar stack/detalhes.
- Nunca logar token, URL completa, telefone ou conteúdo de mensagem.
- Auditoria via `AuditService`, sem token.
- Access log sem `$context.path`; manter `$context.resourcePath`.

### 2.5 Persistência

- Reutilizar `StateRepository`; adicionar `listByPk` em `DynamoStateRepository` e `MemoryStateRepository`.
- Dynamo: `QueryCommand` por `pk = CONNECT_LINK`, sem `Scan`.
- Itens com `ttl`; `expiresAt` é a fonte de verdade.
- Sem migração.
- Testes com `MemoryStateRepository` e integração com Dynamo local.

### 2.6 Segurança

- Token de 32 bytes, prefixo `cl_`, hash SHA-256.
- CSP com `connect-src 'self'`, `form-action 'self'`, `frame-ancestors 'none'`, `base-uri 'none'`.
- Headers `no-store`, `no-referrer`, `nosniff`, `X-Frame-Options: DENY`.
- Rate limit: 60/min GET, 10/min POST start.
- `create` retorna `409` com conexão `PAIRED`/`CONNECTED`.
- `POST /start` não re-dispara em `PAIRING`.
- Falha do trigger: `clearPairing()` + `503`.

### 2.7 Testes

| Regra                                        | Evidência                                        |
| -------------------------------------------- | ------------------------------------------------ |
| Vitest; testes em `src/**/*.test.ts`         | `vitest.config.ts` e arquivos existentes         |
| Integração em `vitest.integration.config.ts` | `package.json`                                   |
| Repositórios em memória para unitários       | `MemoryStateRepository`, `MemoryAuditRepository` |
| Sem mocks de redes externas em produção      | `AGENTS.md`                                      |
| Nomes descritivos em `describe/it`           | arquivos existentes                              |

Comandos obrigatórios:

```bash
npm run format
npm run lint
npm run build
npm test
npm run test:integration
npm run package:dev
npm run package:prod
```

Admin:

```bash
cd admin
npm run format
npm run lint
npm run build
npm test
```

### 2.8 Admin

- React + Vite + Tailwind, componentes existentes (`PageHeader`, `StatCard`, `EmptyState`, `Modal`, `useConfirm`, `useToastStore`).
- API via `apiRequest` e `API_BASE_URL`.
- Sem novas dependências.
- Tipos em `admin/src/lib/api/types.ts`.
- Seguir o padrão de `ConnectionPage.tsx`.
- Sem `any`.

### 2.9 Documentação

- Atualizar `docs/implementation-plan/README.md`, `03-API-AND-DATA.md`, `06-SECURITY-AND-RISKS.md`.
- Criar `docs/runbooks/CONNECTION-LINKS.md`.
- Atualizar `CHANGELOG.md`.
- Sem duplicar fontes de verdade.

## 3. Padrões proibidos

- `if (a === b)`, `if (!flag)`, `while (x > 0)` inline.
- Callbacks inline em `.map`, `.filter`, `.forEach`, `Promise.all`, etc.
- Strings/números mágicos fora de constantes.
- Imports relativos.
- `any` gratuito.
- `console.*`.
- Comentários.
- Desabilitar regras de lint ou testes.
- Logar token/PII.
- `Scan` na tabela `state` para listar links.
- CSP sem `connect-src`.
- Alterar o `GET /connection/qr` existente.
- Alterar arquivos fora do escopo (ex.: modal de Endpoints já modificado).

## 4. Matriz de conformidade

| Área             | Tarefa | Verificação                |
| ---------------- | ------ | -------------------------- |
| Constantes       | T1     | lint/build                 |
| State `listByPk` | T2     | unit/integration           |
| Serviço de links | T3     | `link-service.test.ts`     |
| Páginas HTML/CSP | T4     | headers nos testes         |
| Handler público  | T5     | `connect-link.test.ts`     |
| Admin rotas      | T6     | `admin-connection.test.ts` |
| Infra/access log | T7     | package + grep             |
| Admin UI         | T8     | lint/build/test            |
| Docs             | T9     | revisão                    |
| Validação final  | T10    | comandos                   |

## 5. Escopo exato de implementação

- Criar: `src/shared/connection/link-*.ts`, `src/functions/connect-link.ts` e testes.
- Alterar: `src/shared/core/constants.ts`, `src/shared/state/*`, `src/shared/audit/types.ts`, `src/functions/admin-connection.ts` e teste, `serverless.yml`, `admin/src/lib/api/types.ts`, `admin/src/pages/ConnectionPage.tsx`.
- Documentação: planos 32–36, `03`, `06`, `README`, runbook, `CHANGELOG`.

## 6. Prontidão

**READY WITH CONDITIONS** — condicionado às verificações de runtime do relatório 35.
