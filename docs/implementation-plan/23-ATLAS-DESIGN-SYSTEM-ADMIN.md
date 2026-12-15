# 23 — Admin com design system do Atlas

## 1. Objetivo

Alinhar o painel administrativo do conector à identidade visual e aos componentes do projeto Atlas Hub.

## 2. Fonte

Design system copiado do frontend Atlas em:

`project/Atlas-Hub-V2/frontend`

Referências principais:

- `src/styles/globals.css`;
- `tailwind.config.ts`;
- `src/components/ui/*`;
- `src/components/shared/logo`;
- `src/features/auth/auth-shell.tsx`;
- `src/app/layouts/admin-layout.tsx`.

## 3. O que foi portado

### 3.1 Tokens e estilos

- paleta navy/gold;
- tokens `background`, `foreground`, `card`, `muted`, `border`, `status-*`;
- raios 4/6/8/9999 no chrome de produto (decisão revisada em 2026-12-15; ver plano 60);
- classes `.field`, `.btn-*`, `.card`, `.badge`, `.nav-item`, `.table-*`, `.page-*`, `.alert-*`, `.empty-state`;
- fonte Roboto e Montserrat carregadas no `index.html`.

### 3.2 Componentes

- `PageHeader`;
- `StatCard`;
- `DataTable`;
- `EmptyState`;
- `Modal`;
- `Select`;
- `ConfirmDialog`;
- `ToastProvider`;
- `Tooltip` e `HelpHint`;
- `Skeleton` e `Spinner`;
- `Logo`.

### 3.3 Shell

- sidebar branca com logo Atlas;
- navegação com ícones e item ativo;
- header com breadcrumb simples;
- rodapé com usuário e ação de sair;
- menu mobile com overlay.

### 3.4 Login

- `AuthShell` do Atlas com banner, logo, badges e card de acesso;
- modo local com aviso e botão único;
- modo Cognito com campos de e-mail e senha.

### 3.5 Páginas

| Página    | Componentes                                                            |
| --------- | ---------------------------------------------------------------------- |
| Dashboard | `PageHeader`, `StatCard`, cards de atalho                              |
| Conexão   | `PageHeader`, `StatCard`, `EmptyState`, `ConfirmDialog`, `Toast`       |
| Fila      | `PageHeader`, `StatCard`, `DataTable`                                  |
| DLQ       | `PageHeader`, `StatCard`, `DataTable`                                  |
| Jobs      | `PageHeader`, `Select`, `EmptyState`, badges e ações                   |
| API keys  | `PageHeader`, `DataTable`, `Modal`, `Select`, `ConfirmDialog`, `Toast` |

### 3.6 Assets

Copiados para `admin/public`:

- `atlas-logo.png`;
- `atlas-icon.png`;
- `banner-login.png`;
- `favicon.png`;
- `favicon-32x32.png`.

## 4. Dependências adicionadas

- `@radix-ui/react-dialog`;
- `@radix-ui/react-select`;
- `@radix-ui/react-tooltip`;
- `clsx`;
- `lucide-react`;
- `tailwind-merge`;
- `zustand`.

## 5. Validação

| Validação                     | Resultado          |
| ----------------------------- | ------------------ |
| `admin: npm run lint`         | 0 erros            |
| `admin: npm run build`        | Passou             |
| `admin: npm test`             | 2 testes passando  |
| `admin: npm audit --omit=dev` | 0 vulnerabilidades |
| Login local no navegador      | OK                 |
| Dashboard                     | OK                 |
| Conexão                       | OK                 |
| Fila                          | OK                 |
| DLQ                           | OK                 |
| Jobs                          | OK                 |
| API keys: criar               | OK                 |
| API keys: revogar             | OK                 |
| Toast de sucesso              | OK                 |
| Layout mobile 390px           | OK                 |

Screenshots de validação gerados fora do repositório, em `.playwright-mcp` do workspace.

## 6. Preservado

- autenticação Cognito/local;
- cliente HTTP e contratos da API;
- rotas e fluxos existentes;
- testes do cliente HTTP;
- configuração de Amplify.

## 7. Pendências

- Deploy do admin no Amplify.
- Validação visual em ambiente AWS.
- Padronização futura de eventuais novas telas usando os mesmos componentes.

## 8. Riscos

- O `globals.css` do Atlas inclui utilitários de landing não usados no admin; não afetam o bundle de forma relevante.
- Componentes copiados precisam ser mantidos em sincronia manual com o Atlas.
- A fonte depende do Google Fonts em runtime.
