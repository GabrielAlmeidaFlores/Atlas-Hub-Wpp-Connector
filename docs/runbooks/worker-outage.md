# Runbook — Queda do worker

## Objetivo

Restabelecer o processamento da fila quando o worker para, trava ou perde a conexão.

## Sintomas

- Fila com idade crescente.
- Worker sem heartbeat.
- Status `LOGGED_OUT`.
- Erros repetidos no CloudWatch.
- DLQ crescendo.

## Diagnóstico

1. Verificar status da conexão no admin.
2. Verificar se o event source mapping está habilitado.
3. Verificar `LOCK#worker` e `LOCK#socket`.
4. Verificar logs do `outboundWorker`.
5. Verificar logs do `pairingWorker`, se aplicável.
6. Verificar se o Baileys foi atualizado sem teste.

## Recuperação

### Worker parado

1. Habilitar o event source mapping.
2. Confirmar `reservedConcurrency: 1`.
3. Enviar mensagem de teste.
4. Confirmar status `SENT`.

### Lock preso

1. Confirmar que não há worker ativo.
2. Remover o lock obsoleto do DynamoDB.
3. Reiniciar o processamento.
4. Registrar incidente.

### Sessão inválida

1. Status `LOGGED_OUT`.
2. Abrir `/connection`.
3. Gerar novo QR.
4. Parear.
5. Validar envio.

### Baileys quebrado

1. Pausar o worker.
2. Reverter para a versão anterior.
3. Manter a fila intacta.
4. Validar em dev antes de produção.
5. Registrar incidente no CHANGELOG.

## Rollback

1. Desabilitar event source mapping.
2. Reverter Lambda/API.
3. Manter tabelas e filas.
4. Reverter admin no Amplify.
5. Reprocessar somente após validação.

## Segurança

- Não logar credenciais nem QR.
- Não apagar jobs para “limpar” a fila.
- Não aumentar concorrência para compensar falha.
