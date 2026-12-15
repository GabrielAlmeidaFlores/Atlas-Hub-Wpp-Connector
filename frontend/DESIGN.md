# Admin UI — padrões e componentes

## Tokens e movimento

- Fonte de produto: Roboto; Montserrat apenas decorativo quando usado.
- Raios: `sm=4px` (checkbox/opções/código inline), `md=6px` (badges/menus/blocos de código), `default=8px` (cards/inputs/modais), `full=9999px` (avatar/dot/pill/trilho).
- Cores: navy `#1B2B5E`, gold `#C49020`, tokens `status-*`; hex apenas em tokens/gradientes de marca documentados.
- Alturas: `sm` 36px, `md` 44px, `lg` 48px; sombras `shadow-sm`, `shadow-card`, `shadow-modal`.
- Movimento: controles 150ms; modais/overlays 200ms entrada / 150ms saída; popovers/selects 160ms/120ms; `.animate-in` 220ms; progresso 300ms; respeitar `prefers-reduced-motion`.
- Labels de formulário em caixa normal; exceções visuais: `MetricTile` é específica do WPP; `WorkerHealthChecks` usa linhas tokenizadas.

## Princípios

- Toda tela usa os componentes de `src/components/ui`.
- Não usar `<button>`, `<input>`, `<select>` ou `<textarea>` crus em páginas.
- Não repetir classes de `badge`, `card`, `alert` ou `form-group` em páginas.
- A composição fica nas páginas; o visual e o comportamento ficam nos componentes.
- Acessibilidade: labels associados, `aria-label` em ícones, `aria-pressed` em toggles.

## Componentes

| Componente            | Uso                                                   |
| --------------------- | ----------------------------------------------------- |
| `Button`              | Ações e links com aparência de botão (`buttonStyles`) |
| `IconButton`          | Ações somente com ícone; exige `label`                |
| `Field`               | Label, hint e erro de formulário                      |
| `Input` / `Textarea`  | Controles de texto                                    |
| `Checkbox`            | Checkbox com label                                    |
| `Select`              | Select acessível (Radix)                              |
| `Badge`               | Status e metadados (`tone`)                           |
| `Card` / `CardHeader` | Seções e blocos de conteúdo                           |
| `Alert`               | Mensagens de erro, aviso, info e sucesso              |
| `SegmentedControl`    | Alternância entre modos                               |
| `ToggleChip`          | Seleção múltipla compacta (ex.: dias da semana)       |
| `Modal`               | Diálogos (`size` sm…5xl, corpo rolável, `IconButton`)  |
| `MetricTile`          | Métricas compactas dos painéis de worker/fila/DLQ     |
| `CodeBlock` / `CodeInline` | Blocos de código/JSON e tokens inline            |
| `DetailList` / `DetailRow` | Pares label/valor de detalhes                     |
| `DataTable`           | Tabelas                                               |
| `EmptyState`          | Estado vazio                                          |
| `StatCard`            | Indicadores                                           |
| `Spinner`             | Carregamento                                          |
| `Skeleton`            | Placeholders                                          |

## Button

```tsx
<Button variant="primary" size="sm" isLoading={isSaving}>
  Salvar
</Button>
```

Variantes: `primary`, `secondary`, `outline`, `ghost`, `danger`, `success`, `navy`, `gold`, `link`.

Tamanhos: `sm`, `md`, `lg`, `icon`.

Para links com aparência de botão:

```tsx
<Link to="/connection" className={buttonStyles({ variant: 'outline', size: 'sm' })}>
  Gerenciar conexão
</Link>
```

## Formulários

```tsx
<Field label="Nome" htmlFor="name" required error={errors.name}>
  <Input id="name" value={value} onChange={onChange} />
</Field>
```

- `Field` cuida de label, hint e erro.
- `Input`/`Textarea` já aplicam a classe `field`.
- `Select` recebe `options: { value, label }[]`.
- Estados de erro usam `invalid` ou `Field error`.

## Badges

```tsx
<Badge tone="success">Ativo</Badge>
```

Tons: `neutral`, `success`, `warning`, `danger`, `info`, `navy`, `gold`.

## Cards e seções

```tsx
<Card className="p-6">
  <CardHeader title="Conexão" icon={QrCode} description="..." action={<Badge>...</Badge>} />
</Card>
```

## Alertas

```tsx
<Alert tone="warning" title="Atenção">
  ...
</Alert>
```

## Regras de página

- Toda página começa com `PageHeader`.
- Conteúdo principal usa `page-content`.
- Loading usa `Skeleton`/`SkeletonStatCard`/`SkeletonStats`/`SkeletonTable` compostos para espelhar o layout da página.
- Erros usam `Alert tone="error"`.
- Listas usam `Card`/`DataTable`/`EmptyState`.
- Ações destrutivas usam `Button variant="danger"` ou `IconButton` com cor de perigo.
- Ações em lote ou filtros usam `Select`/`SegmentedControl`.

## Loading e skeletons

- O skeleton deve reproduzir o layout final: mesmas colunas, quantidade de cards, quantidade de linhas, altura dos componentes e posição do header.
- Não usar um skeleton genérico de “KPI + tabela” em páginas de lista, detalhe, dashboard ou cards quando a estrutura final for diferente.
- Trocar apenas o conteúdo; manter o header real (ou um skeleton de header idêntico) para evitar salto de layout.
- KPIs usam `SkeletonStatCard`/`SkeletonStats` com os mesmos flags do `StatCard` (`withIcon`, `withSublabel`).
- Tabelas usam `SkeletonTable` com o mesmo número de colunas, `minWidth` e footer do `DataTable`.
- Páginas com múltiplas seções devem reproduzir a quantidade de blocos e o grid real.
- Evitar spinner genérico em telas cujo conteúdo tem grid conhecido.
- Validar loading e conteúdo carregado no navegador, comparando as alturas e a posição dos blocos.

## Comandos

```bash
npm run format
npm run lint
npm run build
npm test
```
