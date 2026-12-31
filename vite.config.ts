import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: '/Pool_Games/',
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
  worker: { format: 'es' },
  test: { include: ['tests/unit/**/*.test.ts'], testTimeout: 60_000 },
});
