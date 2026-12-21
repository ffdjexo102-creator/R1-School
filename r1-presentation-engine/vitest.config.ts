import { defineConfig } from 'vitest/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(rootDir, '..');

export default defineConfig({
  test: {
    environment: 'node',
    include: [
      'r1-presentation-engine/packages/**/*.test.ts',
      'r1-presentation-engine/apps/**/*.test.ts',
      'r1-presentation-engine/tests/**/*.test.ts',
    ],
    exclude: ['**/node_modules/**', '**/dist/**'],
    testTimeout: 120000,
    hookTimeout: 120000,
  },
  resolve: {
    alias: {
      '@': path.join(repoRoot, 'src'),
      '@r1/contracts': path.join(rootDir, 'packages/contracts/src/index.ts'),
      '@r1/security/svg-sanitizer': path.join(rootDir, 'packages/security/src/svg-sanitizer.ts'),
      '@r1/security/csp': path.join(rootDir, 'packages/security/src/csp.ts'),
      '@r1/security/zip-guard': path.join(rootDir, 'packages/security/src/zip-guard.ts'),
      '@r1/security/trusted-keys': path.join(rootDir, 'packages/security/src/trusted-keys.ts'),
      '@r1/security/publisher-signing': path.join(rootDir, 'packages/security/src/publisher-signing.ts'),
      '@r1/security': path.join(rootDir, 'packages/security/src/index.ts'),
      '@r1/packager/migrator': path.join(rootDir, 'packages/packager/src/migrator.ts'),
      '@r1/packager/signer': path.join(rootDir, 'packages/packager/src/signer.ts'),
      '@r1/packager': path.join(rootDir, 'packages/packager/src/index.ts'),
      '@r1/player': path.join(rootDir, 'packages/player/src/index.ts'),
      '@r1/resilience': path.join(rootDir, 'packages/resilience/src/index.ts'),
      '@r1/assets': path.join(rootDir, 'packages/assets/src/index.ts'),
      '@r1/validator': path.join(rootDir, 'packages/validator/src/index.ts'),
      '@r1/ai-core': path.join(rootDir, 'packages/ai-core/src/index.ts'),
      '@r1/web-play': path.join(rootDir, 'apps/web-play/src/index.ts'),
      '@r1/desktop-bridge': path.join(rootDir, 'apps/desktop-bridge/src/index.ts'),
      '@r1/hyperframes-adapter': path.join(rootDir, 'packages/extensions/hyperframes-adapter/src/index.ts'),
    },
  },
});
