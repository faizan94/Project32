import { defineConfig } from 'vitest/config';

// Most time goes to starting git. More workers make each test slower and the whole run no faster.
export default defineConfig({
  test: { include: ['packages/*/src/**/*.test.ts'], maxWorkers: 4, testTimeout: 40_000 },
});
