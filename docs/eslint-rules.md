# Regras ESLint customizadas

O plugin local fica em `eslint-rules/index.mjs` e é carregado por `eslint.config.mjs` como `atlas`.

As cinco regras são erros e bloqueiam o pipeline de qualidade.

## `atlas/no-magic-numbers`

Bloqueia números literais fora de constantes nomeadas.

Permitido:

- números em initializer de `const`;
- `0` e `1`;
- números em posições de tipo (`TSLiteralType`).

Incorreto:

```ts
if (attempts > 3) {
  retry();
}
```

Correto:

```ts
const MAX_ATTEMPTS = 3;
const hasExceededLimit = attempts > MAX_ATTEMPTS;
if (hasExceededLimit) {
  retry();
}
```

## `atlas/no-magic-strings`

Bloqueia strings literais fora de constantes nomeadas.

Permitido:

- strings em initializer de `const`;
- fontes de `import` e `export`;
- chaves de objetos e propriedades de acesso computado;
- tipos literais.

Incorreto:

```ts
if (status === 'ACTIVE') {
  activate();
}
```

Correto:

```ts
const STATUS_ACTIVE = 'ACTIVE';
const isActive = status === STATUS_ACTIVE;
if (isActive) {
  activate();
}
```

## `atlas/require-named-conditions`

Exige que comparações, expressões lógicas e negações fiquem armazenadas em variáveis booleanas nomeadas.

A regra cobre:

- `BinaryExpression` com operadores de comparação;
- `LogicalExpression` com `&&` e `||`;
- `UnaryExpression` com `!`;
- testes de `if`, `while`, `do/while`, `for` e ternários.

Incorreto:

```ts
if (user.role === 'ADMIN' && user.active) {
  grantAccess();
}
```

Correto:

```ts
const isAdmin = user.role === ROLE_ADMIN;
const isActive = user.active;
const canGrantAccess = isAdmin && isActive;
if (canGrantAccess) {
  grantAccess();
}
```

## `atlas/no-inline-function-arguments`

Exige que funções passadas como argumento sejam atribuídas a variáveis nomeadas antes da chamada.

Incorreto:

```ts
const names = users.map((user) => user.name);
```

Correto:

```ts
const selectName = (user: User): string => user.name;
const names = users.map(selectName);
```

## `atlas/no-relative-imports`

Bloqueia imports e exports relativos (`./` e `../`) e exige o alias `@/...` apontando para `src/`.

Incorreto:

```ts
import { ok } from '../shared/http/response';
import { healthPayload } from './health';
```

Correto:

```ts
import { ok } from '@/shared/http/response';
import { healthPayload } from '@/functions/health';
```

A regra cobre `ImportDeclaration`, exports, `import()` dinâmico e `require()`.

## Exceções

`src/**/*.test.ts` e arquivos de configuração desativam as regras de magic numbers, magic strings, condições nomeadas e funções inline para manter testes e setup legíveis.

A regra `atlas/no-relative-imports` vale para todo o código em `src/`, inclusive testes.

O código de produção não deve usar `eslint-disable` para essas regras. Casos realmente excepcionais exigem justificativa no PR.
