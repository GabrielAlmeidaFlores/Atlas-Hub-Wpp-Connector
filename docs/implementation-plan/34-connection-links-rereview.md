# 34 — Re-revisão do plano 32 (links de conexão)

## 1. Escopo

- Plano revisado: `docs/implementation-plan/32-connection-links-plan.md` (Revisão 2).
- Revisão anterior: `docs/implementation-plan/33-connection-links-plan-review.md`.
- Repositório: `project/Atlas-Hub-Wpp-Connector`, branch `master`.
- Método: verificação estática do plano contra o código e a configuração; nenhuma alteração de aplicação foi feita.
- Limitação: os itens marcados como “condição” só podem ser confirmados em runtime/AWS.

## 2. Resultado

**APPROVED WITH CONDITIONS**

Os três achados bloqueantes (H1, H2, H3) foram corrigidos no plano. Os achados Medium e Low também foram endereçados. Restam apenas condições de verificação em runtime, que não bloqueiam o início da implementação.

## 3. Status dos achados

| ID                            | Status      | Evidência da correção                                                                                            |
| ----------------------------- | ----------- | ---------------------------------------------------------------------------------------------------------------- |
| H1 — token em access log      | **Fechado** | Plano remove `$context.path` do formato e mantém `$context.resourcePath`; adiciona verificação por `grep` em T10 |
| H2 — CSP bloqueia fetch       | **Fechado** | CSP inclui `connect-src 'self'`, `form-action 'self'`, `frame-ancestors 'none'`, `base-uri 'none'`               |
| H3 — link com conexão ativa   | **Fechado** | RF13 + `409` na criação; UI desabilita geração quando `PAIRED`/`CONNECTED`                                       |
| M1 — assinatura de `list`     | **Fechado** | `list({ now, connection })` em T3/T6                                                                             |
| M2 — precedência de `resolve` | **Fechado** | Ordem explícita na seção 6.2, com `REVOKED`/`EXPIRED` vencendo                                                   |
| M3 — `Scan` na state          | **Fechado** | `pk = CONNECT_LINK`, `sk = <linkId>`, `Query` via `listByPk`                                                     |
| M4 — resposta HTML            | **Fechado** | `htmlResult(event, status, html)` + `Content-Type` em T5                                                         |
| M5 — falha do pairing trigger | **Fechado** | `clearPairing()` + `503` + log sem token em T5                                                                   |
| M6 — rate limit do start      | **Fechado** | 60/min GET, 10/min start; sem re-disparo em `PAIRING`                                                            |
| L1 — validação de `linkId`    | **Fechado** | `CONNECT_LINK_ID_PATTERN` + `400` em T6                                                                          |
| L2 — docs de segurança        | **Fechado** | T9 inclui `06-security-and-risks.md` e runbook                                                                   |
| L3 — falha de escrita no GET  | **Fechado** | T5 define `warn` sem token e renderização terminal; próxima leitura repete                                       |
| L4 — headers adicionais       | **Fechado** | `X-Frame-Options: DENY` + `frame-ancestors 'none'`                                                               |

## 4. Verificação de consistência interna

- `create` com `PAIRED`/`CONNECTED` → `409`; `resolve` com `PAIRED`/`CONNECTED` → `CONNECTED`. Não há contradição: um link só pode ser criado quando não conectado.
- `resolve` com `REVOKED`/`EXPIRED` sempre vence, inclusive com conexão ativa. Coerente.
- `POST /start` com `PAIRING` não re-dispara; o `GET` mostra QR/espera. Coerente com o worker.
- `listByPk` por `pk = CONNECT_LINK` substitui o `Scan`; `GetItem` por `(CONNECT_LINK, linkId)` continua funcionando.
- O access log global deixa de ter `path`; `resourcePath` preserva o template. Trade-off aceito.
- A CSP cobre o `fetch` do botão e o SVG inline.
- O `linkPath` é composto com `API_BASE_URL` no admin; o `POST` do botão usa `location.pathname` com remoção de barra final.

## 5. Condições (não bloqueantes para iniciar)

1. **Access log em dev:** após o deploy, confirmar no CloudWatch que o formato não contém `path`/`cl_` e que `resourcePath` aparece como `/connect/{token}`.
2. **CSP em navegador real:** abrir o link em dev, inspecionar os headers e confirmar que o botão dispara o `POST` sem erro de CSP.
3. **Fluxo 409/503:** confirmar `409` ao criar link com conexão ativa e `503` quando a invocação do pairing falha (pode ser simulado em teste).

## 6. Achados residuais (não bloqueantes)

- **R1 (Low):** revogar um link `USED` muda o status para `REVOKED`; se a conexão continuar ativa, a página passa a retornar `410` em vez de sucesso. Comportamento aceitável, mas deve ser documentado no runbook.
- **R2 (Low):** `listByPk` limita a 50; se houver mais de 50 links históricos, a listagem não pagina. Como só existe um `PENDING` por vez, o impacto é apenas visual/histórico.
- **R3 (Low):** a remoção global de `path` reduz a observabilidade de rotas sem parâmetro; `resourcePath` continua suficiente para diagnóstico.
- **R4 (Low):** `create` com status `PAIRING` não retorna `409`; permite gerar link durante um pareamento em andamento. Pode ser endurecido depois.

## 7. Próximos passos recomendados

1. `implementation-impact-analysis` sobre a implementação planejada.
2. `implementation-standards-enforcement` para consolidar as regras de código/teste.
3. Implementação.
4. Cumprir as condições da seção 5 em dev antes de considerar pronto para prod.

## 8. Prontidão

**READY FOR IMPLEMENTATION**, condicionado às verificações de runtime da seção 5.
