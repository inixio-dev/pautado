import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    exclude: ['**/node_modules/**', 'apps/web/**'],
    globalSetup: ['./apps/api/test/global-setup.ts'],
    hookTimeout: 300_000,
    testTimeout: 30_000,
    coverage: {
      provider: 'v8',
      include: ['apps/api/src/**/*.ts', 'libs/*/src/**/*.ts'],
      exclude: ['**/*.spec.ts', '**/index.ts', 'apps/api/src/main.ts'],
      reporter: ['text', 'json-summary', 'html', 'lcov'],
      reportsDirectory: './coverage/e2e',
    },
  },
});
