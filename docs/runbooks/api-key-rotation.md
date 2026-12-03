# Runbook — Rotação de API key

## Objetivo

Trocar uma API key sem interromper a integração e sem expor a chave antiga.

## Procedimento

1. Abrir `/api-keys` no admin.
2. Criar uma nova chave com nome descritivo.
3. Copiar a chave uma única vez.
4. Atualizar o consumidor (Atlas Hub) com a nova chave.
5. Validar uma chamada `POST /messages` em dev.
6. Validar `GET /messages/{id}` com a nova chave.
7. Revogar a chave antiga.
8. Confirmar que a chave antiga retorna `401`.
9. Auditar `lastUsedAt` e logs de auditoria.

## Boas práticas

- Nunca enviar a chave por chat ou e-mail.
- Armazenar no Secrets Manager/SSM do consumidor.
- Usar permissão `write` apenas quando necessário.
- Definir expiração.
- Revogar chaves sem uso.
- Limitar a 20 chaves ativas por owner.

## Incidente de vazamento

1. Revogar imediatamente.
2. Criar nova chave.
3. Atualizar o consumidor.
4. Auditar `lastUsedAt`.
5. Revisar logs de envio.
6. Comunicar o time.
