# 07 — Testes e rollout

## 1. Estratégia de testes

| Camada           | Ferramenta                          | Cobre                                          |
| ---------------- | ----------------------------------- | ---------------------------------------------- |
| Unitário backend | Vitest                              | schemas, status, locks, pacing, auth, API keys |
| Unitário worker  | Vitest                              | human behavior, unread tracker, processor      |
| Unitário admin   | Vitest + Testing Library            | páginas e componentes                          |
| Integração       | Vitest + DynamoDB Local + ElasticMQ | repositórios, fila, integração                 |
| Contrato         | Vitest                              | request/response da API                        |
| E2E local API    | `tsx local/e2e.ts`                  | fila, DLQ, API key, worker                     |
| E2E local admin  | Playwright                          | login, QR, fila, DLQ, API keys                 |
| Manual           | WhatsApp real                       | QR, envio, leitura, reconexão                  |

### Localização dos testes

| Área       | Caminho                        |
| ---------- | ------------------------------ |
| API        | `src/functions/*.test.ts`      |
| Domínio    | `src/shared/**/*.test.ts`      |
| Worker     | `src/worker/**/*.test.ts`      |
| Integração | `src/**/*.integration.test.ts` |
| Admin      | `admin/src/**/*.test.tsx`      |
| E2E local  | `local/e2e.ts`                 |
| E2E admin  | `admin/e2e/*.spec.ts`          |

## 2. Testes obrigatórios

### Backend

- validação de `POST /messages`;
- idempotência por `idempotencyKey`;
- status `QUEUED` ao enfileirar;
- falha de SQS marca job como `FAILED`;
- API key inválida retorna 401;
- API key revogada retorna 401;
- escopo insuficiente retorna 403;
- WhatsApp não pareado retorna 409.

### Worker

- adquire lock e libera ao final;
- não processa se lock estiver ocupado;
- respeita `nextAllowedAt`;
- ordem presença → leitura → digitação → envio;
- renova `composing` a cada 8s;
- cooldown aleatório dentro de 90–110s;
- falha transitória vira `RETRYING`;
- falha permanente vira `FAILED`;
- `SENDING` antigo vira `UNKNOWN`;
- partial batch response funciona.

### Pairing/QR

- QR é salvo no DynamoDB com TTL;
- `creds.update` persiste credenciais;
- `open` muda status para `PAIRED`;
- `loggedOut` muda status para `LOGGED_OUT`;
- timeout limpa QR e lock;
- QR não aparece em logs.

### Admin

- login Cognito;
- login local;
- dashboard renderiza status;
- QR renderiza e atualiza;
- apagar conexão chama o endpoint correto;
- fila e DLQ renderizam contagens/mensagens;
- criação de API key exibe a chave uma vez;
- revogação remove a chave da lista;
- resolução de `UNKNOWN` funciona;
- requeue de `FAILED`/`RETRYING` funciona;
- revelação de texto exige `ADMIN_MASTER` e gera auditoria;
- limite de 20 chaves ativas é respeitado.

## 3. Comandos

```bash
npm run lint
npm run build
npm test
npm run test:coverage
npm run test:integration
npm run test:e2e:local
npm run package:dev
```

Admin:

```bash
cd admin
npm run lint
npm run build
npm test
```

## 4. CI

Pipeline de qualidade:

1. instalar dependências do backend;
2. format check;
3. lint;
4. typecheck;
5. testes unitários;
6. testes de integração com DynamoDB Local/ElasticMQ;
7. instalar dependências do admin;
8. lint do admin;
9. build do admin;
10. testes do admin;
11. `npm run package:dev`.

Deploy só após aprovação explícita. O pipeline deve falhar se o admin não buildar.

## 5. Rollout

### Fase local

- Tudo roda com Docker, serverless-offline, worker local e admin Vite.
- Sem AWS obrigatória.
- Baileys usa número de teste.

### Bootstrap de dev AWS

1. Deploy de SQS, DynamoDB, Lambdas e API Gateway.
2. Criar User Pool/app client/grupo `ADMIN_MASTER`.
3. Criar usuário admin inicial via console/CLI.
4. Criar `QR_ACCESS_TOKEN` no SSM.
5. Deploy do admin no Amplify com as variáveis do stage.
6. Criar API key inicial pelo admin.
7. Parear número de teste.
8. Enviar mensagens controladas.
9. Validar CloudWatch, DLQ e admin.

### Produção

1. Revisar plano e riscos.
2. Confirmar número dedicado.
3. Confirmar opt-in.
4. Confirmar API keys.
5. Deploy com autorização explícita.
6. Criar admin inicial e grupo `ADMIN_MASTER`.
7. Parear via painel.
8. Enviar teste interno.
9. Monitorar 24h.

### Ordem de deploy

1. DynamoDB e SSM.
2. SQS e DLQ.
3. Cognito.
4. Lambdas e API Gateway.
5. Amplify.
6. API key inicial.
7. Pareamento.

### Rollback

1. Desabilitar o event source mapping do worker.
2. Reverter a Lambda/API para a versão anterior.
3. Manter tabelas e filas; não apagar dados.
4. Reverter o admin no Amplify para o build anterior.
5. Se o problema for o Baileys, manter a fila e pausar o worker.
6. Reprocessar a fila somente após validar a versão revertida.
7. Registrar incidente no CHANGELOG.

Rollback de auth state é destrutivo: se a sessão for apagada, é necessário novo pareamento.

## 6. Observabilidade

Métricas:

- mensagens enviadas;
- falhas;
- latência de processamento;
- idade da fila;
- DLQ;
- reconexões;
- heartbeat do worker;
- conexões ativas.

Alarmes:

- DLQ > 0;
- fila mais antiga > 15 min;
- worker sem heartbeat;
- erro > 5% em 5 min;
- `LOGGED_OUT`.

## 7. Runbooks

- `docs/runbooks/WORKER-PAIRING.md`
- `docs/runbooks/DLQ-TRIAGE.md`
- `docs/runbooks/WORKER-OUTAGE.md`
- `docs/runbooks/API-KEY-ROTATION.md`

## 8. Definição de pronto

- Testes unitários e integração passam.
- E2E local passa.
- Admin builda.
- `npm run package:dev` passa.
- Nenhum segredo no diff.
- Documentação atualizada.
- Riscos revisados.
- Autorização explícita para deploy.
