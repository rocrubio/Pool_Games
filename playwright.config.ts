import { defineConfig } from '@playwright/test';

const PEER_PORT = '9017';

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  // Software rendering takes its time: a screen can be several pictures away.
  expect: { timeout: 60_000 },
  workers: 1,
  forbidOnly: !!process.env.CI,
  use: {
    baseURL: 'http://localhost:4173/Pool_Games/',
    viewport: { width: 1280, height: 720 },
    launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
  },
  // The tests bring their own connection broker, so this build is kept apart from dist/.
  webServer: [
    {
      command: `npx vite build --outDir dist-e2e && npx vite preview --outDir dist-e2e --port 4173 --strictPort`,
      env: { VITE_PEER_PORT: PEER_PORT },
      url: 'http://localhost:4173/Pool_Games/',
      reuseExistingServer: !process.env.CI,
    },
    {
      command: `npx peerjs --host 127.0.0.1 --port ${PEER_PORT}`,
      url: `http://127.0.0.1:${PEER_PORT}/`,
      reuseExistingServer: !process.env.CI,
    },
  ],
});
