# Runbook — links de conexão

## Objetivo

Orientar a geração, o uso e a revogação de links assinados de conexão do WhatsApp.

## Pré-requisitos

- Acesso ao admin com grupo `ADMIN_MASTER`.
- Conexão atual em `UNPAIRED` para gerar um novo link.
- Pessoa de confiança para receber o link e escanear o QR em outro dispositivo.

## Gerar um link

1. Abra o admin em **Conexão**.
2. Informe a validade em horas (1 a 168; padrão 24).
3. Clique em **Gerar link**.
4. Copie a URL exibida e envie para a pessoa.
5. A geração revoga automaticamente links `PENDING` anteriores.

O token aparece apenas na resposta de criação. Ele não é armazenado em claro.

## Usar o link

1. A pessoa abre a URL em um computador ou tablet (o QR precisa ser escaneado pelo celular).
2. Clica em **Conectar WhatsApp**.
3. Escaneia o QR em **WhatsApp → Dispositivos conectados**.
4. A página mostra sucesso quando a conexão vira `PAIRED`.

Depois de conectar, o link não permite novo pareamento. Se a conexão for apagada, o link permanece `USED`.

## Estados

| Estado    | Significado         |
| --------- | ------------------- |
| `PENDING` | aguardando uso      |
| `USED`    | conexão concluída   |
| `EXPIRED` | validade vencida    |
| `REVOKED` | revogado pelo admin |

## Revogar

1. Abra **Conexão → Links de conexão**.
2. Localize o link `PENDING`.
3. Clique em **Revogar** e confirme.

A revogação é imediata: acessos seguintes retornam `410`.

## Diagnóstico

- `410` no acesso: link inválido, expirado, revogado ou já usado.
- `429`: rate limit (60/min no GET, 10/min no start).
- `503` no start: falha ao invocar o `pairingWorker`; a conexão volta para `UNPAIRED`.
- QR não aparece: verifique o status `PAIRING` e os logs do `pairingWorker`.
- `409` ao gerar: conexão ativa; apague a conexão atual antes.

## Segurança

- O link dá poder de trocar o número conectado. Envie apenas para pessoa de confiança.
- Não registre o token em tickets, chats ou logs.
- Prefira validades curtas.
- O access log do API Gateway não inclui `$context.path`; não reintroduza esse campo.
