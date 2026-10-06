import { defineConfig, devices } from '@playwright/test';
export default defineConfig({
  testDir: './tests/e2e',
  testIgnore: ['demo.spec.ts', 'audit.spec.ts'],
  globalSetup: './tests/e2e/setup.ts',
  fullyParallel: false,
  workers: 1,
  timeout: 45000,
  use: { baseURL: 'http://127.0.0.1:3100', trace: 'retain-on-failure' },
  webServer: {
    command: 'npm run dev -- --port 3100',
    url: 'http://127.0.0.1:3100/masuk',
    reuseExistingServer: false,
    // Never inherit a real database or hosted deployment's credentials from .env.
    env: {
      SILSILAH_DATA_DIR: '.data/e2e',
      SILSILAH_SYNTHETIC_DEMO: 'false',
      DEMO_MODE: 'true',
      SUPABASE_URL: '',
      SUPABASE_SERVICE_ROLE_KEY: '',
      NETLIFY: '',
      VERCEL: '',
      SESSION_SECRET: 'isolated-browser-test-secret-not-for-real-family-data',
      ADMIN_USERNAME: 'admin',
      ADMIN_PASSWORD: 'admin12345',
      FAMILY_USERNAME: 'keluarga',
      FAMILY_PASSWORD: 'keluarga123',
      NEXT_TELEMETRY_DISABLED: '1',
    },
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
