import { afterAll, beforeAll, expect, it } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  accountVersion,
  createAccount,
  findAccount,
  listAccounts,
  publicAccount,
  updateAccount,
} from '../src/lib/accounts';
import { passwordHash, verifyPassword } from '../src/lib/auth';
let directory: string;
const previous = process.env.SILSILAH_DATA_DIR;
beforeAll(async () => {
  directory = await mkdtemp(path.join(os.tmpdir(), 'silsilah-accounts-'));
  process.env.SILSILAH_DATA_DIR = directory;
});
afterAll(async () => {
  if (previous === undefined) delete process.env.SILSILAH_DATA_DIR;
  else process.env.SILSILAH_DATA_DIR = previous;
  await rm(directory, { recursive: true, force: true });
});
it('persists accounts in SQLite with only family and admin roles and salted password hashes', async () => {
  const account = await createAccount({
    username: 'relative',
    password_hash: await passwordHash('relative-password'),
    role: 'family',
    member_id: 'siti',
  });
  expect((await findAccount(account.id))?.username).toBe('relative');
  expect((await findAccount('relative', 'username'))?.role).toBe('family');
  expect(await verifyPassword('relative-password', account.password_hash)).toBe(true);
  expect(publicAccount(account)).not.toHaveProperty('password_hash');
  expect((await listAccounts()).some((a) => a.id === account.id)).toBe(true);
  await expect(
    createAccount({ username: 'relative', password_hash: 'hash', role: 'admin', member_id: null }),
  ).rejects.toThrow('sudah digunakan');
  const promoted = await updateAccount(account, { role: 'admin' });
  expect(accountVersion(promoted)).not.toBe(accountVersion(account));
  await expect(updateAccount(account, { active: false })).rejects.toThrow('berubah');
  const changedProfile = await updateAccount(promoted, { member_id: 'budi' }, false);
  expect(accountVersion(changedProfile)).toBe(accountVersion(promoted));
  const disabled = await updateAccount(changedProfile, { active: false });
  expect((await findAccount(account.id))?.active).toBe(false);
  expect(accountVersion(disabled)).not.toBe(accountVersion(changedProfile));
});
