import { createHmac, createHash, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import bcrypt from 'bcrypt';
import { promisify } from 'node:util';
import { HttpError } from './http';
import { cookies } from 'next/headers';
import type { NextRequest } from 'next/server';
import type { Role, Session, Family } from './types';
import { readFamily } from './store';
import { timed } from './request-data';
import { accountVersion, findAccount } from './accounts';
export const COOKIE =
  process.env.NODE_ENV !== 'production' && process.env.SILSILAH_SYNTHETIC_DEMO === 'true'
    ? 'silsilah_demo_session'
    : 'silsilah_session';
export function isDemo() {
  if (process.env.NODE_ENV === 'production') return false;
  return (
    process.env.DEMO_MODE === 'true' ||
    (!process.env.VERCEL && process.env.DEMO_MODE !== 'false' && !process.env.SESSION_SECRET)
  );
}
const DEMO_PASSWORDS = ['keluarga123', 'admin12345'];
/** Production cookies are always Secure: TLS often terminates before the app. */
export function secureCookie(request: NextRequest) {
  return process.env.NODE_ENV === 'production' || request.nextUrl.protocol === 'https:';
}
export function config() {
  const demo = isDemo();
  const secret =
    process.env.SESSION_SECRET ||
    (demo ? 'silsilah-local-development-only-secret-do-not-use-real-data' : '');
  const viewer = process.env.FAMILY_USERNAME || (demo ? 'keluarga' : ''),
    viewerPassword = process.env.FAMILY_PASSWORD || (demo ? 'keluarga123' : ''),
    admin = process.env.ADMIN_USERNAME || (demo ? 'admin' : ''),
    adminPassword = process.env.ADMIN_PASSWORD || (demo ? 'admin12345' : '');
  if (
    secret.length < 32 ||
    !admin ||
    !adminPassword ||
    !!viewer !== !!viewerPassword ||
    Buffer.byteLength(adminPassword, 'utf8') > 72 ||
    Buffer.byteLength(viewerPassword, 'utf8') > 72 ||
    (process.env.NODE_ENV === 'production' &&
      // The shared family password unlocks every profile and photo: hold it to
      // the admin minimum and never accept the published demo credentials.
      (adminPassword.length < 10 ||
        (!!viewerPassword && viewerPassword.length < 10) ||
        DEMO_PASSWORDS.includes(adminPassword) ||
        DEMO_PASSWORDS.includes(viewerPassword)))
  )
    throw new Error(
      'Konfigurasi akses belum lengkap. Pengelola perlu mengisi variabel lingkungan.',
    );
  return { secret, viewer, viewerPassword, admin, adminPassword, demo };
}
export function credentialVersion(role: Role) {
  const c = config();
  return createHmac('sha256', c.secret)
    .update(role === 'admin' ? `${c.admin}:${c.adminPassword}` : `${c.viewer}:${c.viewerPassword}`)
    .digest('hex')
    .slice(0, 24);
}
export function signSession(session: Session) {
  const data = Buffer.from(JSON.stringify(session)).toString('base64url');
  return `${data}.${createHmac('sha256', config().secret).update(data).digest('base64url')}`;
}
export function decodeSession(value?: string): Session | null {
  if (!value) return null;
  try {
    const [data, signature, ...rest] = value.split('.');
    if (!data || !signature || rest.length) return null;
    const expected = createHmac('sha256', config().secret).update(data).digest();
    const actual = Buffer.from(signature, 'base64url');
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;
    const s = JSON.parse(Buffer.from(data, 'base64url').toString());
    if (
      !['family', 'admin'].includes(s.role) ||
      typeof s.id !== 'string' ||
      typeof s.exp !== 'number' ||
      s.exp < Date.now() ||
      (s.userId
        ? typeof s.userId !== 'string' || typeof s.credentialVersion !== 'string'
        : s.credentialVersion !== credentialVersion(s.role))
    )
      return null;
    return s;
  } catch {
    return null;
  }
}
export function sessionValid(s: Session | null, f: Family) {
  return (
    !!s &&
    (s.role === 'admin' || s.epoch === f.viewerEpoch) &&
    !f.revokedSessions.some((x) => x.id === s.id)
  );
}
export async function getSession(): Promise<Session | null> {
  const s = decodeSession((await cookies()).get(COOKIE)?.value);
  if (!s) return null;
  const [account, family] = await Promise.all([
    s.userId ? timed('db_account', () => findAccount(s.userId!)) : Promise.resolve(null),
    readFamily(),
  ]);
  if (s.userId) {
    if (
      !account ||
      !account.active ||
      account.role !== s.role ||
      account.username !== s.username ||
      accountVersion(account) !== s.credentialVersion
    )
      return null;
  }
  if (!sessionValid(s, family)) return null;
  const memberIds = account?.member_ids ?? null;
  const available = memberIds?.filter((id) =>
    family.people.some((person) => person.id === id && !person.archived),
  );
  const personId =
    s.role === 'family' && memberIds !== null
      ? available?.length === 1
        ? available[0]
        : available?.includes(s.personId || '')
          ? s.personId
          : undefined
      : s.personId;
  return { ...s, memberIds, personId };
}
export function newSession(role: Role, epoch: number, remember: boolean): Session {
  return {
    id: randomUUID(),
    role,
    username: role === 'admin' ? config().admin : config().viewer,
    epoch,
    exp: Date.now() + (remember ? 30 : 1) * 86400000,
    credentialVersion: credentialVersion(role),
  };
}
const legacyScrypt = promisify(scrypt);
const BCRYPT_ROUNDS = 12;
export async function passwordHash(password: string): Promise<string> {
  if (Buffer.byteLength(password, 'utf8') > 72)
    throw new HttpError(400, 'Kata sandi terlalu panjang. Gunakan lebih sedikit karakter.');
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}
export function isBcryptHash(hash: string) {
  return /^\$2[ab]\$/.test(hash);
}
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  try {
    if (isBcryptHash(stored))
      return Buffer.byteLength(password, 'utf8') <= 72 && (await bcrypt.compare(password, stored));
    // Read-only compatibility for existing salted hashes; successful logins upgrade them.
    const [salt, hash] = stored.split(':');
    if (!salt || !/^[a-f0-9]{128}$/.test(hash || '')) return false;
    const expected = Buffer.from(hash, 'hex'),
      actual = (await legacyScrypt(password, salt, 64)) as Buffer;
    return expected.length === actual.length && timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}
const environmentHashes = new Map<string, Promise<string>>();
export async function environmentPasswordHash(role: Role) {
  const c = config(),
    password = role === 'admin' ? c.adminPassword : c.viewerPassword,
    key = `${role}:${credentialVersion(role)}`;
  let hash = environmentHashes.get(key);
  if (!hash) {
    hash = passwordHash(password);
    if (environmentHashes.size > 4) environmentHashes.clear();
    environmentHashes.set(key, hash);
  }
  return hash;
}
export function equalUsername(a: string, b: string) {
  return equalText(a.trim().toLowerCase(), b.trim().toLowerCase());
}
export function equalText(a: string, b: string) {
  const ah = createHash('sha256').update(a).digest(),
    bh = createHash('sha256').update(b).digest();
  return timingSafeEqual(ah, bh);
}
export function sameOrigin(request: NextRequest) {
  const origin = request.headers.get('origin');
  if (!origin) return false;
  try {
    // Next.js can build nextUrl with its internal bind hostname (0.0.0.0).
    // The actual Host header represents the browser-facing origin, including port.
    const parsed = new URL(origin);
    const host = request.headers.get('host');
    const protocol =
      request.headers.get('x-forwarded-proto')?.split(',')[0].trim() ||
      request.nextUrl.protocol.replace(':', '');
    return parsed.origin === origin && parsed.host === host && parsed.protocol === `${protocol}:`;
  } catch {
    return false;
  }
}
