import { afterEach, expect, it, vi } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { config, isDemo } from '../src/lib/auth';
import { readFamily, writable } from '../src/lib/store';
afterEach(() => vi.unstubAllEnvs());
it('disables demo authentication in production even when explicitly enabled', () => {
  vi.stubEnv('NODE_ENV', 'production');
  vi.stubEnv('DEMO_MODE', 'true');
  vi.stubEnv('SESSION_SECRET', '');
  vi.stubEnv('ADMIN_USERNAME', '');
  vi.stubEnv('ADMIN_PASSWORD', '');
  expect(isDemo()).toBe(false);
  expect(() => config()).toThrow();
});
it('starts a new production store empty with a configured environment admin', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'silsilah-production-'));
  try {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('SILSILAH_DATA_DIR', directory);
    vi.stubEnv('SESSION_SECRET', 'x'.repeat(64));
    vi.stubEnv('ADMIN_USERNAME', 'owner');
    vi.stubEnv('ADMIN_PASSWORD', 'configured-admin-password');
    vi.stubEnv('FAMILY_USERNAME', '');
    vi.stubEnv('FAMILY_PASSWORD', '');
    expect(config().admin).toBe('owner');
    expect(config().demo).toBe(false);
    const family = await readFamily();
    expect(family.people).toEqual([]);
    expect(family.parents).toEqual([]);
    expect(family.partners).toEqual([]);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

it('requires durable storage on Netlify', async () => {
  vi.stubEnv('NETLIFY', 'true');
  vi.stubEnv('SUPABASE_URL', '');
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', '');
  expect(writable()).toBe(false);
  await expect(readFamily()).rejects.toThrow('Penyimpanan belum tersedia.');
});
