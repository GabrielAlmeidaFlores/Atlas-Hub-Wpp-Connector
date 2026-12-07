# 12 — Condições de aprovação e decisões

## Status

As recomendações deste documento foram aceitas em 2026-12-02.

| Condição            | Decisão aceita                     | Pendência operacional                |
| ------------------- | ---------------------------------- | ------------------------------------ |
| Cognito             | User Pool próprio + `ADMIN_MASTER` | Criar o pool na Fase 8               |
| Texto no admin      | Prévia + revelação auditada        | Implementar na Fase 7                |
| Número de teste     | Celular reserva + chip dedicado    | Alocar número/device antes da Fase 5 |
| Repositório/Amplify | GitHub + branches `main`/`develop` | Criar remote e app Amplify na Fase 8 |
| Baileys em produção | Piloto de 30 dias, 100 msg/dia     | Aprovação final antes do rollout     |

Este documento detalha as cinco condições. A estratégia está aprovada; as pendências operacionais acima são etapas de implementação, não decisões em aberto.

## 1. Cognito: User Pool próprio e grupo `ADMIN_MASTER`

### Contexto

O painel admin precisa de autenticação forte, isolada do restante do Atlas Hub, e o API Gateway precisa validar o token em todas as rotas administrativas.

### Opção A — User Pool próprio do conector (recomendada)

Criar um User Pool dedicado:

```text
atlas-hub-wpp-connector-admin-${stage}
```

Recursos:

| Recurso                   | Configuração                                     |
| ------------------------- | ------------------------------------------------ |
| User Pool                 | próprio do conector                              |
| App Client                | SPA, sem client secret                           |
| Grupo                     | `ADMIN_MASTER`                                   |
| Auto-registro             | desabilitado                                     |
| Usuários                  | criados por administrador                        |
| Token                     | ID token                                         |
| Validade do ID token      | 1 hora                                           |
| Validade do refresh token | 30 dias                                          |
| MFA                       | fora do escopo da fase 1                         |
| Recuperação de senha      | e-mail verificado                                |
| Domínio Cognito           | opcional; Amplify pode usar o domínio gerenciado |

Vantagens:

- isolamento de blast radius;
- grupo e política próprios;
- ciclo de vida independente do Atlas Hub;
- facilita separar dev/prod;
- evita colisão de grupos e permissões.

Desvantagens:

- mais um User Pool para operar;
- usuários precisam ser criados/gerenciados no conector;
- login separado do Atlas Hub.

### Opção B — Compartilhar o User Pool do Atlas Hub

Vantagens:

- um único login;
- reutiliza usuários existentes;
- menos recursos.

Desvantagens:

- qualquer mudança no pool do Atlas afeta o conector;
- grupos e permissões ficam acoplados;
- aumenta o blast radius;
- exige coordenação entre produtos;
- dificulta separar ambientes e auditoria.

### Decisão recomendada

**User Pool próprio com grupo `ADMIN_MASTER`.**

### O que precisa ser confirmado

1. Opção A ou B.
2. Nome final do User Pool.
3. Quem serão os administradores iniciais.
4. Se o login será por e-mail ou username.
5. Se MFA fica realmente fora da fase 1.
6. Se haverá domínio Cognito customizado.
7. Se o Atlas Hub precisará de SSO futuro.

### Impacto técnico

- `serverless.yml`: `AWS::Cognito::UserPool`, `UserPoolClient`, `UserPoolGroup`.
- `src/functions/api-authorizer.ts`: `aws-jwt-verify` com `tokenUse: 'id'`.
- `src/shared/http/auth.ts`: `requireCognito`, `requireAdminMaster`.
- `admin/src/lib/cognito.ts`: `userPoolId`, `userPoolClientId`, `region`.
- Variáveis: `COGNITO_USER_POOL_ID`, `COGNITO_CLIENT_ID`, `VITE_COGNITO_*`.

### Critérios de aceite

- Login admin funciona no Amplify.
- Token sem grupo `ADMIN_MASTER` recebe `403`.
- Token de API key não acessa rotas admin.
- Logout invalida a sessão local.
- Nenhum segredo no frontend.

## 2. Admin pode ver o texto das mensagens da fila/DLQ?

### Contexto

O admin precisa investigar mensagens presas, mas o texto pode conter PII, dados de negociação e informações sensíveis.

### Opção A — Texto completo visível para `ADMIN_MASTER`

- Simples de operar.
- Maior exposição de PII.
- Exige auditoria de visualização.
- Recomendado apenas com role restrita e sem exportação.

### Opção B — Prévia truncada + revelação explícita (recomendada)

