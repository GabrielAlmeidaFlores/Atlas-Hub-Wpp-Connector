import { describe, it } from 'vitest';
import { RuleTester } from 'eslint';
import parser from '@typescript-eslint/parser';
import rule from './require-action-button-loading.js';

RuleTester.describe = describe;
RuleTester.it = it;

const ruleTester = new RuleTester({
  languageOptions: {
    parser,
    parserOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      ecmaFeatures: { jsx: true },
    },
  },
});

ruleTester.run('require-action-button-loading', rule, {
  valid: [
    {
      code: `async function save() {}\nconst view = <Button onClick={() => void save()} isLoading />;`,
    },
    {
      code: `const view = <Button onClick={() => setOpen(true)} />;`,
    },
    {
      code: `const view = <Button onClick={onClose} />;`,
    },
    {
      code: `const view = <Button type="submit" isLoading />;`,
    },
  ],
  invalid: [
    {
      code: `async function save() {}\nconst view = <Button onClick={() => void save()} />;`,
      errors: [{ messageId: 'missingLoading' }],
    },
    {
      code: `const view = <Button onClick={async () => { await save(); }} />;`,
      errors: [{ messageId: 'missingLoading' }],
    },
    {
      code: `const save = useCallback(async () => {}, []);\nconst view = <Button onClick={() => void save()} />;`,
      errors: [{ messageId: 'missingLoading' }],
    },
    {
      code: `const view = <Button type="submit" />;`,
      errors: [{ messageId: 'missingLoading' }],
    },
    {
      code: `async function save() {}\nconst view = <IconButton label="x" onClick={() => void save()} />;`,
      errors: [{ messageId: 'missingLoading' }],
    },
    {
      code: `async function save() {}\nconst view = <NavButton onClick={() => void save()} />;`,
      errors: [{ messageId: 'missingLoading' }],
    },
    {
      code: `const view = <Button onClick={() => { void navigator.clipboard.writeText('x'); }} />;`,
      errors: [{ messageId: 'missingLoading' }],
    },
  ],
});
