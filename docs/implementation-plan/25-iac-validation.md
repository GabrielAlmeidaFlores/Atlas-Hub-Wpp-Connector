# 25 — Validação do IaC contra o padrão Atlas Hub V2

## 1. Escopo

Comparação do `serverless.yml` do WPP Connector com os stacks existentes:

- `atlas-hub-backend`
- `atlas-hub-analytics`
- `atlas-hub-notifications`

Data: 2026-12-03.

## 2. Padrão encontrado nos stacks existentes

Tags em recursos AWS:

| Chave                | Valor                                                         |
| -------------------- | ------------------------------------------------------------- |
| `Project`            | `atlas-hub`                                                   |
| `Environment`        | `dev`/`prod`                                                  |
| `STAGE`              | `dev`/`prod`                                                  |
| `Owner`              | `team-atlas`                                                  |
| `ManagedBy`          | `serverless`                                                  |
| `CostCenter`         | `atlas`                                                       |
| `Repository`         | `Atlas-Hub-V2`                                                |
| `DataClassification` | `confidential`                                                |
| `Criticality`        | `low`/`high`                                                  |
| `Component`          | `backend`, `database`, `auth`, `infra`, `notifications`, etc. |

Outros padrões relevantes:

- `nodejs20.x` em `sa-east-1`;
- `logRetentionInDays: 14`;
- API Gateway com `accessLogging` e `executionLogging`;
- tabelas DynamoDB com nomes explícitos;
- roles IAM com `RoleName` explícito;
- alarmes SNS com assinatura de e-mail opcional via `OPS_ALERT_EMAIL`;
- recursos divididos em stacks apenas quando necessário.

## 3. Ajustes aplicados no conector

- `STAGE` adicionado em `provider.tags`, `provider.stackTags` e no plugin de tags.
- `Repository` alterado de `Atlas-Hub-Wpp-Connector` para `Atlas-Hub-V2`.
- Tabelas com nomes explícitos:
  - `atlas-hub-wpp-connector-jobs-${stage}`;
  - `atlas-hub-wpp-connector-state-${stage}`;
  - `atlas-hub-wpp-connector-api-keys-${stage}`;
  - `atlas-hub-wpp-connector-audit-${stage}`.
- Roles IAM com `RoleName: atlas-wpp-<função>-${stage}`.
- API Gateway com logs de acesso e execução.
- Assinatura SNS opcional:
  - `OPS_ALERT_EMAIL` configurado;
  - condição `HasAlarmEmail`;
  - subscription criada somente quando o e-mail estiver presente.

## 4. Validação executada

| Verificação                      | Resultado                                         |
| -------------------------------- | ------------------------------------------------- |
| `npm run package:dev`            | Passou                                            |
| Recursos no template             | 127                                               |
| Tags de recursos representativos | Chaves completas, `STAGE` e `Repository` corretos |
| TableName das 4 tabelas          | Presentes e alinhados ao ambiente local           |
| RoleName das 13 roles            | Presentes                                         |
| API Gateway LogGroup             | Criado e tagueado                                 |
| SNS Subscription                 | Presente com condição `HasAlarmEmail`             |
| `npm run lint`                   | 0 erros                                           |
| `npm run format:check`           | Passou                                            |

## 5. Diferenças intencionais

- `architecture: arm64` no conector; o backend principal usa o padrão x86_64.
- Sem `serverless-plugin-split-stacks`: o template tem 127 recursos, abaixo do limite que motivou o split no backend.
- Sem `strip-log-groups`: não há necessidade de remover log groups neste serviço.
- Sem KMS/S3: o conector não usa custom email do Cognito nem bucket de documentos.

## 6. Pendências

- O parâmetro SSM do token de QR continua sendo criado no bootstrap de deploy, não no CloudFormation, por ser um segredo `SecureString`.
- `OPS_ALERT_EMAIL` é opcional; sem ele, os alarmes publicam no tópico SNS sem assinante.
- Recursos criados por custom resources do Serverless, como o role de API Gateway CloudWatch, não são tagueados pelo plugin de tags. Os stacks existentes têm a mesma limitação.
- Deploy `dev` executado em 2026-12-03; ver [`26-DEPLOY-DEV-VALIDATION.md`](./26-DEPLOY-DEV-VALIDATION.md).

## 7. Conclusão

O IaC está alinhado ao padrão do Atlas Hub V2 para os recursos que o conector utiliza. As diferenças restantes são intencionais ou dependem de bootstrap externo.
