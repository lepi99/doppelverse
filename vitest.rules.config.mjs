import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/rules/**/*.test.js'],
    fileParallelism: false,
    testTimeout: 20000,
  },
});
