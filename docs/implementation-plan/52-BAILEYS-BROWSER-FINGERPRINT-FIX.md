# 52 — Correção: fingerprint de browser do Baileys

**Status:** implementado e validado localmente. Sem commit e sem deploy.
**Repositório:** `project/Atlas-Hub-Wpp-Connector`.
**Escopo:** metadado de browser enviado pelo cliente Baileys ao abrir a sessão.
**Regra:** toda mudança deve atualizar `CHANGELOG.md` e este diretório de implementation-plan.

## 1. Motivo

A conexão usava:

```ts
const BROWSER = ['Atlas Hub Connector', 'Chrome', '1.0.0'];
```

Esse identificador não corresponde a uma build real do WhatsApp Web. Ele é um fingerprint customizado e desnecessário, enviado no handshake do cliente.

## 2. Correção

O Baileys já expõe descrições padrão em `Browsers`. Como o worker roda em Linux, a opção coerente é:

```ts
const BROWSER = Browsers.ubuntu('Chrome');
```

Resultado:

```text
['Ubuntu', 'Chrome', '22.04.4']
```

Isso remove o nome “Atlas Hub Connector” do metadado de browser e usa uma descrição compatível com o runtime.

## 3. O que isso não resolve

O projeto continua usando Baileys, um cliente não oficial. A correção remove um fingerprint customizado, mas não elimina:

- o risco de cliente não oficial;
- o fingerprint de protocolo/TLS do Baileys;
- IP de datacenter e reconexões do Lambda;
- primeiro contato frio e baixa taxa de resposta;
- política de envio desligada em PRD.

A recomendação estrutural continua sendo a Cloud API oficial para produção.

## 4. Arquivos alterados

```text
backend/src/providers/baileys/connection.ts
backend/src/providers/baileys/connection.test.ts
CHANGELOG.md
docs/implementation-plan/README.md
docs/implementation-plan/52-BAILEYS-BROWSER-FINGERPRINT-FIX.md
```

## 5. Validação

```text
eslint          OK
tsc --noEmit    OK
vitest          OK — teste de conexão com browser Ubuntu/Chrome
```

## 6. Rollback

Reverter o import de `Browsers` e restaurar o tuple anterior em `connection.ts`. Reverter o teste novo.

## 7. Risco residual

Alterar o metadado de browser não garante redução de detecção e não muda a natureza não oficial do cliente. A sessão existente pode ser reconectada com o novo metadado; validar em dev antes de PRD.
