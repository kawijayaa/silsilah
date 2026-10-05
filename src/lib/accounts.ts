import { createHash, randomUUID } from 'node:crypto';
import { mkdir, chmod } from 'node:fs/promises';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import type { Role } from './types';
import { HttpError } from './http';
export interface Account {
  id: string;
  username: string;
  password_hash: string;
  role: Role;
  member_id: string | null;
  active: boolean;
  version: number;
  created_at: string;
  updated_at: string;
}
export type PublicAccount = Omit<Account, 'password_hash'> & { source: 'database' | 'environment' };
export const publicAccount = (user: Account): PublicAccount => {
  const { password_hash: _password, ...safe } = user;
  return { ...safe, source: 'database' };
};
export function accountVersion(user: Account) {
  return createHash('sha256')
    .update(`${user.id}:${user.version}:${user.role}:${user.password_hash}`)
    .digest('hex')
    .slice(0, 24);
}
const hosted = () => !!(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
const client = () =>
  createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
async function local<T>(fn: (db: import('node:sqlite').DatabaseSync) => T): Promise<T> {
  const directory = process.env.SILSILAH_DATA_DIR || path.join(process.cwd(), '.data');
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const { DatabaseSync } = await import('node:sqlite');
  const file = path.join(directory, 'accounts.sqlite');
  const db = new DatabaseSync(file);
  try {
    db.exec(
      "PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, username TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('family','admin')), member_id TEXT, active INTEGER NOT NULL DEFAULT 1, version INTEGER NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)",
    );
    await chmod(file, 0o600);
    return fn(db);
  } finally {
    db.close();
  }
}
const fromRow = (row: unknown): Account | null =>
  row ? { ...(row as Account), active: !!(row as Account).active } : null;
export async function listAccounts(): Promise<Account[]> {
  if (hosted()) {
    const { data, error } = await client()
      .from('family_users')
      .select('*')
      .order('username')
      .limit(1000);
    if (error) throw new HttpError(503, 'Penyimpanan akun belum tersedia.');
    return data as Account[];
  }
  if (process.env.VERCEL || process.env.NETLIFY) return [];
  return local((db) =>
    db
      .prepare('SELECT * FROM users ORDER BY username LIMIT 1000')
      .all()
      .map((row) => fromRow(row)!),
  );
}
export async function findAccount(
  value: string,
  by: 'id' | 'username' = 'id',
): Promise<Account | null> {
  if (hosted()) {
    const { data, error } = await client()
      .from('family_users')
      .select('*')
      .eq(by, value)
      .maybeSingle();
    if (error) throw new HttpError(503, 'Penyimpanan akun belum tersedia.');
    return data as Account | null;
  }
  if (process.env.VERCEL || process.env.NETLIFY) return null;
  return local((db) => fromRow(db.prepare(`SELECT * FROM users WHERE ${by} = ?`).get(value)));
}
export async function createAccount(
  input: Pick<Account, 'username' | 'password_hash' | 'role' | 'member_id'> & { active?: boolean },
): Promise<Account> {
  const now = new Date().toISOString(),
    account: Account = {
      ...input,
      id: randomUUID(),
      active: input.active ?? true,
      version: 1,
      created_at: now,
      updated_at: now,
    };
  if (hosted()) {
    const { error } = await client().from('family_users').insert(account);
    if (error)
      throw new HttpError(
        error.code === '23505' ? 409 : 503,
        error.code === '23505' ? 'Nama pengguna sudah digunakan.' : 'Akun tidak dapat disimpan.',
      );
    return account;
  }
  if (process.env.VERCEL || process.env.NETLIFY)
    throw new HttpError(403, 'Demo ini hanya dapat dibaca.');
  return local((db) => {
    try {
      db.prepare(
        'INSERT INTO users (id,username,password_hash,role,member_id,active,version,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)',
      ).run(
        account.id,
        account.username,
        account.password_hash,
        account.role,
        account.member_id,
        account.active ? 1 : 0,
        1,
        now,
        now,
      );
      return account;
    } catch (error) {
      if ((error as Error).message.includes('UNIQUE'))
        throw new HttpError(409, 'Nama pengguna sudah digunakan.');
      throw error;
    }
  });
}
export async function updateAccount(
  previous: Account,
  patch: Partial<Pick<Account, 'role' | 'member_id' | 'active' | 'password_hash'>>,
  invalidateSessions = true,
): Promise<Account> {
  const next = {
    ...previous,
    ...patch,
    version: previous.version + (invalidateSessions ? 1 : 0),
    updated_at: new Date().toISOString(),
  };
  if (hosted()) {
    const { data, error } = await client()
      .from('family_users')
      .update({
        role: next.role,
        member_id: next.member_id,
        active: next.active,
        password_hash: next.password_hash,
        version: next.version,
        updated_at: next.updated_at,
      })
      .eq('id', previous.id)
      .eq('version', previous.version)
      .select('id');
    if (error) throw new HttpError(503, 'Akun tidak dapat disimpan.');
    if (!data?.length) throw new HttpError(409, 'Akun telah berubah. Muat ulang daftar akun.');
    return next;
  }
  return local((db) => {
    const result = db
      .prepare(
        'UPDATE users SET role=?,member_id=?,active=?,password_hash=?,version=?,updated_at=? WHERE id=? AND version=?',
      )
      .run(
        next.role,
        next.member_id,
        next.active ? 1 : 0,
        next.password_hash,
        next.version,
        next.updated_at,
        next.id,
        previous.version,
      );
    if (!result.changes) throw new HttpError(409, 'Akun telah berubah. Muat ulang daftar akun.');
    return next;
  });
}
