# Runbook — Triagem de DLQ

## Objetivo

Investigar mensagens na DLQ sem perder dados e sem reenviar mensagens ambíguas.

## Pré-requisitos

- Acesso ao painel admin.
- Permissão de leitura na DLQ.
- Acesso aos logs do worker.

## Procedimento

1. Abrir `/dlq` no admin.
2. Verificar contagem e mensagens.
3. Identificar o `messageId`.
4. Consultar o job em `/jobs`.
5. Classificar o erro:
   - permanente: número inválido, texto inválido;
   - transitório: rede, timeout, conexão;
   - ambíguo: `SENDING`/`UNKNOWN`.
6. Para erro permanente:
   - marcar como `FAILED`;
   - registrar auditoria;
   - não reprocessar.
7. Para erro transitório:
   - corrigir a causa;
   - usar `POST /admin/jobs/{id}/requeue`;
   - confirmar status `QUEUED`;
   - não usar replay automático em massa.
8. Para `UNKNOWN`:
   - verificar se a mensagem chegou ao destinatário;
   - resolver via `POST /admin/jobs/{id}/resolve`;
   - nunca reenviar sem confirmação.

## Regras

- Não há replay automático na primeira fase.
- Não deletar mensagens da DLQ sem registro.
- Não logar conteúdo de mensagem.
- Não reprocessar em massa.
- Toda ação manual deve ser auditada.
- Requeue só é permitido para `FAILED`/`RETRYING` com `text` presente.
- `SENT` e `UNKNOWN` nunca são reenfileirados automaticamente.

## Prevenção

- Monitorar DLQ > 0.
- Monitorar fila presa.
- Validar pareamento antes de enfileirar.
- Testar número inválido em dev.
- Revisar logs de erro do worker.
