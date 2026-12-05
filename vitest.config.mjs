import { defineConfig, configDefaults } from 'vitest/config';

// Rules tests need the Firebase emulators, so they run through `npm run test:rules`.
// Component tests (*.ui.test.jsx) run in jsdom; everything else stays in the faster node environment.
export default defineConfig({
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          environment: 'node',
          exclude: [...configDefaults.exclude, 'tests/rules/**', '**/*.ui.test.jsx'],
        },
      },
      {
        extends: true,
        test: {
          name: 'ui',
          environment: 'jsdom',
          include: ['src/**/*.ui.test.jsx'],
          setupFiles: ['tests/ui/setup.js'],
          testTimeout: 20000,
        },
      },
    ],
  },
});
