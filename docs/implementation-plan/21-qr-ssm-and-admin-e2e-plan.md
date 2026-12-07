# 21 — Plano: QR em SSM e validação E2E local do admin

## 1. Objetivo

Concluir os dois itens pendentes da Fase 8 que não exigem deploy:

1. mover o token público de QR para um parâmetro SSM `SecureString`, com leitura em runtime, cache e fallback local por variável de ambiente;
2. validar o painel admin em navegador real contra a API local, cobrindo login, dashboard, conexão, fila, DLQ, jobs e API keys.

## 2. Contexto verificado

- O token público é lido de `QR_ACCESS_TOKEN` em `src/shared/core/env.ts`.
- `src/shared/qr/access.ts` valida o token de forma síncrona com `timingSafeEqual`.
- `GET /connection/qr` e `GET /connection/status` usam `isValidQrToken` e retornam `404` sem token válido.
- O admin usa `VITE_AUTH_MODE=local` e token administrativo em `localStorage`.
- O cliente do admin chama `/dev/...`; o Vite faz proxy para `http://localhost:3200`.
- O `serverless.yml` já possui os papéis `ConnectionQrLambdaRole` e `ConnectionStatusLambdaRole`.
- `package:dev` roda sem credenciais AWS; qualquer solução não pode exigir SSM no empacotamento local.
- Não existe E2E de navegador no repositório.
- O ambiente local já possui DynamoDB Local, ElasticMQ, tabelas e API key.

## 3. Escopo

### Incluído

- dependência `@aws-sdk/client-ssm`;
- provider de token com precedência `env > SSM`;
- cache em memória com deduplicação de chamadas concorrentes;
- leitura de `SecureString` com `WithDecryption: true`;
- IAM `ssm:GetParameter` para as duas funções públicas;
- variável `QR_SSM_PARAMETER_NAME`;
- testes unitários do provider e do validador;
- atualização de documentação operacional;
- validação manual do admin em navegador real com Playwright;
- relatório de validação.

### Excluído

- deploy AWS;
- criação real do parâmetro SSM na AWS;
- rotação automática do token;
- novos testes E2E versionados no repositório;
- alterações no fluxo autenticado de QR do admin;
- mudanças no pareamento real de WhatsApp.

## 4. Decisões de design

### 4.1 Leitura em runtime, não em deploy

O token será lido do SSM em runtime, não via `${ssm:...}` no empacotamento.

Motivos:

- mantém `npm run package:dev` funcional sem credenciais AWS;
- permite rotação do token sem redeploy;
- evita falha de deploy quando o parâmetro ainda não existe.

### 4.2 Precedência

1. `QR_ACCESS_TOKEN` não vazio;
2. `QR_SSM_PARAMETER_NAME` configurado;
3. string vazia, resultando em `404` na rota pública.

O fallback local continua funcionando com `.env.local`.

### 4.3 Cache

- cache em memória por processo;
- uma única chamada SSM concorrente por cold start;
- falha não grava cache;
- rotação exige novo cold start ou redeploy da função.

### 4.4 IAM

Adicionar `ssm:GetParameter` apenas em:

- `ConnectionQrLambdaRole`;
- `ConnectionStatusLambdaRole`.

O recurso será o ARN do parâmetro do stage atual.

## 5. Impacto em arquivos

| Arquivo                                                          | Alteração                         |
| ---------------------------------------------------------------- | --------------------------------- |
| `package.json`                                                   | dependência `@aws-sdk/client-ssm` |
| `package-lock.json`                                              | lockfile atualizado               |
| `src/shared/core/constants.ts`                                   | `ENV_QR_SSM_PARAMETER_NAME`       |
| `src/shared/core/env.ts`                                         | export de `QR_SSM_PARAMETER_NAME` |
| `src/shared/qr/token-provider.ts`                                | novo provider com cache e SSM     |
| `src/shared/qr/access.ts`                                        | validação assíncrona              |
| `src/functions/connection-qr.ts`                                 | `await isValidQrToken`            |
| `src/functions/connection-status.ts`                             | `await isValidQrToken`            |
| `src/shared/qr/access.test.ts`                                   | testes assíncronos                |
| `src/shared/qr/token-provider.test.ts`                           | novos testes do provider          |
| `serverless.yml`                                                 | env do parâmetro e IAM SSM        |
| `.env.local.example`                                             | `QR_SSM_PARAMETER_NAME` opcional  |
| `README.md`                                                      | variável e comportamento          |
| `docs/runbooks/WORKER-PAIRING.md`                                | criação e rotação do parâmetro    |
| `docs/implementation-plan/08-IMPLEMENTATION-BACKLOG.md`          | marcar SSM                        |
| `docs/implementation-plan/README.md`                             | links dos novos documentos        |
| `CHANGELOG.md`                                                   | mudanças da entrega               |
| `docs/implementation-plan/22-QR-SSM-AND-ADMIN-E2E-VALIDATION.md` | relatório final                   |

