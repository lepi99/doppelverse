import { defineConfig, configDefaults } from 'vitest/config';

// Rules tests need the Firebase emulators, so they run through `npm run test:rules`.
export default defineConfig({
  test: {
    exclude: [...configDefaults.exclude, 'tests/rules/**'],
  },
});
