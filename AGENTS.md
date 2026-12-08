# AGENTS.md — Atlas Hub WPP Connector

## Produto

API independente para conectar os webhooks de integração do Atlas Hub ao fluxo de WhatsApp.

## Stack

- Serverless Framework 3
- AWS Lambda Node.js 20 (`nodejs20.x`); Node.js 22+ no ambiente local
- API Gateway
- TypeScript 5 estrito
- esbuild
- Zod
- Vitest
- ESLint 9
- Prettier
- Região AWS `sa-east-1`
- Stages `dev` e `prod`

## Regras obrigatórias

1. Sem comentários no código, salvo quando solicitado explicitamente.
2. Sem mocks, dados fake ou integrações simuladas em caminhos de produção.
3. TypeScript estrito. Não usar `any` sem justificativa técnica.
4. Validar toda entrada externa com Zod.
5. O repositório é dividido em `backend/` e `frontend/`; comandos npm rodam no diretório correspondente.
6. Handlers ficam em `backend/src/functions/`; código compartilhado em `backend/src/shared/`.
7. Respostas HTTP devem usar os helpers de `backend/src/shared/http/response.ts`.
8. Logs devem usar `createLogger`; não usar `console` diretamente fora do logger.
9. Não logar tokens, segredos, corpos completos de webhook, URLs assinadas ou PII.
10. Segredos vêm de variáveis de ambiente ou Secrets Manager; nunca do repositório.
11. IAM por função e com menor privilégio.
12. Recursos AWS devem ter tags padronizadas via `plugins/tag-resources.cjs`.
13. Toda mudança deve passar em `npm run lint`, `npm run build` e `npm test` no diretório alterado (`backend/` ou `frontend/`).
14. Não commitar `.env`, `.env.local`, chaves ou credenciais.
15. Não fazer commit, push ou deploy sem autorização explícita.
16. Diff mínimo e focado na tarefa.
17. Números e strings literais devem virar constantes nomeadas em `backend/src/shared/core/constants.ts` ou em constantes locais `const`.
18. Comparações, negações e validações devem ser atribuídas a variáveis booleanas nomeadas antes de serem usadas em `if`, `while`, ternários ou expressões lógicas.
19. Funções passadas como argumento devem ser atribuídas a variáveis nomeadas antes da chamada.
20. As cinco regras customizadas (`atlas/no-magic-numbers`, `atlas/no-magic-strings`, `atlas/require-named-conditions`, `atlas/no-inline-function-arguments`, `atlas/no-relative-imports`) são erros e não podem ser desabilitadas no código de produção.
21. Testes (`**/*.test.ts`) e arquivos de configuração são as únicas exceções às regras de magic numbers, magic strings, condições nomeadas e funções inline.
22. Handlers devem retornar `Promise` para funcionarem no `serverless-offline`; handlers síncronos causam timeout local.
23. Imports dentro de `backend/src/` e `frontend/src/` devem usar o alias `@/`; imports relativos são proibidos em qualquer arquivo, inclusive testes.
24. O alias `@/` deve ser mantido em `backend/tsconfig.json`, `backend/vitest.config.ts`, `frontend/tsconfig.json`, `frontend/vitest.config.ts` e `backend/esbuild-plugins/source-alias.cjs`.
25. Toda mudança deve atualizar `CHANGELOG.md` e adicionar ou atualizar um documento em `docs/implementation-plan/` descrevendo motivo, decisão, o que mudou, validação, riscos e arquivos afetados. Mudanças sem essa documentação não podem ser commitadas.

## Webhook do Atlas

- Preservar o corpo bruto antes de qualquer parse.
- Validar `X-Atlas-Signature` com HMAC SHA-256 e comparação em tempo constante.
- Usar `X-Atlas-Delivery` para idempotência.
- Rejeitar payloads sem assinatura válida.
- Não confiar em headers para decidir o tipo do evento sem validar o corpo.

## Estrutura

| Pasta                       | Responsabilidade                       |
| --------------------------- | -------------------------------------- |
| `backend/src/functions/`     | Handlers Lambda                        |
| `backend/src/shared/api-keys/` | API keys e autorização               |
| `backend/src/shared/audit/`  | Auditoria de ações admin               |
| `backend/src/shared/auth/`   | Autenticação local                     |
| `backend/src/shared/connection/` | Estado da conexão e pareamento     |
| `backend/src/shared/qr/`     | Token, SVG e HTML do QR                |
| `backend/src/shared/core/`   | Constantes, env, tipos e logger        |
| `backend/src/shared/db/`     | Cliente DynamoDB                       |
| `backend/src/shared/http/`   | Respostas e validadores                |
| `backend/src/shared/messages/` | Tipos, schemas e repositórios de jobs |
| `backend/src/shared/queue/`  | Cliente SQS e fila de saída            |
| `backend/src/shared/state/`  | Repositórios de state e locks          |
| `backend/src/worker/`        | Auth state, conexão, pareamento e fila |
| `frontend/`                  | Painel Amplify                         |
| `local/`                    | Infra local Docker                     |
| `eslint-rules/`             | Regras ESLint customizadas             |
| `esbuild-plugins/`          | Resolução do alias `@/`                |
| `plugins/`                  | Plugins do Serverless                  |
| `docs/`                     | Documentação operacional               |
| `docs/implementation-plan/` | Plano completo do produto              |
| `.github/workflows/`        | Pipeline de qualidade                  |

## Planejamento

- O plano completo está em `docs/implementation-plan/README.md`.
- O histórico de mudanças está em `CHANGELOG.md`.
- A Fase 1 (fundação local) está implementada com DynamoDB Local, ElasticMQ, clientes AWS e seed de API key.
- A Fase 8 (infraestrutura AWS) está implementada, com stack `dev` e admin no Amplify ativos; validação de login e homologação pendentes.
- O plugin `backend/plugins/local-env.cjs` resolve referências CloudFormation apenas no `serverless-offline`.
- O token público de QR usa `QR_ACCESS_TOKEN` no local e SSM `SecureString` em AWS, com cache por cold start.
- O `frontend/` usa a identidade visual e os componentes do frontend Atlas (`PageHeader`, `StatCard`, `DataTable`, `Modal`, `Select`, `EmptyState`, `ConfirmDialog`, toasts).
- Toda funcionalidade deve rodar localmente antes de qualquer deploy.
- Comandos locais (em `backend/`): `local:infra`, `local:tables`, `local:seed`, `local:reset`, `local:down`.
- Admin usa Cognito em produção e `AUTH_MODE=local` no ambiente local.
- API keys são gerenciadas pelo painel admin e armazenadas com hash no DynamoDB.
- QR Code deve usar token próprio, TTL curto e nunca ser logado.
- Não implementar deploy, commit ou push sem autorização explícita.

## Definition of done

- `cd backend && npm run lint` sem warnings.
- `cd backend && npm run build` sem erros.
- `cd backend && npm test` passando.
- `cd backend && npm run format:check` passando.
- `cd backend && npm run package:dev` funcionando.
- `cd frontend && npm run lint`, `npm run build` e `npm test` passando.
- Sem secrets no diff.
- Documentação atualizada quando o contrato ou a infraestrutura mudarem.
