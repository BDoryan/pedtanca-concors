import { defineConfig } from '@playwright/test'

const WEB_PORT = 4173

export default defineConfig({
  timeout: 120_000,
  workers: 1,
  reporter: [['list']],
  use: { trace: 'retain-on-failure' },
  projects: [
    // Application de bureau : `npm run build` d'abord.
    { name: 'electron', testDir: 'tests/e2e' },
    // Version web : `npm run build:web` d'abord.
    {
      name: 'web',
      testDir: 'tests/web',
      use: { browserName: 'chromium', baseURL: `http://127.0.0.1:${WEB_PORT}/` }
    }
  ],
  webServer: {
    command: `npm run preview:web -- --host 127.0.0.1 --port ${WEB_PORT}`,
    url: `http://127.0.0.1:${WEB_PORT}/`,
    reuseExistingServer: false
  }
})
