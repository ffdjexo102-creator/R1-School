import { defineConfig } from 'vitest/config';
import path from 'node:path';

// Unit tests for the Expo app's pure logic (API client, state reducers,
// validation, i18n/RTL, SSE parsing). Scoped to this package so it can never
// pick up or affect the web app's vitest project, which is limited to
// `src/**/*.test.{ts,tsx}` by the repository-root config.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    exclude: ['node_modules/**', 'dist/**'],
    testTimeout: 20000,
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
  },
});