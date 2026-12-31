import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
        setupFiles: ['tests/unit/setup-classic-vm.mjs'],
    globals: true,
    environment: 'node',
    include: [
      'app/**/*.test.{js,ts,mjs}',
      'tests/**/*.test.{js,ts,mjs}',
    ],
    coverage: {
      provider: 'v8',
      include: [
        'app/server.js',
        'app/lib/finance-calcs.mjs',
        'app/lib/finance-core.js',
        'app/lib/finance-parsing.js',
        'app/lib/finance-platforms.js',
        'app/lib/aggregates.mjs',
        'app/lib/net-worth-history.mjs',
        'app/lib/local-backup.js',
      ],
      exclude: [
        'app/app.js',
        'node_modules/**',
        '**/*.test.*',
        '**/*.spec.*',
        'dist/**',
      ],
      reporter: ['text', 'json', 'html'],
      thresholds: {
        statements: 80,
        branches: 70,
        functions: 80,
        lines: 80,
      },
    },
  },
});