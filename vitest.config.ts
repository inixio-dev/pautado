import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.spec.ts'],
    coverage: {
      provider: 'v8',
      include: ['apps/*/src/**/*.ts', 'libs/*/src/**/*.ts'],
      exclude: ['**/*.spec.ts', '**/index.ts', 'apps/*/src/main.ts'],
      reporter: ['text', 'json-summary', 'html', 'lcov'],
      reportsDirectory: './coverage/unit',
    },
  },
});
