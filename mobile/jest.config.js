/**
 * Jest configuration.
 *
 * `jest-expo` provides the React Native / Expo transform, module and asset
 * mocks. The only addition is the `@/*` path alias, which mirrors the Metro
 * resolver configured in tsconfig.json / babel so tests import modules exactly
 * as the app does.
 */

module.exports = {
  preset: 'jest-expo',
  setupFilesAfterEnv: ['<rootDir>/jest.setup.ts'],
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/src/$1',
  },
  testMatch: ['**/__tests__/**/*.test.ts', '**/__tests__/**/*.test.tsx'],
  collectCoverageFrom: ['src/**/*.{ts,tsx}', '!src/app/**', '!src/**/*.d.ts'],
};