import { defineConfig, devices } from '@playwright/test';
export default defineConfig({
  testDir: '.',
  timeout: 60_000,
  retries: process.env.CI ? 1 : 0,
  use: { baseURL: process.env.BASE_URL ?? 'https://parimipractice.sites.tab.bot', trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  projects: [
    { name: 'setup', testMatch: /auth\.setup\.ts/ },
    { name: 'patient', use: { ...devices['Desktop Chrome'], storageState: '.auth/patient.json' }, dependencies: ['setup'], testIgnore: /auth\.setup\.ts/ },
  ],
});
