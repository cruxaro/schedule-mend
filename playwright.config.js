import { defineConfig } from '@playwright/test';

const port = 8076;
const baseURL = `http://127.0.0.1:${port}`;
export default defineConfig({
  testDir: './browser',
  workers: 1,
  timeout: 30_000,
  use: { baseURL, viewport: { width: 1440, height: 950 }, actionTimeout: 8_000, trace: 'retain-on-failure' },
  webServer: { command: 'node server.js', url: baseURL, env: { PORT: String(port) } },
});
