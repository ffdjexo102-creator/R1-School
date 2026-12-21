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
      '@r1/contracts': path.resolve(__dirname, 'r1-presentation-engine/packages/contracts/src/index.ts'),
      '@r1/security/svg-sanitizer': path.resolve(__dirname, 'r1-presentation-engine/packages/security/src/svg-sanitizer.ts'),
      '@r1/security/csp': path.resolve(__dirname, 'r1-presentation-engine/packages/security/src/csp.ts'),
      '@r1/security/zip-guard': path.resolve(__dirname, 'r1-presentation-engine/packages/security/src/zip-guard.ts'),
      '@r1/security': path.resolve(__dirname, 'r1-presentation-engine/packages/security/src/index.ts'),
      '@r1/packager/migrator': path.resolve(__dirname, 'r1-presentation-engine/packages/packager/src/migrator.ts'),
      '@r1/packager': path.resolve(__dirname, 'r1-presentation-engine/packages/packager/src/index.ts'),
      '@r1/player': path.resolve(__dirname, 'r1-presentation-engine/packages/player/src/index.ts'),
      '@r1/web-play': path.resolve(__dirname, 'r1-presentation-engine/apps/web-play/src/index.ts'),
    },
  },
});