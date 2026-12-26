import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  test: {
    include: ['tests/**/*.test.ts'],
    // Never inherit a real database or hosted deployment from the shell.
    env: { SUPABASE_URL: '', SUPABASE_SERVICE_ROLE_KEY: '', NETLIFY: '', VERCEL: '' },
  },
});
