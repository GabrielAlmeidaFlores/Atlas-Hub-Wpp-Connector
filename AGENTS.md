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
5. Handlers ficam em `src/functions/`; código compartilhado em `src/shared/`.
6. Respostas HTTP devem usar os helpers de `src/shared/http/response.ts`.
7. Logs devem usar `createLogger`; não usar `console` diretamente fora do logger.
8. Não logar tokens, segredos, corpos completos de webhook, URLs assinadas ou PII.
9. Segredos vêm de variáveis de ambiente ou Secrets Manager; nunca do repositório.
10. IAM por função e com menor privilégio.
11. Recursos AWS devem ter tags padronizadas via `plugins/tag-resources.cjs`.
12. Toda mudança deve passar em `npm run lint`, `npm run build` e `npm test`.
13. Não commitar `.env`, `.env.local`, chaves ou credenciais.
14. Não fazer commit, push ou deploy sem autorização explícita.
15. Diff mínimo e focado na tarefa.
16. Números e strings literais devem virar constantes nomeadas em `src/shared/core/constants.ts` ou em constantes locais `const`.
17. Comparações, negações e validações devem ser atribuídas a variáveis booleanas nomeadas antes de serem usadas em `if`, `while`, ternários ou expressões lógicas.
18. Funções passadas como argumento devem ser atribuídas a variáveis nomeadas antes da chamada.
19. As cinco regras customizadas (`atlas/no-magic-numbers`, `atlas/no-magic-strings`, `atlas/require-named-conditions`, `atlas/no-inline-function-arguments`, `atlas/no-relative-imports`) são erros e não podem ser desabilitadas no código de produção.
20. Testes (`**/*.test.ts`) e arquivos de configuração são as únicas exceções às regras de magic numbers, magic strings, condições nomeadas e funções inline.
21. Handlers devem retornar `Promise` para funcionarem no `serverless-offline`; handlers síncronos causam timeout local.
22. Imports dentro de `src/` devem ser absolutos com o alias `@/`; imports relativos são proibidos em qualquer arquivo, inclusive testes.
23. O alias `@/` deve ser mantido em `tsconfig.json`, `vitest.config.ts` e `esbuild-plugins/source-alias.cjs`.

## Webhook do Atlas

- Preservar o corpo bruto antes de qualquer parse.
- Validar `X-Atlas-Signature` com HMAC SHA-256 e comparação em tempo constante.
- Usar `X-Atlas-Delivery` para idempotência.
- Rejeitar payloads sem assinatura válida.
- Não confiar em headers para decidir o tipo do evento sem validar o corpo.

## Estrutura

| Pasta                       | Responsabilidade                       |
| --------------------------- | -------------------------------------- |
| `src/functions/`            | Handlers Lambda                        |
| `src/shared/api-keys/`      | API keys e autorização                 |
| `src/shared/audit/`         | Auditoria de ações admin               |
| `src/shared/auth/`          | Autenticação local                     |
| `src/shared/connection/`    | Estado da conexão e pareamento         |
| `src/shared/qr/`            | Token, SVG e HTML do QR                |
| `src/shared/core/`          | Constantes, env, tipos e logger        |
| `src/shared/db/`            | Cliente DynamoDB                       |
| `src/shared/http/`          | Respostas e validadores                |
| `src/shared/messages/`      | Tipos, schemas e repositórios de jobs  |
| `src/shared/queue/`         | Cliente SQS e fila de saída            |
| `src/shared/state/`         | Repositórios de state e locks          |
| `src/worker/`               | Auth state, conexão, pareamento e fila |
| `admin/`                    | Painel Amplify                         |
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
- O plugin `plugins/local-env.cjs` resolve referências CloudFormation apenas no `serverless-offline`.
- O token público de QR usa `QR_ACCESS_TOKEN` no local e SSM `SecureString` em AWS, com cache por cold start.
- O admin usa a identidade visual e os componentes do frontend Atlas (`PageHeader`, `StatCard`, `DataTable`, `Modal`, `Select`, `EmptyState`, `ConfirmDialog`, toasts).
- Toda funcionalidade deve rodar localmente antes de qualquer deploy.
- Comandos locais: `local:infra`, `local:tables`, `local:seed`, `local:reset`, `local:down`.
- Admin usa Cognito em produção e `AUTH_MODE=local` no ambiente local.
- API keys são gerenciadas pelo painel admin e armazenadas com hash no DynamoDB.
- QR Code deve usar token próprio, TTL curto e nunca ser logado.
- Não implementar deploy, commit ou push sem autorização explícita.

## Definition of done

- `npm run lint` sem warnings.
- `npm run build` sem erros.
- `npm run test` passando.
- `npm run format:check` passando.
- `npm run package:dev` funcionando.
- Sem secrets no diff.
- Documentação atualizada quando o contrato ou a infraestrutura mudarem.
