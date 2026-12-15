import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.spec.ts'],
    exclude: ['**/node_modules/**', 'apps/web/**', 'e2e/**'],
    coverage: {
      provider: 'v8',
      include: ['apps/api/src/**/*.ts', 'libs/*/src/**/*.ts'],
      exclude: ['**/*.spec.ts', '**/index.ts', 'apps/api/src/main.ts'],
      reporter: ['text', 'json-summary', 'html', 'lcov'],
      reportsDirectory: './coverage/unit',
    },
  },
});
