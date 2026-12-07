# 22 — Validação: QR em SSM e admin E2E local

## 1. Escopo

Execução do plano [`21-QR-SSM-AND-ADMIN-E2E-PLAN.md`](./21-QR-SSM-AND-ADMIN-E2E-PLAN.md):

- token público de QR com leitura em runtime no SSM;
- fallback por variável de ambiente;
- cache por cold start;
- IAM para as funções públicas;
- validação do admin em navegador real contra a API local.

Data: 2026-12-02.

## 2. Resultado

**Implementado e validado localmente.**

## 3. Mudanças implementadas

### 3.1 Dependência

- `@aws-sdk/client-ssm` adicionado às dependências de produção.

### 3.2 Configuração

- `ENV_QR_SSM_PARAMETER_NAME` em `src/shared/core/constants.ts`;
- `QR_SSM_PARAMETER_NAME` em `src/shared/core/env.ts`;
- padrão por stage em `serverless.yml`:
  - dev: `/atlas-hub/wpp-connector/dev/qr-token`;
  - prod: `/atlas-hub/wpp-connector/prod/qr-token`;
- `.env.local.example` atualizado.

### 3.3 Provider de token

Novo `src/shared/qr/token-provider.ts`:

- precedência `QR_ACCESS_TOKEN` > `QR_SSM_PARAMETER_NAME`;
- leitura com `GetParameterCommand` e `WithDecryption: true`;
- cache em memória;
- deduplicação de chamadas concorrentes;
- falha não é cacheada;
- retorno vazio quando nada está configurado.

### 3.4 Validação assíncrona

- `isValidQrToken` passou a retornar `Promise<boolean>`;
- `GET /connection/qr` e `GET /connection/status` aguardam a validação;
- comparação continua em tempo constante.

### 3.5 IAM

`ssm:GetParameter` adicionado em:

- `ConnectionQrLambdaRole`;
- `ConnectionStatusLambdaRole`.

O recurso é o ARN do parâmetro do stage atual.

### 3.6 Correção encontrada no E2E

O E2E revelou que o `serverless.yml` expunha `DELETE /admin/api-keys/{tokenId}`, enquanto o handler e a documentação usam `{keyId}`. A rota foi corrigida para `DELETE /admin/api-keys/{keyId}`.

## 4. Validação do QR

Servidor local com `QR_ACCESS_TOKEN=local-qr-token`.

| Cenário                                       | Resultado                       |
| --------------------------------------------- | ------------------------------- |
| `GET /connection/qr?token=local-qr-token`     | `200` com HTML de geração de QR |
| `GET /connection/qr?token=wrong`              | `404`                           |
| `GET /connection/qr` sem token                | `404`                           |
| `GET /connection/status?token=local-qr-token` | `200` — `PAIRING`               |

O caminho SSM foi coberto por teste unitário com `aws-sdk-client-mock`, incluindo `WithDecryption: true` e parâmetro sem valor.

## 5. Validação E2E do admin

Ambiente:

- API local em `http://localhost:3200`;
- admin Vite em `http://localhost:5174` porque a porta `5173` estava ocupada por outro projeto;
- login local com token administrativo.

| Fluxo                      | Resultado                                        |
| -------------------------- | ------------------------------------------------ |
| Abrir `/` sem sessão       | Redireciona para `/login`                        |
| Login local                | Redireciona para dashboard                       |
| Dashboard                  | Status `UNPAIRED` e links operacionais           |
| Conexão                    | Status, botões e QR vazio                        |
| Gerar novo QR              | Status muda para `PAIRING`                       |
| Fila                       | Contadores `0` e lista vazia                     |
| DLQ                        | Contadores `0` e lista vazia                     |
| Jobs                       | Filtro `UNKNOWN` e `FAILED` funcionando          |
| API keys                   | Criação de `E2E Local` com token exibido uma vez |
| Revogação                  | Chave muda para `revogada`                       |
| API após revogação         | `revokedAt` persistido no DynamoDB               |
| Logout                     | Redireciona para `/login`                        |
| Rota protegida após logout | `/queue` redireciona para `/login`               |

O único erro de console no admin foi `404` de `favicon.ico`. Erros de console observados na sessão do navegador eram do outro projeto em `localhost:5173`, não do admin validado.

## 6. Comandos executados

| Comando                       | Resultado          |
| ----------------------------- | ------------------ |
| `npm run format:check`        | Passou             |
| `npm run lint`                | 0 erros            |
| `npm run build`               | Passou             |
| `npm test`                    | 99 testes passando |
| `npm run test:integration`    | 7 testes passando  |
| `npm run package:dev`         | Passou             |
| `npm audit --omit=dev`        | 0 vulnerabilidades |
| `admin: npm run lint`         | 0 erros            |
| `admin: npm run build`        | Passou             |
| `admin: npm test`             | 2 testes passando  |
| `admin: npm audit --omit=dev` | 0 vulnerabilidades |

## 7. CloudFormation empacotado

Verificado:

- `QR_SSM_PARAMETER_NAME` igual a `/atlas-hub/wpp-connector/dev/qr-token`;
- `ssm:GetParameter` nos dois papéis públicos;
- ARN do parâmetro com `AWS::Partition`, `AWS::Region` e `AWS::AccountId`;
- rota DELETE de API keys usando `{keyId}`.

## 8. Pendências e riscos

- O parâmetro SSM real ainda não foi criado na AWS.
- O caminho SSM não foi exercitado contra AWS real.
- O cache exige cold start ou redeploy após rotação.
- O pareamento real de WhatsApp continua pendente.
- Nenhum deploy, commit ou push foi feito.

## 9. Próximo passo

Preparar e autorizar o deploy `dev`, criando antes o parâmetro SSM do token público de QR.
