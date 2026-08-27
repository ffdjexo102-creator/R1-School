import { defineConfig } from 'vitest/config';
import path from 'node:path';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.{ts,tsx}'],
    exclude: ['src/features/studio/_legacy/**', 'node_modules/**'],
    testTimeout: 30000,
    hookTimeout: 30000,
  },
  esbuild: {
    jsx: 'automatic',
  },
  oxc: {
    jsx: 'automatic',
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
  },
});