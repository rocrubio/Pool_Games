import { defineConfig } from 'vitest/config';

// The long simulated matches that compare the computer players. Not part of `npm run test`.
export default defineConfig({
  test: { include: ['tests/ladder/**/*.test.ts'], testTimeout: 900_000 },
});