## 6. Tarefas ordenadas

### Tarefa 1 — Dependência SSM

Instalar `@aws-sdk/client-ssm` na mesma linha de versão dos demais clients AWS.

Conclusão: dependência declarada e lockfile atualizado.

### Tarefa 2 — Configuração

Adicionar:

- `ENV_QR_SSM_PARAMETER_NAME` em `constants.ts`;
- `QR_SSM_PARAMETER_NAME` em `env.ts`;
- `QR_SSM_PARAMETER_NAME` em `serverless.yml`, com padrão por stage;
- `QR_SSM_PARAMETER_NAME` opcional em `.env.local.example`.

Conclusão: `serverless print` mostra o parâmetro correto para `dev`.

### Tarefa 3 — Provider de token

Criar `createQrTokenProvider` com dependências injetáveis:

- configuração `envToken` e `parameterName`;
- leitor de parâmetro assíncrono;
- cache e deduplicação.

Implementar o leitor SSM padrão com `GetParameterCommand` e `WithDecryption: true`.

Conclusão: testes cobrem precedência, cache, deduplicação e ausência de configuração.

### Tarefa 4 — Validação assíncrona

Alterar `isValidQrToken` para `Promise<boolean>` e atualizar os dois handlers.

Conclusão: lint, build e testes passam; rota continua retornando `404` sem token.

### Tarefa 5 — IAM

Adicionar `ssm:GetParameter` nos dois papéis públicos, restrito ao parâmetro do stage.

Conclusão: CloudFormation empacotado contém a permissão.

### Tarefa 6 — Documentação

Atualizar README, runbook, backlog, changelog e índice do plano.

Conclusão: documentação descreve criação do parâmetro, precedência e rotação.

### Tarefa 7 — Validação local

Executar:

- `npm run format`;
- `npm run format:check`;
- `npm run lint`;
- `npm run build`;
- `npm test`;
- `npm run test:integration`;
- `npm run package:dev`;
- `npm audit --omit=dev`;
- `admin: lint`, `build`, `test` e `audit`.

Conclusão: tudo passa e o template CloudFormation mantém o comportamento AWS.

### Tarefa 8 — E2E do admin

Subir API local e admin; abrir o admin no navegador real e validar:

1. login local;
2. dashboard com status `UNPAIRED`;
3. página de conexão renderizando;
4. fila e DLQ com contadores;
5. jobs com filtro;
6. criação de API key;
7. revogação da API key criada.

Conclusão: relatório com evidências e eventuais limitações.

## 7. Critérios de aceite

- token público continua aceitando o valor configurado e rejeitando os demais;
- rota pública retorna `404` sem token configurado;
- `QR_ACCESS_TOKEN` tem precedência sobre SSM;
- SSM é consultado no máximo uma vez por cold start;
- falha SSM não é cacheada;
- `package:dev` funciona sem AWS;
- duas funções públicas têm permissão mínima de leitura;
- admin funciona no navegador contra a API local;
- nenhum deploy, commit ou push.

## 8. Riscos

| Risco                                   | Severidade | Mitigação                                             |
| --------------------------------------- | ---------- | ----------------------------------------------------- |
| IAM incorreto para o parâmetro          | Alta       | validar ARN no template empacotado                    |
| Cache impedir rotação imediata          | Média      | documentar cold start/redeploy                        |
| Cold start adicional na rota pública    | Baixa      | cache e deduplicação                                  |
| SSM indisponível                        | Média      | erro retorna 500; token não é cacheado                |
| E2E local não conseguir parear WhatsApp | Baixa      | validar UI e respostas; pareamento real fica para AWS |
| Diferença entre Vite proxy e API real   | Baixa      | validar chamadas reais via proxy `/dev`               |

## 9. Prontidão

**IMPLEMENTADO E VALIDADO.**

Execução registrada em [`22-QR-SSM-AND-ADMIN-E2E-VALIDATION.md`](./22-QR-SSM-AND-ADMIN-E2E-VALIDATION.md).
