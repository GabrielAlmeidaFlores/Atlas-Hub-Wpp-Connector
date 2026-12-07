# Runbook — Pareamento do WhatsApp

## Objetivo

Parear um número de WhatsApp ao conector e validar que a sessão foi persistida no DynamoDB.

## Pré-requisitos

- Número dedicado disponível.
- Acesso ao painel admin.
- Permissão para iniciar o `pairingWorker`.
- Token público de QR configurado no SSM, se a rota pública for usada.

## Token público de QR

O token é lido em runtime, nesta ordem:

1. `QR_ACCESS_TOKEN`;
2. parâmetro SSM indicado por `QR_SSM_PARAMETER_NAME`;
3. sem token, a rota pública retorna `404`.

Em AWS, mantenha `QR_ACCESS_TOKEN` vazio e crie o parâmetro `SecureString`:

```bash
aws ssm put-parameter \
  --name /atlas-hub/wpp-connector/dev/qr-token \
  --type SecureString \
  --value '<token>' \
  --overwrite
```

O valor é cacheado por cold start. Após rotacionar o token, force um novo cold start ou faça novo deploy da função para atualizar o cache.

## Produção

1. Abrir `/connection` no painel admin.
2. Clicar em “Gerar novo QR”.
3. O painel chama `POST /admin/connection/pair`.
4. O `pairingWorker` é invocado de forma assíncrona.
5. O QR aparece em `/admin/connection/qr`.
6. Escanear no WhatsApp em até 60s.
7. O QR é renovado automaticamente enquanto o worker estiver ativo.
8. Após `open`, o status muda para `PAIRED`.
9. Enviar mensagem de teste para um número interno.
10. Confirmar status `SENT` no painel.

## Local

1. Subir DynamoDB Local e ElasticMQ.
2. Rodar `npm run dev`.
3. Rodar `npm run pairing:dev`.
4. Rodar `npm run admin:dev`.
5. Abrir `/connection` e escanear o QR.
6. Confirmar `PAIRED` no DynamoDB Local.

O `pairing:dev` compila o worker local com esbuild e mantém o processo ativo até o pareamento ou timeout de 14 minutos. O admin atualiza o QR automaticamente a cada 3 segundos enquanto o status for `PAIRING`. Se nenhum QR aparecer em 90 segundos, o admin para o polling e exibe uma mensagem para verificar se o worker está ativo.

Se o processo for encerrado à força, os locks podem permanecer no DynamoDB e uma nova execução pode sair sem gerar QR. Nesse caso, rodar:

```bash
npm run pairing:reset
npm run pairing:dev
```

O `pairing:reset` remove apenas locks, QR e status de pareamento; não apaga API keys, jobs ou auditoria. Se houver lock ativo, o comando recusa a execução para evitar conflito com um worker em andamento; use `npm run pairing:reset -- --force` somente depois de confirmar que o worker está parado.

Se o timeout expirar, basta rodar `npm run pairing:dev` de novo.

## Validação

- Status `PAIRED`.
- `AUTH#creds` presente no DynamoDB.
- `UNREAD` vazio ou consistente.
- `LOCK#socket` liberado.
- `PAIRING#qr` removido após sucesso.

## Troubleshooting

| Sintoma             | Ação                                               |
| ------------------- | -------------------------------------------------- |
| QR não aparece      | Verificar logs do `pairingWorker` e `LOCK#pairing` |
| QR expirado         | Aguardar renovação ou gerar novo                   |
| `loggedOut`         | Apagar conexão e gerar novo QR                     |
| `LOCK#socket` preso | Verificar TTL e remover lock obsoleto              |
| Erro de credenciais | Apagar `AUTH#*` e repetir o pareamento             |

## Revogação

1. Abrir `/connection`.
2. Clicar em “Apagar conexão”.
3. Confirmar status `UNPAIRED`.
4. Validar que `AUTH#*` foi removido.
5. Não apagar jobs nem API keys.

## Segurança

- Não logar o QR.
- Não compartilhar o QR.
- Não usar número pessoal.
- Confirmar opt-in dos destinatários.
