# Runbook — Rotação de token de endpoint

## Objetivo

Rotacionar o token de um endpoint dinâmico sem interromper a automação.

## Procedimento

1. Abrir o admin em **Endpoints**.
2. Selecionar o endpoint.
3. Clicar em **Rotacionar**.
4. Copiar o novo token exibido uma única vez.
5. Atualizar o campo **API key** da integração correspondente no Atlas Hub.
6. Enviar uma requisição de teste para `/hooks/{slug}`.
7. Confirmar `202` e job criado.
8. Confirmar que o token antigo retorna `401`.

## Observações

- O token anterior é invalidado imediatamente.
- Sem atualizar a integração do Atlas Hub, os requests passam a retornar `401`.
- O token não é recuperável depois de exibido.
- A rotação é registrada na auditoria.
