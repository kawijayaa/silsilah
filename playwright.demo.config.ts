import { defineConfig } from '@playwright/test';
import base from './playwright.config';
export default defineConfig({
  ...base,
  testMatch: 'demo.spec.ts',
  testIgnore: [],
  webServer: {
    ...(base.webServer as Exclude<typeof base.webServer, undefined | unknown[]>),
    command: 'npm run dev -- --port 3100',
    url: 'http://127.0.0.1:3100/masuk',
    reuseExistingServer: false,
    env: {
      SILSILAH_DATA_DIR: '.data/e2e',
      SILSILAH_SYNTHETIC_DEMO: 'true',
      DEMO_MODE: 'true',
      SUPABASE_URL: '',
      SUPABASE_SERVICE_ROLE_KEY: '',
      NETLIFY: '',
      VERCEL: '',
      SESSION_SECRET: 'isolated-synthetic-demo-test-secret-not-for-real-family-data',
      ADMIN_USERNAME: 'admin',
      ADMIN_PASSWORD: 'admin12345',
      FAMILY_USERNAME: 'keluarga',
      FAMILY_PASSWORD: 'keluarga123',
      NEXT_TELEMETRY_DISABLED: '1',
    },
  },
});
