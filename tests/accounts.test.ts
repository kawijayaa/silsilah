import { afterAll, beforeAll, expect, it } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  accountVersion,
  createAccount,
  deleteAccount,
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

it('keeps identity preferences separate from assignments and deletes with version checks', async () => {
  const created = await createAccount({
    username: 'assignment-check',
    password_hash: 'hash',
    role: 'family',
    member_id: null,
    member_ids: ['siti', 'naufal'],
  });
  expect((await findAccount(created.id))?.member_ids).toEqual(['siti', 'naufal']);
  const preference = await updateAccount(created, { member_id: 'naufal' }, false);
  expect(accountVersion(preference)).toBe(accountVersion(created));
  expect(preference.member_ids).toEqual(['siti', 'naufal']);
  const changed = await updateAccount(preference, { member_ids: ['siti'] });
  expect(accountVersion(changed)).not.toBe(accountVersion(preference));
  await expect(deleteAccount(preference)).rejects.toThrow('berubah');
  await deleteAccount(changed);
  expect(await findAccount(changed.id)).toBeNull();
});

it('migrates legacy linked accounts once without turning later identity preferences into assignments', async () => {
  const legacyDirectory = await mkdtemp(path.join(os.tmpdir(), 'silsilah-legacy-accounts-'));
  const currentDirectory = process.env.SILSILAH_DATA_DIR;
  process.env.SILSILAH_DATA_DIR = legacyDirectory;
  try {
    const { DatabaseSync } = await import('node:sqlite');
    const db = new DatabaseSync(path.join(legacyDirectory, 'accounts.sqlite'));
    db.exec(
      'CREATE TABLE users (id TEXT PRIMARY KEY, username TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL, role TEXT NOT NULL, member_id TEXT, active INTEGER NOT NULL, version INTEGER NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)',
    );
    db.prepare('INSERT INTO users VALUES (?,?,?,?,?,?,?,?,?)').run(
      'legacy-id',
      'legacy-user',
      'hash',
      'family',
      'siti',
      1,
      1,
      '2020-01-01',
      '2020-01-01',
    );
    db.close();
    expect((await findAccount('legacy-id'))?.member_ids).toEqual(['siti']);
    const unrestricted = await createAccount({
      username: 'unrestricted',
      password_hash: 'hash',
      role: 'family',
      member_id: null,
    });
    await updateAccount(unrestricted, { member_id: 'naufal' }, false);
    expect((await findAccount(unrestricted.id))?.member_ids).toBeNull();
    expect((await findAccount('legacy-id'))?.member_ids).toEqual(['siti']);
  } finally {
    process.env.SILSILAH_DATA_DIR = currentDirectory;
    await rm(legacyDirectory, { recursive: true, force: true });
  }
});
