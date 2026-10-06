import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const cwd = fileURLToPath(new URL('../', import.meta.url));
// These explicit empty values also prevent Next from loading hosted credentials
// from .env.local. This command never opens the normal local or hosted database.
const child = spawn(
  process.execPath,
  [
    require.resolve('next/dist/bin/next'),
    'dev',
    '--hostname',
    '127.0.0.1',
    '--port',
    '3101',
    ...process.argv.slice(2),
  ],
  {
    cwd,
    stdio: 'inherit',
    env: {
      ...process.env,
      NODE_ENV: 'development',
      DEMO_MODE: 'true',
      SILSILAH_SYNTHETIC_DEMO: 'true',
      SILSILAH_DATA_DIR: fileURLToPath(new URL('../.data/synthetic-demo-v2/', import.meta.url)),
      SUPABASE_URL: '',
      SUPABASE_SERVICE_ROLE_KEY: '',
      NETLIFY: '',
      VERCEL: '',
      SESSION_SECRET: 'synthetic-demo-only-secret-never-use-for-real-family-data',
      ADMIN_USERNAME: 'admin',
      ADMIN_PASSWORD: 'admin12345',
      FAMILY_USERNAME: 'keluarga',
      FAMILY_PASSWORD: 'keluarga123',
    },
  },
);
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));
child.on('exit', (code) => process.exit(code ?? 0));