- Lista mostra os primeiros 80 caracteres.
- Botão “Revelar” mostra o texto completo.
- Revelação gera auditoria `MESSAGE_REVEAL`.
- Telefone sempre mascarado.
- Exportação/download desabilitados.
- Logs nunca recebem o texto.

Vantagens:

- reduz exposição casual;
- permite investigação;
- cria trilha de auditoria;
- equilibra operação e privacidade.

### Opção C — Somente metadados

- Mais seguro.
- Não permite diagnosticar conteúdo.
- Pode inviabilizar suporte.

### Decisão recomendada

**Opção B: prévia truncada + revelação explícita, somente `ADMIN_MASTER`.**

### Regras de retenção

| Dado                                        | Retenção                                 |
| ------------------------------------------- | ---------------------------------------- |
| Texto em job `QUEUED`/`PROCESSING`/`FAILED` | até 30 dias                              |
| Texto em job `SENT`                         | removido após envio                      |
| Texto em DLQ                                | depende do job; se expirou, só metadados |
| Logs                                        | nunca contêm texto                       |
| Auditoria de revelação                      | 180 dias                                 |

### O que precisa ser confirmado

1. Texto completo, prévia ou somente metadados.
2. Quem pode revelar.
3. Se a revelação será auditada.
4. Se o telefone pode aparecer mascarado.
5. Se exportação/download será proibida.

### Impacto técnico

- `src/functions/admin-queue.ts`: junta job + metadados da DLQ.
- `src/functions/admin-jobs.ts`: retorna `textPreview`, não `text` por padrão.
- `src/functions/admin-jobs-reveal.ts` ou ação `POST /admin/jobs/{id}/reveal`.
- `admin/src/features/queue/*`: botão Revelar.
- `audit`: ação `MESSAGE_REVEAL`.
- Testes de autorização e de sanitização de logs.

### Critérios de aceite

- Usuário sem `ADMIN_MASTER` não acessa texto.
- Lista não expõe texto completo.
- Revelação gera auditoria.
- Logs não contêm texto.
- Telefone aparece mascarado.

## 3. Número de teste disponível

### Contexto

O Baileys pareia como um dispositivo vinculado. O celular principal precisa continuar ativo, com WhatsApp instalado e conexão à internet. Não é possível parear apenas com um número virtual sem um dispositivo apto.

### Requisitos mínimos

- Número dedicado ao projeto.
- Chip/eSIM ativo.
- Celular disponível para escanear o QR.
- WhatsApp instalado e conta ativa.
- Número não usado para atendimento crítico.
- Capacidade de deslogar e parear novamente.
- Acesso ao SMS/telefone para verificação.
- Número separado do produtivo.

### Opções

| Opção                           | Prós                               | Contras                                  |
| ------------------------------- | ---------------------------------- | ---------------------------------------- |
| Celular reserva + chip dedicado | Mais estável e próximo de produção | Custo de dispositivo/linha               |
| eSIM em celular reserva         | Sem chip físico                    | Depende de operadora compatível          |
| Número virtual                  | Prático                            | Pode falhar na verificação e no WhatsApp |
| Compartilhar número pessoal     | Sem custo                          | Alto risco de banimento e exposição      |

### Decisão recomendada

**Celular reserva + chip dedicado, separado do número de produção.**

### Checklist

- [ ] Número definido.
- [ ] Operadora e plano ativos.
- [ ] Celular reservado.
- [ ] WhatsApp instalado e atualizado.
- [ ] Conta sem histórico de banimento.
- [ ] Número não usado em outros bots.
- [ ] Responsável pelo dispositivo definido.
- [ ] Número de prod separado do número de teste.
- [ ] Destinatários de teste com opt-in.
- [ ] Procedimento de re-pareamento documentado.

### Critérios de aceite

- QR escaneado com sucesso.
- Mensagem de teste recebida.
- Sessão persiste no DynamoDB.
- Após logout, é possível parear novamente.
- Número de teste não é usado em produção.

## 4. Repositório remoto para Amplify Hosting

### Contexto

O Amplify Hosting precisa de um repositório Git remoto conectado. O projeto local ainda não tem commit nem remote.

### Opções

| Opção                | Recomendação                                  |
| -------------------- | --------------------------------------------- |
| GitHub               | Recomendado; mesmo padrão do Atlas Hub        |
| GitLab               | Suportado                                     |
| Bitbucket            | Suportado                                     |
| CodeCommit           | Suportado, mas menos integrado ao fluxo atual |
| Deploy manual de ZIP | Não recomendado                               |

### Estrutura recomendada

- Repositório separado: `atlas-hub-wpp-connector`.
- Branch `main` para produção.
- Branch `develop` ou `dev` para desenvolvimento.
- Pasta `admin/` com o frontend.
- `amplify.yml` na raiz.
- `package-lock.json` do admin commitado.
- Nenhum segredo no repositório.

