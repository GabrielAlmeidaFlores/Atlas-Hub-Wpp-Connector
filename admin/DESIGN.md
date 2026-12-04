# Admin UI — padrões e componentes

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
| `Modal`               | Diálogos                                              |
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
- Loading usa `Skeleton`/`SkeletonPage`.
- Erros usam `Alert tone="error"`.
- Listas usam `Card`/`DataTable`/`EmptyState`.
- Ações destrutivas usam `Button variant="danger"` ou `IconButton` com cor de perigo.
- Ações em lote ou filtros usam `Select`/`SegmentedControl`.

## Comandos

```bash
npm run format
npm run lint
npm run build
npm test
```
