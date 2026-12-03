# 06 — Segurança e riscos

## 1. Limites do produto

O uso do Baileys não é oficialmente suportado pelo WhatsApp. O projeto pode sofrer:

- banimento do número;
- restrição temporária;
- desconexão de dispositivos;
- mudanças unilaterais na API do WhatsApp Web;
- quebra de compatibilidade do Baileys.

Não é possível garantir funcionamento contínuo nem comportamento “100% humano”.

## 2. Ativos sensíveis

| Ativo                    | Risco                       |
| ------------------------ | --------------------------- |
| Credenciais Baileys      | acesso indevido ao WhatsApp |
| QR Code                  | pareamento por terceiros    |
| API keys                 | envio não autorizado        |
| JWT Cognito              | acesso ao admin             |
| Texto das mensagens      | exposição de PII            |
| Telefone do destinatário | exposição de PII            |
| DLQ                      | retenção de conteúdo        |

## 3. Controles

### Autenticação

- Cognito para admin.
- Grupo `admin` obrigatório.
- API keys para integrações.
- Hash SHA-256 das API keys.
- Token de QR em SSM.
- Comparações em tempo constante.

### Autorização

- Escopos por API key.
- IAM mínimo por Lambda.
- Sem acesso cruzado entre stages.
- Sem permissão de delete ampla no S3/DynamoDB.

### Dados

- DynamoDB criptografado em repouso.
- KMS CMK para auth state em produção; AWS-managed em dev/local.
- Conteúdo removido após envio.
- TTL em jobs, unread e QR.
- Nenhum conteúdo de mensagem em logs.
- Telefone mascarado no painel e nos logs.

### Rede

- API Gateway com throttling.
- Limites iniciais: 10 req/s e burst 20 para rotas públicas; 5 req/s e burst 10 para admin.
- WAF fora do escopo da primeira fase; se habilitado, usar managed rules.
- Endpoints admin não públicos sem Cognito.
- QR com token e TTL.
- CORS restrito ao domínio do Amplify.
- Cabeçalhos de segurança no Amplify: CSP, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`.

### Auditoria

- Ações admin em `audit` com ator, ação, alvo e timestamp.
- Retenção de 180 dias.
- Sem segredos, QR ou chave em texto puro.
- Revelação de texto registra `MESSAGE_REVEAL`.
- Consulta disponível no CloudWatch Logs Insights.

### Operação

- Alarmes no CloudWatch.
- DLQ monitorada.
- Logs estruturados.
- Runbooks de incidente.
- Alarme específico para fila presa quando o WhatsApp está sem pareamento.

## 4. Riscos

| Risco                                 | Severidade | Mitigação                                                                            |
| ------------------------------------- | ---------- | ------------------------------------------------------------------------------------ |
| Banimento do número                   | Crítico    | número dedicado, opt-in, baixo volume, ritmo humano                                  |
| Baileys quebrar                       | Alto       | versão fixa, testes de upgrade, provider isolado                                     |
| Auth state corrompido                 | Alto       | backup, criptografia, runbook de re-pareamento                                       |
| QR exposto                            | Alto       | token, TTL, no-store, sem logs                                                       |
| Link de conexão sem vínculo de número | Alto       | validade curta (1–168h), uso único, revogação dos anteriores, admin-only, rate limit |
| Token de link em access log           | Alto       | formato sem `$context.path`; `resourcePath` mantém o template                        |
| API key vazada                        | Alto       | hash, revogação, escopos, último uso                                                 |
| Envio duplicado                       | Médio      | FIFO, idempotência, `SENDING`/`UNKNOWN`                                              |
| Timeout do worker                     | Médio      | batch 3, timeout 900s, partial batch response                                        |
| Dois workers                          | Médio      | reserved concurrency 1 + lock                                                        |
| Fila crescendo                        | Baixo      | alarme de idade e volume                                                             |
| PII em logs                           | Alto       | logger sanitizado e revisão de código                                                |
| Fila presa sem pareamento             | Médio      | `maxReceiveCount: 20`, alarme e bloqueio no POST                                     |
| Admin action sem auditoria            | Alto       | tabela `audit` + logs obrigatórios                                                   |
| Token local vazando em prod           | Alto       | `AUTH_MODE=local` proibido fora do ambiente local                                    |
| Drift local/prod                      | Médio      | mesmas interfaces, testes de contrato e env matrix                                   |
| Amplify mal configurado               | Médio      | rewrite SPA, env por branch e smoke test                                             |
| Cognito mal configurado               | Alto       | grupo `ADMIN_MASTER`, sem auto-registro, teste 403                                   |
| DLQ peek interferindo no worker       | Baixo      | `VisibilityTimeout: 0`, limite 10, somente leitura                                   |
| Hot partition DynamoDB                | Baixo      | chaves distribuídas por `messageId`/`tokenHash`                                      |
| CVEs em devDependencies               | Médio      | `npm audit --omit=dev` = 0; upgrades exigem Serverless 4/Vitest 4                    |

## 5. Política de logs

Nunca logar:

- texto da mensagem;
- telefone completo;
- JID completo;
- QR;
- credenciais;
- tokens;
- API keys;
- conteúdo da DLQ.

Permitido:

- `messageId`;
- status;
- duração;
- código de erro;
- contadores;
- telefone mascarado.

Access logs do API Gateway:

- não incluir `$context.path` no formato, pois ele contém tokens de `/connect/{token}`;
- manter `$context.resourcePath`, que expõe apenas o template `/connect/{token}`;
- nunca logar o token do link em logs de aplicação ou auditoria.

## 6. Resposta a incidentes

### Número banido

1. Parar worker.
2. Revogar API keys se houver suspeita.
3. Avaliar novo número.
4. Registrar incidente no CHANGELOG ou runbook.

### Sessão inválida

1. Status `LOGGED_OUT`.
2. Abrir `/connection` no admin.
3. Gerar novo QR.
4. Validar envio de teste.

### DLQ crescendo

1. Ver mensagens no admin.
2. Identificar erro.
3. Corrigir causa.
4. Não há replay automático na primeira fase.
5. Reprocessar manualmente via API ou recriar o job.
6. Se o erro for permanente, marcar `FAILED` e registrar auditoria.

### Suspeita de vazamento de API key

1. Revogar a chave no admin.
2. Criar nova chave.
3. Atualizar o consumidor.
4. Auditar `lastUsedAt` e logs de auditoria.

### Fila presa sem pareamento

1. Verificar status no admin.
2. Gerar novo QR e parear.
3. Confirmar que o worker voltou a consumir.
4. Se a fila não drenar, verificar `LOCK#worker` e `LOCK#socket`.

### Admin comprometido

1. Desabilitar usuário no Cognito.
2. Revogar API keys criadas pelo usuário.
3. Auditar ações em `audit`.
4. Revisar conexão e QR.
5. Rotacionar `QR_ACCESS_TOKEN` se aplicável.