### Amplify

- Um app Amplify com dois branches (`dev` e `main`) ou dois apps separados.
- Variáveis de ambiente por branch.
- Rewrite SPA para `index.html`.
- Node 22 no build.
- `npm ci` no `admin`.
- Artefato `admin/dist`.
- Callback URLs do Cognito por ambiente.
- CORS da API por ambiente.

### Checklist

- [ ] Provedor definido (GitHub recomendado).
- [ ] Organização/conta definida.
- [ ] Nome do repositório definido.
- [ ] Visibilidade definida.
- [ ] Branch principal definida.
- [ ] Estratégia dev/prod definida.
- [ ] Primeiro commit autorizado.
- [ ] Remote configurado.
- [ ] App Amplify criado.
- [ ] Variáveis configuradas.
- [ ] Rewrite SPA configurado.
- [ ] Domínio definido.
- [ ] Responsável por aprovar deploy definido.

### O que precisa ser confirmado

1. GitHub, GitLab, Bitbucket ou CodeCommit.
2. Organização e nome do repositório.
3. Repositório público ou privado.
4. Branch de dev e de prod.
5. Um app Amplify ou dois.
6. Domínio customizado.
7. Quem pode fazer push e deploy.

### Critérios de aceite

- Build do Amplify passa.
- Rotas profundas funcionam.
- Login Cognito funciona no domínio do Amplify.
- Variáveis de dev e prod não se misturam.

## 5. Aprovação para usar Baileys em produção

### Contexto

Baileys é uma biblioteca não oficial. O uso em produção envolve risco de banimento, mudanças unilaterais e ausência de SLA. A aprovação é uma decisão de negócio e risco, não apenas técnica.

### O que a aprovação significa

- O risco de banimento foi aceito formalmente.
- Existe um responsável pelo risco.
- O volume e o tipo de uso são limitados.
- Há monitoramento e rollback.
- Há plano de migração para a API oficial.
- O número é dedicado.
- Os destinatários deram opt-in.

### Opções

| Opção                  | Descrição                                                         | Recomendação                    |
| ---------------------- | ----------------------------------------------------------------- | ------------------------------- |
| A — somente dev        | Baileys só em desenvolvimento                                     | Seguro, mas não valida produção |
| B — piloto em produção | Número dedicado, volume baixo, monitoramento e revisão em 30 dias | **Recomendado**                 |
| C — produção ampla     | Sem limites e sem revisão                                         | Não recomendado                 |

### Condições recomendadas para o piloto

- Número dedicado e separado do teste.
- Somente texto.
- Opt-in comprovado.
- Limite inicial: até 100 mensagens/dia.
- Cooldown de 90–110s.
- Monitoramento de DLQ, fila e banimento.
- Runbooks prontos.
- Rollback para atendimento manual.
- Abstração de provider para migrar para a API oficial.
- Revisão em 30 dias.
- Registro em ADR e CHANGELOG.

### Responsáveis

| Papel               | Responsabilidade                      |
| ------------------- | ------------------------------------- |
| Negócio             | aceitar o risco e definir volume      |
| Tecnologia          | operar, monitorar e corrigir          |
| Segurança           | revisar PII, acessos e auditoria      |
| Jurídico/compliance | avaliar termos e opt-in, se aplicável |

### O que precisa ser confirmado

1. Piloto ou produção ampla.
2. Limite diário de mensagens.
3. Responsável pelo risco.
4. Data da revisão.
5. Plano de fallback.
6. Se a API oficial será obrigatória no futuro.
7. Se o número de produção já existe.

### Critérios de aceite

- Aprovação registrada.
- Número dedicado pareado.
- Volume limitado.
- Alarmes ativos.
- Runbooks publicados.
- Revisão agendada.

## 6. Quadro consolidado

| Condição            | Recomendação                       | Precisa confirmar           |
| ------------------- | ---------------------------------- | --------------------------- |
| Cognito             | User Pool próprio + `ADMIN_MASTER` | A/B, admins iniciais, MFA   |
| Texto no admin      | Prévia + revelar com auditoria     | Nível de exposição e roles  |
| Número de teste     | Celular reserva + chip dedicado    | Número, device, responsável |
| Repositório/Amplify | GitHub + branches dev/main         | Provider, repo, domínio     |
| Baileys em prod     | Piloto 30 dias, 100 msg/dia        | Risco, volume, fallback     |

## 7. Próximo passo

Responder às cinco confirmações com as opções acima. Com isso, o plano passa de **APPROVED WITH CONDITIONS** para **READY FOR IMPLEMENTATION** e a Fase 1 pode começar.
