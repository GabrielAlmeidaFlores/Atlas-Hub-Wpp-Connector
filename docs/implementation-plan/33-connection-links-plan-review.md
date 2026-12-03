# 33 — Revisão do plano 32 (links de conexão)

## 1. Escopo da revisão

- Plano revisado: `docs/implementation-plan/32-connection-links-plan.md`.
- Repositório: `project/Atlas-Hub-Wpp-Connector`.
- Branch: `master`.
- Estado da árvore no momento da revisão: alterações não commitadas em
  `admin/src/components/ui/modal/index.tsx`, `admin/src/pages/EndpointsPage.tsx`,
  `docs/implementation-plan/README.md` e o próprio plano 32 (untracked).
- Método: inspeção read-only do código e da configuração; nenhuma alteração
  de aplicação, teste ou infraestrutura foi feita.
- Limitações: não foi executado deploy nem teste em AWS; a análise é estática.

## 2. Resultado

**REJECTED** — existem 3 achados de severidade High que bloqueiam a
implementação como o plano está escrito.

Os demais achados são Medium/Low e devem ser corrigidos junto, pois afetam
executabilidade e consistência.

## 3. Achados bloqueantes (High)

### H1 — O token do link vaza nos access logs do API Gateway

**Evidência verificada**

- `serverless.yml` ativa `provider.logs.restApi.accessLogging: true`.
- O formato inclui `"path":"$context.path"`.
- As rotas propostas são `GET /connect/{token}` e `POST /connect/{token}/start`.
- A página de QR usa auto-refresh de 3 segundos; cada refresh gera um novo
  access log com o token no path.

**Impacto**

O RNF2 do plano (“nenhum log de token”) é violado na prática. O token fica
gravado no CloudWatch a cada 3 segundos durante o pareamento. Quem tiver acesso
aos logs pode reutilizar o link enquanto ele estiver `PENDING`.

**Remediação obrigatória**

Escolher uma das opções e registrar no plano:

1. Remover `"path":"$context.path"` do formato global de access log, mantendo
   `"resourcePath":"$context.resourcePath"`, que expõe apenas o template
   `/connect/{token}` sem o valor real.
2. Ou mover o token para o fragmento da URL (`#token`), servindo uma página
   estática que lê `location.hash` e envia o token em `POST`/header. Nesse caso
   o token nunca chega ao servidor no `GET` e não aparece no access log.

Adicionar uma verificação explícita (teste de configuração ou checklist de
revisão) de que o token não aparece no formato de log.

### H2 — CSP do plano bloqueia o próprio botão de conexão

**Evidência verificada**

- O plano define CSP `default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'`.
- O botão planejado usa `fetch(location.pathname + '/start', { method: 'POST' })`.

**Impacto**

Sem `connect-src 'self'`, o `fetch` é bloqueado pela CSP e o fluxo principal
não funciona em produção. O QR também pode ser afetado se houver qualquer
requisição de rede.

**Remediação obrigatória**

Incluir na CSP:

```text
connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'
```

Se o botão usar `<form method="post">` em vez de `fetch`, `form-action 'self'`
é obrigatório.

### H3 — Criar link com a conexão já `PAIRED`/`CONNECTED` produz um link inútil

**Evidência verificada**

- O plano define que `resolve` retorna `CONNECTED` quando a conexão está
  `PAIRED`/`CONNECTED` e marca o link como `USED`.
- O plano não define comportamento de `create` nesse estado.
- A tela `ConnectionPage.tsx` atual permite gerar QR mesmo com conexão ativa.

**Impacto**

Se o admin gerar um link enquanto o número já está conectado, o primeiro acesso
já retorna “conectado” e marca o link como `USED`; ele nunca serve para parear
outro número. Isso contradiz a expectativa de “enviar link para a pessoa
conectar” e deixa o comportamento ambíguo.

**Remediação obrigatória**

Escolher e documentar uma regra explícita:

- **Opção A (recomendada para MVP):** `create` retorna `409` quando a conexão
  está `PAIRED`/`CONNECTED`. A UI desabilita “Gerar link” e orienta a usar
  “Apagar conexão” antes de gerar o link.
- **Opção B:** permitir o link e definir que `POST /start` desconecta a sessão
  atual antes de iniciar o novo pareamento, com aviso explícito na UI.

Adicionar teste para o estado escolhido.

## 4. Achados Medium

### M1 — Assinatura de `list` não consegue calcular status efetivo

O plano diz que `list(now?)` calcula `PENDING + conexão PAIRED → USED`, mas a
assinatura não recebe o `ConnectionSnapshot`. Corrigir para
`list({ now, connection })` ou fazer o handler admin pós-processar. Atualizar
testes e a tarefa T6.

### M2 — Precedência de `resolve` indefinida entre estados

O plano diz “`USED` → 410, exceto se a conexão ainda estiver `PAIRED`”, mas não
define a ordem para `REVOKED` e `EXPIRED`. Um link revogado com conexão ativa
não pode exibir sucesso. Definir explicitamente:

1. `REVOKED` sempre vence.
2. `EXPIRED` sempre vence.
3. `USED` + conexão ativa → `CONNECTED`; sem conexão → `USED`.
4. `PENDING` + conexão ativa → marca `USED` e retorna `CONNECTED`.
5. Caso contrário, `VALID`.

### M3 — `Scan` na tabela `state` lê credenciais de autenticação

`listByPkPrefix` com `Scan` percorre a tabela inteira, que contém `AUTH/creds`
do Baileys. Embora o volume seja baixo, é evitável e expõe desnecessariamente
itens sensíveis ao processo de listagem.

