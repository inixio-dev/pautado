import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    globalSetup: ['./apps/api/test/global-setup.ts'],
    hookTimeout: 300_000,
    testTimeout: 30_000,
  },
});
