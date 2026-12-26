import { createHmac, createHash, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import bcrypt from 'bcrypt';
import { promisify } from 'node:util';
import { HttpError } from './http';
import { cookies } from 'next/headers';
import type { NextRequest } from 'next/server';
import type { Role, Session, Family } from './types';
import { readFamily } from './store';
import { timed } from './request-data';
import { accountVersion, createAccount, findAccount, type Account } from './accounts';
import { checkDeviceToken, deviceActive, findDevice, FRESH_MS, type Device } from './devices';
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
/** Demo builds keep a sample family login so the family view can be tried. */
export const DEMO_FAMILY = { username: 'keluarga', password: 'keluarga123' };
/** The sample login is a household account: whoever tries it picks one of these. */
export const DEMO_FAMILY_MEMBERS = ['adi', 'siti', 'budi', 'naufal', 'rahmat'];
/** Production cookies are always Secure: TLS often terminates before the app. */
export function secureCookie(request: NextRequest) {
  return process.env.NODE_ENV === 'production' || request.nextUrl.protocol === 'https:';
}
export function config() {
  const demo = isDemo();
  const secret =
    process.env.SESSION_SECRET ||
    (demo ? 'silsilah-local-development-only-secret-do-not-use-real-data' : '');
  const admin = process.env.ADMIN_USERNAME || (demo ? 'admin' : ''),
    adminPassword = process.env.ADMIN_PASSWORD || (demo ? 'admin12345' : '');
  if (
    secret.length < 32 ||
    !admin ||
    !adminPassword ||
    Buffer.byteLength(adminPassword, 'utf8') > 72 ||
    (process.env.NODE_ENV === 'production' &&
      // Never accept a short admin password or the published demo credentials.
      (adminPassword.length < 10 || DEMO_PASSWORDS.includes(adminPassword)))
  )
    throw new Error(
      'Konfigurasi akses belum lengkap. Pengelola perlu mengisi variabel lingkungan.',
    );
  return { secret, admin, adminPassword, demo };
}
/** Only the environment admin signs in without a stored account. */
export function credentialVersion() {
  const c = config();
  return createHmac('sha256', c.secret)
    .update(`${c.admin}:${c.adminPassword}`)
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
      (s.authAt !== undefined && typeof s.authAt !== 'number') ||
      (s.deviceId !== undefined &&
        (typeof s.deviceId !== 'string' ||
          typeof s.deviceToken !== 'string' ||
          !s.userId ||
          s.role !== 'family')) ||
      (s.userId
        ? typeof s.userId !== 'string' || typeof s.credentialVersion !== 'string'
        : s.role !== 'admin' || s.credentialVersion !== credentialVersion())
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
    // Device sessions are revoked one by one (or all at once) in the device store,
    // so ending password sessions does not sign out every personal device.
    (s.role === 'admin' || !!s.deviceId || s.epoch === f.viewerEpoch) &&
    !f.revokedSessions.some((x) => x.id === s.id)
  );
}
/** Sensitive actions require a recent proof of identity, not just a long-lived cookie. */
export function isFresh(s: Pick<Session, 'authAt'>) {
  return !!s.authAt && Date.now() - s.authAt < FRESH_MS && s.authAt <= Date.now();
}
export function requireFresh(s: Pick<Session, 'authAt'>) {
  if (!isFresh(s)) throw new HttpError(403, 'Konfirmasi ulang identitas Anda.', 'reauth');
}
export async function getSession(): Promise<Session | null> {
  const s = decodeSession((await cookies()).get(COOKIE)?.value);
  if (!s) return null;
  const [account, family, device] = await Promise.all([
    s.userId ? timed('db_account', () => findAccount(s.userId!)) : Promise.resolve(null),
    readFamily(),
    s.deviceId ? timed('db_device', () => findDevice(s.deviceId!)) : Promise.resolve(null),
  ]);
  if (s.userId) {
    if (
      !account ||
      !account.active ||
      account.role !== s.role ||
      account.username !== s.username ||
      // Device sessions survive account edits; they are revoked explicitly instead.
      (!s.deviceId && accountVersion(account) !== s.credentialVersion)
    )
      return null;
  }
  if (s.deviceId) {
    if (
      !device ||
      device.account_id !== s.userId ||
      !deviceActive(device) ||
      !(await checkDeviceToken(device, s.deviceToken!))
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
/** Administrators can change everything, so their sessions never outlive a working day. */
export const ADMIN_SESSION_MS = 12 * 3600000;
export function newSession(role: Role, epoch: number, remember: boolean): Session {
  const now = Date.now();
  return {
    id: randomUUID(),
    role,
    // Family sessions always come from a stored account, which fills these in.
    username: role === 'admin' ? config().admin : '',
    epoch,
    exp: now + (role === 'admin' ? ADMIN_SESSION_MS : (remember ? 30 : 1) * 86400000),
    credentialVersion: role === 'admin' ? credentialVersion() : '',
    authAt: now,
  };
}
/** Who an account signs in as; a single assigned member needs no identity chooser. */
export function accountIdentity(
  account: Pick<Account, 'member_ids' | 'member_id'>,
  family: Pick<Family, 'people'>,
) {
  const single = account.member_ids?.length === 1 ? account.member_ids[0] : null;
  return {
    personId: single ?? (account.member_id || undefined),
    skipIdentity:
      single !== null && family.people.some((person) => person.id === single && !person.archived),
  };
}
/** Session for a personal device. The cookie lives until the device's absolute expiry. */
export function deviceSession(
  account: Pick<Account, 'id' | 'username'>,
  device: Pick<Device, 'id' | 'expires_at'>,
  token: string,
  epoch: number,
  personId?: string,
): Session {
  return {
    id: randomUUID(),
    role: 'family',
    username: account.username,
    userId: account.id,
    credentialVersion: '',
    epoch,
    exp: device.expires_at,
    remember: true,
    deviceId: device.id,
    deviceToken: token,
    authAt: Date.now(),
    personId,
  };
}
type CookieResponse = { cookies: { set: (name: string, value: string, options: object) => void } };
/** Persistent cookies only when the user asked to be remembered or set up a device. */
export function setSessionCookie(res: CookieResponse, req: NextRequest, session: Session) {
  // Never persist the derived assignment list; getSession recomputes it per request.
  const { memberIds: _memberIds, ...stored } = session;
  res.cookies.set(COOKIE, signSession(stored), {
    httpOnly: true,
    secure: secureCookie(req),
    sameSite: 'lax',
    path: '/',
    ...(session.remember
      ? { maxAge: Math.max(1, Math.floor((session.exp - Date.now()) / 1000)) }
      : {}),
  });
}
/** Short-lived signed values (e.g. WebAuthn challenges) that must not pass as sessions. */
export function seal(purpose: string, value: object, ttl: number) {
  const data = Buffer.from(JSON.stringify({ ...value, purpose, exp: Date.now() + ttl })).toString(
    'base64url',
  );
  return `${data}.${createHmac('sha256', config().secret).update(`seal:${data}`).digest('base64url')}`;
}
export function unseal<T>(purpose: string, value?: string): T | null {
  try {
    const [data, signature, ...rest] = (value || '').split('.');
    if (!data || !signature || rest.length) return null;
    const expected = createHmac('sha256', config().secret).update(`seal:${data}`).digest();
    const actual = Buffer.from(signature, 'base64url');
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString());
    return parsed.purpose === purpose && parsed.exp > Date.now() ? parsed : null;
  } catch {
    return null;
  }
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
export async function environmentPasswordHash() {
  const key = credentialVersion();
  let hash = environmentHashes.get(key);
  if (!hash) {
    hash = passwordHash(config().adminPassword);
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
    if (parsed.origin !== origin) return false;
    // A proxy may rewrite Host, so the configured public address counts as well.
    const configured = process.env.APP_ORIGIN?.trim();
    if (configured && URL.canParse(configured) && new URL(configured).origin === origin)
      return true;
    const host = request.headers.get('host');
    const protocol =
      request.headers.get('x-forwarded-proto')?.split(',')[0].trim() ||
      request.nextUrl.protocol.replace(':', '');
    return parsed.host === host && parsed.protocol === `${protocol}:`;
  } catch {
    return false;
  }
}
/** Creates the demo family account on first use; null when the demo cannot store accounts. */
export async function demoFamilyAccount(): Promise<Account | null> {
  try {
    return await createAccount({
      username: DEMO_FAMILY.username,
      password_hash: await passwordHash(DEMO_FAMILY.password),
      role: 'family',
      member_id: null,
      member_ids: DEMO_FAMILY_MEMBERS,
    });
  } catch (error) {
    if (error instanceof HttpError && error.status === 409)
      return findAccount(DEMO_FAMILY.username, 'username');
    return null;
  }
}