Recomendação: modelar o item como `pk = CONNECT_LINK`, `sk = <createdAt>#<linkId>`
e usar `Query` por partição. Nesse caso, o lookup por token continua sendo
`GetItem(pk='CONNECT_LINK', sk=linkId)`. Se mantiver o `Scan`, documentar
explicitamente o risco e adicionar `ProjectionExpression`.

### M4 — Falta o helper de resposta HTML e o `Content-Type`

O plano fala em `render*Page` e `connectLinkHeaders`, mas não define como
retornar HTML com status `200`/`410` e `Content-Type: text/html`. O handler
atual `connection-qr.ts` tem um `htmlResult` local. Especificar um helper
equivalente em `connect-link.ts`/`link-page.ts`, com `isBase64Encoded: false`.

### M5 — Falha ao disparar o pairing deixa estado inconsistente

`POST /start` chama `markPairing()` e `pairing.trigger()`. Se o invoke falhar,
o status fica `PAIRING` sem QR até o stale timeout. Definir tratamento:
reverter para `UNPAIRED` (ou registrar e exibir erro), sem logar token.

### M6 — Limite de 60/min no `POST /start` é permissivo

O `POST /start` invoca a Lambda de pareamento (timeout 900s, 1024 MB). Mesmo
com o lock do worker, chamadas repetidas geram custo e ruído. Definir limite
mais restrito para `start` (por exemplo, 5–10/min por IP/token) e não
re-disparar quando o status já for `PAIRING`.

## 5. Achados Low

### L1 — Validar `linkId` na rota admin de revogação

`DELETE /admin/connection/links/{linkId}` deve validar `^[a-f0-9]{64}$` antes
de montar a chave, evitando valores arbitrários e mensagens de erro confusas.

### L2 — Documentação de segurança não está na lista de tarefas

Adicionar `docs/implementation-plan/06-security-and-risks.md` e um runbook
(`docs/runbooks/connection-links.md`) à tarefa T9, com o risco de link sem
vínculo de número e o procedimento de revogação.

### L3 — Efeito colateral de escrita no `GET`

`GET /connect/{token}` grava `USED`/`EXPIRED`. Definir o que acontece se a
escrita falhar (mostrar sucesso mesmo assim? logar?) e cobrir em teste.

### L4 — Cabeçalhos adicionais de segurança

Além de `no-store` e `no-referrer`, incluir `X-Frame-Options: DENY` e/ou
`frame-ancestors 'none'` para impedir embed do link.

## 6. Verificação de repositório

| Afirmação do plano                        | Resultado                                                |
| ----------------------------------------- | -------------------------------------------------------- |
| `connection-qr.ts` dispara pairing no GET | Verificado                                               |
| `ConnectionService` centraliza status/QR  | Verificado                                               |
| `StateRepository` não tem listagem        | Verificado                                               |
| `gone` e `HTTP_GONE` existem              | Verificado                                               |
| `parseJsonBody` existe                    | Verificado                                               |
| `accessLogging: true` com `$context.path` | Verificado — origem do H1                                |
| `MILLISECONDS_PER_HOUR` existe            | **Não existe**; o plano já prevê adicionar               |
| Implementações de `StateRepository`       | Apenas `DynamoStateRepository` e `MemoryStateRepository` |
| Rotas admin existentes                    | Verificadas em `serverless.yml`                          |
| `AuditAction` extensível                  | Verificado                                               |
| `ConnectionPage.tsx` e `API_BASE_URL`     | Verificados                                              |
| TTL da tabela `state`                     | Verificado em `serverless.yml` e `local/create-infra.ts` |
| `package:prod`                            | Existe em `package.json`                                 |

## 7. Cobertura de requisitos

| Requisito | Cobertura no plano | Observação                               |
| --------- | ------------------ | ---------------------------------------- |
| RF1–RF4   | Coberto            | OK                                       |
| RF5–RF9   | Parcial            | H3 e M2 afetam `PAIRED`/`USED`/`REVOKED` |
| RF10–RF12 | Coberto            | M1 afeta status efetivo                  |
| RNF1      | Coberto            | hash SHA-256                             |
| RNF2      | **Contradito**     | H1 (access log)                          |
| RNF3      | Parcial            | H2 (CSP) e L4                            |
| RNF4      | Parcial            | M6                                       |
| RNF5–RNF9 | Coberto            | OK                                       |

## 8. Correções obrigatórias antes de implementar

1. H1: eliminar o token dos access logs.
2. H2: corrigir a CSP (`connect-src 'self'`, `form-action 'self'`).
3. H3: decidir e implementar o comportamento com conexão já ativa.
4. M1: corrigir a assinatura de `list`.
5. M2: definir a ordem de precedência de `resolve`.
6. M3: preferir `Query` a `Scan` ou justificar/documentar.
7. M4: especificar o helper HTML e `Content-Type`.
8. M5: tratar falha do `pairing.trigger()`.
9. M6: restringir o `POST /start` e não re-disparar em `PAIRING`.
10. L1–L4: validação de `linkId`, docs de segurança, tratamento de escrita no GET e headers.

## 9. Recomendações não bloqueantes

- Adicionar teste de configuração que garanta ausência de token no formato de log.
- Adicionar aviso na UI de que o link substitui a conexão atual e deve ir apenas
  para pessoa de confiança.
- Considerar `expectedPhone` em uma fase futura.
- Adicionar um runbook com “revogar link”, “link expirado” e “conexão já ativa”.

## 10. Próximo passo

Re-revisar o plano 32 após as correções. A implementação não deve começar
enquanto H1, H2 e H3 estiverem abertos.
