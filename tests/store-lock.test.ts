import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { mutateFamily, readFamily } from '../src/lib/store';
import { openSqlite } from '../src/lib/storage';
let directory: string;
beforeEach(async () => {
  directory = await mkdtemp(path.join(os.tmpdir(), 'silsilah-lock-'));
  for (const name of ['VERCEL', 'NETLIFY', 'SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY'])
    vi.stubEnv(name, '');
  vi.stubEnv('SILSILAH_DATA_DIR', directory);
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(directory, { recursive: true, force: true });
});
test('concurrent saves are all kept, and a lock left by a crash does not block saving', async () => {
  // Left behind by versions that locked with a directory.
  await mkdir(path.join(directory, 'write.lock'));
  const { revision } = await readFamily();
  await Promise.all(
    Array.from({ length: 12 }, (_, i) =>
      mutateFamily((f) => {
        f.people[0].interests.push(`edit-${i}`);
      }),
    ),
  );
  const saved = await readFamily(true);
  expect(saved.revision).toBe(revision + 12);
  expect(saved.people[0].interests.filter((x) => x.startsWith('edit-'))).toHaveLength(12);
});
test('a save waits for another writer and a failed change releases the lock', async () => {
  const other = await openSqlite('write-lock.sqlite');
  other.exec('BEGIN IMMEDIATE');
  let saved = false;
  const waiting = mutateFamily(() => {}).then(() => (saved = true));
  await new Promise((resolve) => setTimeout(resolve, 120));
  expect(saved).toBe(false);
  other.close();
  await waiting;
  await expect(
    mutateFamily(() => {
      throw new Error('rejected');
    }),
  ).rejects.toThrow('rejected');
  await expect(mutateFamily(() => 'ok')).resolves.toBe('ok');
});
