import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vitest/config';

const SOURCE_ALIAS = fileURLToPath(new URL('./src', import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      '@': SOURCE_ALIAS,
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.integration.test.ts'],
    testTimeout: 30_000,
  },
});
