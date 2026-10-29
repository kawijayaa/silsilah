import { createHmac } from 'node:crypto';
import { isIP } from 'node:net';
import { chmod, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { databaseClient } from './supabase';
import { HttpError } from './http';

const WINDOW_MS = 5 * 60_000;
type Bucket = { key: string; limit: number };
type Receipt = { key: string; expires: number }[];
type Decision = { retryAfter: number; receipt: Receipt };
const unavailable = () => new HttpError(503, 'Pembatasan masuk belum tersedia. Coba lagi nanti.');

export class LoginRateLimitError extends HttpError {
  constructor(public retryAfter: number) {
    super(429, 'Terlalu banyak percobaan. Coba lagi dalam beberapa menit.');
  }
}

function buckets(headers: Headers, username: string, secret: string): Bucket[] {
  // Vercel replaces this header at its edge. Never trust arbitrary forwarding
  // headers on a local/direct deployment, where requests share a conservative key.
  // Self-hosted proxies that overwrite a client-IP header can name it explicitly;
  // otherwise one anonymous client could exhaust the shared key for everyone.
  let ip = 'local';
  const trusted = process.env.VERCEL
    ? 'x-vercel-forwarded-for'
    : process.env.TRUSTED_CLIENT_IP_HEADER?.trim().toLowerCase();
  if (trusted) {
    ip = headers.get(trusted)?.trim() || '';
    if (!isIP(ip)) throw unavailable();
  }
  const key = (scope: string, value: string) =>
    createHmac('sha256', secret).update(`login-v1:${scope}:${value}`).digest('hex');
  return [
    { key: key('ip', ip), limit: 10 },
    { key: key('account', username.trim().toLowerCase()), limit: 20 },
  ].sort((a, b) => a.key.localeCompare(b.key));
}

async function local<T>(fn: (db: import('node:sqlite').DatabaseSync) => T): Promise<T> {
  const directory = process.env.SILSILAH_DATA_DIR || path.join(process.cwd(), '.data');
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const { DatabaseSync } = await import('node:sqlite');
  const file = path.join(directory, 'login-limits.sqlite');
  const db = new DatabaseSync(file);
  try {
    await chmod(file, 0o600);
    db.exec(`PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS login_limits (
        key TEXT PRIMARY KEY, attempts INTEGER NOT NULL, expires INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS login_limits_expiry ON login_limits(expires);
      BEGIN IMMEDIATE;`);
    try {
      const result = fn(db);
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  } finally {
    db.close();
  }
}

/** Reserve BEFORE password hashing. Failed/in-flight attempts consume capacity;
 * success releases only its own reservation, never clears other failures.
 */
export async function reserveLoginAttempt(headers: Headers, username: string, secret: string) {
  try {
    const limits = buckets(headers, username, secret);
    const hosted = !!(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
    if (!hosted && (process.env.VERCEL || process.env.NETLIFY)) throw unavailable();
    const decision: Decision = hosted
      ? await (async () => {
          const { data, error } = await databaseClient().rpc('reserve_family_login', {
            p_keys: limits.map((bucket) => bucket.key),
            p_limits: limits.map((bucket) => bucket.limit),
          });
          if (
            error ||
            !data ||
            !Number.isInteger(data.retryAfter) ||
            data.retryAfter < 0 ||
            !Array.isArray(data.receipt) ||
            (data.retryAfter === 0 &&
              (data.receipt.length !== limits.length ||
                !data.receipt.every(
                  (entry: { key: string; expires: number }, index: number) =>
                    entry?.key === limits[index].key && Number.isSafeInteger(entry.expires),
                )))
          )
            throw unavailable();
          return data as Decision;
        })()
      : await local((db) => {
          const now = Date.now();
          db.prepare('DELETE FROM login_limits WHERE expires <= ?').run(now);
          const receipt: Receipt = [];
          let retryAfter = 0;
          for (const bucket of limits) {
            db.prepare('INSERT OR IGNORE INTO login_limits VALUES (?, 0, ?)').run(
              bucket.key,
              now + WINDOW_MS,
            );
            const row = db
              .prepare('SELECT attempts, expires FROM login_limits WHERE key = ?')
              .get(bucket.key) as { attempts: number; expires: number };
            receipt.push({ key: bucket.key, expires: row.expires });
            if (row.attempts >= bucket.limit)
              retryAfter = Math.max(retryAfter, Math.ceil((row.expires - now) / 1000));
          }
          if (!retryAfter)
            for (const bucket of limits)
              db.prepare('UPDATE login_limits SET attempts = attempts + 1 WHERE key = ?').run(
                bucket.key,
              );
          return { retryAfter, receipt };
        });
    if (decision.retryAfter > 0) throw new LoginRateLimitError(decision.retryAfter);

    let released = false;
    return async () => {
      if (released) return;
      released = true;
      try {
        if (hosted) {
          const { error } = await databaseClient().rpc('release_family_login', {
            p_receipt: decision.receipt,
          });
          if (error) throw unavailable();
        } else {
          await local((db) => {
            for (const entry of decision.receipt)
              db.prepare(
                'UPDATE login_limits SET attempts = MAX(0, attempts - 1) WHERE key = ? AND expires = ?',
              ).run(entry.key, entry.expires);
          });
        }
      } catch {
        throw unavailable();
      }
    };
  } catch (error) {
    if (error instanceof LoginRateLimitError) throw error;
    throw unavailable();
  }
}
