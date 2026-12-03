# 00 — Contexto e decisões

## 1. Contexto

O `Atlas-Hub-Wpp-Connector` é um serviço separado do Atlas Hub para integrar eventos e mensagens ao WhatsApp.

O estado atual do projeto contém apenas:

- scaffold Serverless Framework 3;
- health check público;
- logger, respostas HTTP e validação Zod;
- ESLint/Prettier/TypeScript estritos;
- regras ESLint customizadas;
- alias `@/`.

Ainda não existem fila, worker, persistência, painel admin ou integração Baileys.

## 2. Objetivo do produto

Permitir que o Atlas Hub e operadores autorizados enviem mensagens de texto pelo WhatsApp com:

- fila assíncrona;
- processamento serial;
- ritmo humano;
- pareamento por QR Code;
- painel de administração;
- API keys para integrações;
- operação local completa.

## 3. Decisões fechadas

| ID      | Decisão                                                                           | Justificativa                                                          |
| ------- | --------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| ADR-001 | 100% AWS Lambda                                                                   | Restrição explícita do produto nesta fase                              |
| ADR-002 | DynamoDB para jobs, estado, auth e API keys                                       | Serverless, barato e com TTL                                           |
| ADR-003 | SQS FIFO + DLQ                                                                    | Ordem, deduplicação e isolamento de falhas                             |
| ADR-004 | Somente texto na primeira fase                                                    | Reduz escopo e risco de mídia                                          |
| ADR-005 | Cooldown aleatório de 90–110s                                                     | Evita intervalos fixos e melhora o ritmo                               |
| ADR-006 | API keys customizadas no DynamoDB, validadas por Lambda authorizer no API Gateway | Funciona localmente, permite admin e escopos                           |
| ADR-007 | Cognito para o painel admin                                                       | Mesmo padrão do Atlas Hub                                              |
| ADR-008 | Admin em AWS Amplify                                                              | Publicação simples do frontend                                         |
| ADR-009 | Desenvolvimento local com DynamoDB Local + ElasticMQ                              | Independência de AWS durante o desenvolvimento                         |
| ADR-010 | Baileys `7.0.0` com versão exata                                                  | Evita quebras por atualização automática                               |
| ADR-011 | API keys seguem o padrão `shared/api-token` do Atlas Hub                          | `tokenHash` como PK, `tokenId`, owner index e permissão `read`/`write` |
| ADR-012 | QR do admin usa endpoint autenticado por Cognito                                  | Evita expor token de QR no navegador do admin                          |
| ADR-013 | User Pool próprio do conector com grupo `ADMIN_MASTER`                            | Isola o admin do conector do restante do Atlas                         |
| ADR-014 | DLQ é somente leitura no painel; sem replay automático                            | Reduz risco de replay incorreto                                        |
| ADR-015 | Retenção: jobs 30 dias, texto removido após envio, unread 7 dias, QR 60s          | Minimiza PII                                                           |
| ADR-016 | Worker não pareado segura a fila com `maxReceiveCount: 20`                        | Evita DLQ indevida                                                     |

## 4. Consequências da decisão 100% Lambda

O Baileys depende de WebSocket persistente. Lambda não mantém esse socket entre invocações.

Consequências aceitas:

- o worker conecta, processa um lote e desconecta;
- presença online contínua não é garantida;
- leitura de mensagens antigas é best-effort;
- mensagens recebidas em tempo real não são garantidas;
- o pareamento precisa de uma Lambda dedicada de longa duração;
- cada invocação paga o tempo de conexão e de cooldown.

Se no futuro for necessário presença contínua, a arquitetura deverá migrar para ECS/Lightsail.

## 5. Escopo

### Incluído

- `POST /messages`;
- `GET /messages/{id}`;
- `GET /connection/qr`;
- `GET /connection/status`;
- endpoints administrativos de conexão, fila, DLQ e API keys;
- worker Lambda com SQS;
- pairing Lambda;
- auth state no DynamoDB;
- painel admin em Amplify;
- Cognito para admin;
- API keys;
- ambiente local completo;
- testes unitários, integração e E2E local.

### Fora de escopo nesta fase

- mensagens de mídia;
- templates;
- respostas automáticas;
- múltiplos números;
- múltiplos workers;
- inbox completo;
- campanhas em massa;
- relatórios analíticos avançados.

## 6. Premissas

- Existe um número dedicado para o conector.
- Os destinatários deram opt-in.
- O volume inicial é baixo.
- O time aceita o risco de banimento do Baileys.
- O painel admin será usado apenas por usuários do grupo `ADMIN_MASTER`.
- O ambiente local pode usar autenticação simplificada.

## 7. Decisões complementares

- Nomes de tabelas e filas usam o sufixo `${self:provider.stage}`.
- O admin usa o layout visual do Atlas Hub, sem upload de logo/tema nesta fase.
- Retenção definida em ADR-015.
- DLQ não tem replay automático na primeira fase; o admin visualiza e o reprocessamento é manual via API/recriação de job.
- Revogar conexão apaga credenciais e volta para `UNPAIRED`; um novo pareamento é obrigatório.
- O admin autenticado pode visualizar o texto das mensagens da fila/DLQ; logs nunca podem.
- O worker segura mensagens quando não pareado, com `maxReceiveCount: 20` e alarme de fila presa.
- O grupo Cognito é `ADMIN_MASTER`, espelhando o padrão do Atlas Hub.
- O User Pool do conector é próprio, não compartilhado com o Atlas Hub.
- O QR do admin é servido por `GET /admin/connection/qr` autenticado por Cognito.
- O endpoint público `GET /connection/qr?token=...` é opcional e usa token de SSM.
