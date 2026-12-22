import { chmod, mkdir } from 'node:fs/promises';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
/** Supabase credentials are configured, so every store uses the hosted database. */
export const hosted = () => !!(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
/** Serverless hosts have no durable disk: without Supabase nothing can be saved. */
export const readOnly = () => !hosted() && !!(process.env.VERCEL || process.env.NETLIFY);
export const dataDir = () => process.env.SILSILAH_DATA_DIR || path.join(process.cwd(), '.data');
/** Opens a private SQLite file in the data directory. The caller closes it. */
export async function openSqlite(name: string): Promise<DatabaseSync> {
  await mkdir(dataDir(), { recursive: true, mode: 0o700 });
  const { DatabaseSync } = await import('node:sqlite');
  const file = path.join(/* turbopackIgnore: true */ dataDir(), name);
  const db = new DatabaseSync(file);
  try {
    await chmod(file, 0o600);
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}
export async function withSqlite<T>(
  name: string,
  prepare: (db: DatabaseSync) => void,
  use: (db: DatabaseSync) => T,
): Promise<T> {
  const db = await openSqlite(name);
  try {
    db.exec('PRAGMA busy_timeout=5000');
    prepare(db);
    return use(db);
  } finally {
    db.close();
  }
}
