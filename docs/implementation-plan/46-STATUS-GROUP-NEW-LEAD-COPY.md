# 46 — Status do grupo Atlas: mensagem explícita de novo lead

**Status:** implementado em PRD em 2026-12-08. Configuração de endpoint alterada; nenhum código de aplicação foi modificado.
**Repositório:** `project/Atlas-Hub-Wpp-Connector`.
**Escopo:** copy das mensagens enviadas ao grupo Atlas pelo endpoint `status-grupo-atlas`.
**Regra:** toda mudança deve atualizar `CHANGELOG.md` e este diretório de implementation-plan.

## 1. Motivo

As variantes do endpoint `status-grupo-atlas` usavam textos genéricos como `Atualização do envio`, `Status do lead` e `Resultado do envio`. Ao receber uma notificação no grupo, não ficava explícito que aquilo representava o cadastro de um novo lead.

O fluxo real é:

1. um card de lead é criado no board de incorporadores;
2. o Atlas Hub envia o lead para `leads-incorporadores`;
3. o conector envia a mensagem ao lead;
4. o webhook interno de `message.sent`/`message.failed` chama `status-grupo-atlas`;
5. o grupo Atlas recebe o status.

O passo 5 precisava comunicar claramente que um novo lead foi cadastrado.

## 2. Decisão

Reescrever todas as cinco variantes para começar com uma indicação explícita de novo lead, mantendo:

- estratégia `round_robin`;
- pesos iguais;
- cinco variantes ativas;
- destino `env.GROUP_JID`;
- `requiredPaths` inalterados;
- condições inalteradas;
- webhook interno de `leads-incorporadores` inalterado.

A frase de status de envio (`Mensagem enviada com sucesso` ou `Falha no envio`) continua presente. Assim, mesmo quando o envio falha, a mensagem deixa claro que o lead foi cadastrado e informa a falha de entrega.

## 3. Novas variantes

### v1

```text
*Novo lead cadastrado*

Lead: {{body.message.leadName}}
Telefone: {{body.message.to}}
Status do envio: {{body.message.statusLabel}}
```

### v2

```text
*Novo lead cadastrado no Atlas Hub*

Lead: {{body.message.leadName}}
Telefone: {{body.message.to}}
{{body.message.statusLabel}}
```

### v3

```text
*Novo lead cadastrado*

{{body.message.leadName}}
Telefone: {{body.message.to}}
Status: {{body.message.statusLabel}}
```

### v4

```text
*Novo lead cadastrado*

O lead {{body.message.leadName}} entrou no funil.
Telefone: {{body.message.to}}
Status do envio: {{body.message.statusLabel}}
```

### v5

```text
*Novo lead cadastrado*

Lead: {{body.message.leadName}}
Telefone: {{body.message.to}}
Situação: {{body.message.statusLabel}}
```

## 4. Como foi aplicado

A atualização foi feita pela API administrativa real, não por escrita direta no DynamoDB:

```text
PUT /admin/endpoints/status-grupo-atlas
```

A chamada passou por validação Zod e gerou auditoria `ENDPOINT_UPDATE`.

O corpo enviado continha apenas `mapping`, com o mapeamento completo para evitar perda de campos. A resposta foi `HTTP 200`.

## 5. Validação

Foi executado o dry-run do endpoint, que renderiza a mensagem sem enfileirar nem enviar:

```text
POST /admin/endpoints/status-grupo-atlas/test
```

Resultado:

```json
{
  "matched": true,
  "to": "120363410159607639@g.us",
  "text": "*Novo lead cadastrado*\n\nLead de Validação\nTelefone: +5515999999999\nStatus: Mensagem enviada com sucesso",
  "strategy": "round_robin",
  "variantId": "v3",
  "errors": []
}
```

Nenhuma mensagem foi enviada ao grupo durante a validação.

## 6. Rollback

Restaurar as variantes anteriores:

```text
v1: {{body.message.statusLabel}}\n\nLead: {{body.message.leadName}}\nTelefone: {{body.message.to}}
v2: Atualização do envio:\n\n{{body.message.statusLabel}}\nLead: {{body.message.leadName}}\nTelefone: {{body.message.to}}
v3: Status do lead {{body.message.leadName}}\n\n{{body.message.statusLabel}}\nTelefone: {{body.message.to}}
v4: Resultado do envio para {{body.message.leadName}}\n\n{{body.message.statusLabel}}\nTelefone: {{body.message.to}}
v5: Olá! Atualização do lead {{body.message.leadName}}:\n\n{{body.message.statusLabel}}\nTelefone: {{body.message.to}}
```

O rollback pode ser feito pelo mesmo `PUT /admin/endpoints/status-grupo-atlas`.

## 7. Riscos e limitações

- A copy afirma “Novo lead cadastrado” tanto em `message.sent` quanto em `message.failed`. Isso é correto: o cadastro ocorreu; o status de envio diferencia sucesso de falha.
- O endpoint existe apenas em PRD. Dev não possui `status-grupo-atlas`.
- A mudança é de configuração em DynamoDB; não há alteração de código ou deploy de aplicação.
- Se o `leadName` estiver ausente no job, o fallback `Lead sem nome` do payload evita quebra do template.

## 8. Arquivos afetados

```text
CHANGELOG.md
docs/implementation-plan/README.md
docs/implementation-plan/46-STATUS-GROUP-NEW-LEAD-COPY.md
```

Configuração alterada:

```text
PRD / DynamoDB / atlas-hub-wpp-connector-endpoints-prod
ENDPOINT#01M98F4XVYAGAYX427XGGJ50DS
```
