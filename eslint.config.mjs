import nextVitals from 'eslint-config-next/core-web-vitals';

// eslint-plugin-react-hooks v7 adds React Compiler rules. These flag
// pre-existing patterns across the app and are being migrated incrementally;
// keep them visible without turning them into build blockers. Security and
// correctness rules remain errors.
const reactHookMigrationWarnings = {
  'react-hooks/set-state-in-effect': 'warn',
  'react-hooks/purity': 'warn',
  'react-hooks/immutability': 'warn',
  'react-hooks/preserve-manual-memoization': 'warn',
  'react-hooks/refs': 'warn',
  'react-hooks/use-memo': 'warn',
};

const nextConfig = nextVitals.map((entry) =>
  entry.plugins?.['react-hooks']
    ? { ...entry, rules: { ...entry.rules, ...reactHookMigrationWarnings } }
    : entry,
);

export default [
  ...nextConfig,
  {
    ignores: [
      '.next/**',
      '.next-dev/**',
      '.open-next/**',
      '.wrangler/**',
      '.desktop-build/**',
      '.desktop-dist/**',
      '.tmp/**',
      '.agent/**',
      '.claude/**',
      'node_modules/**',
      'mobile/**',
      'public/**',
      'qa-shots/**',
      'screenshots/**',
      'logs/**',
      'R1 School/**',
      '_hermes_context_extraction/**',
      '_parallel-scaffold-archive/**',
      'supabase/functions/**',
      '*.tmp.mjs',
    ],
  },
  {
    rules: {
      '@next/next/no-img-element': 'warn',
      'react/no-unescaped-entities': 'off',
    },
  },
  {
    files: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
    rules: {
      '@typescript-eslint/no-explicit-any': 'off',
    },
  },
];
