import { createHash, createHmac, randomBytes, randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { databaseClient } from './supabase';
import { hosted, readOnly, withSqlite } from './storage';
import { HttpError } from './http';

/** Invite links set up one device; they are single-use and short-lived. */
export const INVITE_MS = 3 * 86400000;
/** A trusted relative makes these while the person is on the phone or in the room. */
export const HELPER_INVITE_MS = 30 * 60000;
/**
 * Device sessions slide while used, up to an absolute cap. Adding a passkey must never
 * shorten them: that would punish the people who set up the safer sign-in.
 */
export const DEVICE_POLICY = {
  personal: { idle: 30 * 86400000, absolute: 180 * 86400000 },
  /** Signed in with a passkey held on another phone, so this may be someone else's computer. */
  borrowed: { idle: 7 * 86400000, absolute: 7 * 86400000 },
} as const;
export type DevicePolicy = keyof typeof DEVICE_POLICY;
export type DeviceMethod = 'invite' | 'passkey';
/** Sensitive actions need a sign-in, passkey or password check this recent. */
export const FRESH_MS = 15 * 60000;
/** Device tokens rotate at most this often; a copied cookie dies on the next rotation. */
export const ROTATE_MS = 86400000;
const PREVIOUS_GRACE_MS = 60000;

export interface Invite {
  id: string;
  account_id: string;
  token_hash: string;
  created_by: string;
  created_at: number;
  expires_at: number;
  used_at: number | null;
  device_id: string | null;
}
export interface Device {
  id: string;
  account_id: string;
  method: DeviceMethod;
  label: string;
  token_hash: string;
  /** Issued by a rotation but not yet presented. The old token stays valid until it is. */
  pending_hash: string | null;
  /** The replaced token, accepted briefly so requests already in flight still succeed. */
  previous_hash: string | null;
  created_at: number;
  last_seen_at: number;
  /** When the current token took over (creation or promotion). */
  rotated_at: number;
  expires_at: number;
  idle_ms: number;
  revoked_at: number | null;
}
export interface Passkey {
  id: string;
  account_id: string;
  public_key: string;
  counter: number;
  transports: string[] | null;
  label: string;
  created_at: number;
  last_used_at: number | null;
}
export const newToken = () => randomBytes(32).toString('base64url');
export const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex');
export const deviceActive = (device: Device, now = Date.now()) =>
  !device.revoked_at && device.expires_at > now && device.last_seen_at + device.idle_ms > now;

const unavailable = () => new HttpError(503, 'Penyimpanan perangkat belum tersedia.');
const local = <T>(use: (db: DatabaseSync) => T) =>
  withSqlite(
    'devices.sqlite',
    (db) =>
      db.exec(`PRAGMA journal_mode=WAL;
      CREATE TABLE IF NOT EXISTS invites (id TEXT PRIMARY KEY, account_id TEXT NOT NULL,
        token_hash TEXT NOT NULL UNIQUE, created_by TEXT NOT NULL, created_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL, used_at INTEGER, device_id TEXT);
      CREATE TABLE IF NOT EXISTS devices (id TEXT PRIMARY KEY, account_id TEXT NOT NULL,
        method TEXT NOT NULL, label TEXT NOT NULL, token_hash TEXT NOT NULL, pending_hash TEXT,
        previous_hash TEXT,
        created_at INTEGER NOT NULL, last_seen_at INTEGER NOT NULL, rotated_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL, idle_ms INTEGER NOT NULL, revoked_at INTEGER);
      CREATE TABLE IF NOT EXISTS passkeys (id TEXT PRIMARY KEY, account_id TEXT NOT NULL,
        public_key TEXT NOT NULL, counter INTEGER NOT NULL, transports TEXT, label TEXT NOT NULL,
        created_at INTEGER NOT NULL, last_used_at INTEGER);
      CREATE TABLE IF NOT EXISTS helpers (id TEXT PRIMARY KEY, account_id TEXT NOT NULL,
        helper_id TEXT NOT NULL, created_at INTEGER NOT NULL, UNIQUE (account_id, helper_id));
      CREATE TABLE IF NOT EXISTS recovery_codes (id TEXT PRIMARY KEY, account_id TEXT NOT NULL,
        code_hash TEXT NOT NULL UNIQUE, created_by TEXT NOT NULL, created_at INTEGER NOT NULL,
        used_at INTEGER);
      CREATE TABLE IF NOT EXISTS access_events (id TEXT PRIMARY KEY, account_id TEXT NOT NULL,
        kind TEXT NOT NULL, actor TEXT NOT NULL, detail TEXT NOT NULL, device_id TEXT,
        created_at INTEGER NOT NULL, seen_at INTEGER);
      CREATE INDEX IF NOT EXISTS helpers_helper ON helpers(helper_id);
      CREATE INDEX IF NOT EXISTS recovery_codes_account ON recovery_codes(account_id);
      CREATE INDEX IF NOT EXISTS access_events_account ON access_events(account_id);
      CREATE INDEX IF NOT EXISTS devices_account ON devices(account_id);
      CREATE INDEX IF NOT EXISTS invites_account ON invites(account_id);
      CREATE INDEX IF NOT EXISTS passkeys_account ON passkeys(account_id);`),
    use,
  );
const row = <T>(value: unknown) => (value ? ({ ...(value as object) } as T) : null);
const passkeyRow = (value: unknown) => {
  const passkey = row<Passkey & { transports: string | string[] | null }>(value);
  if (passkey && typeof passkey.transports === 'string')
    passkey.transports = JSON.parse(passkey.transports);
  return passkey as Passkey | null;
};
export function insert(table: string, record: Record<string, unknown>) {
  if (hosted())
    return databaseClient()
      .from(`family_${table}`)
      .insert(record)
      .then(({ error }) => {
        if (error) throw unavailable();
      });
  if (readOnly()) throw new HttpError(403, 'Demo ini hanya dapat dibaca.');
  return local((db) => {
    const keys = Object.keys(record);
    db.prepare(
      `INSERT INTO ${table} (${keys.join(',')}) VALUES (${keys.map(() => '?').join(',')})`,
    ).run(
      ...keys.map((key) => {
        const value = record[key];
        return Array.isArray(value) ? JSON.stringify(value) : (value as string | number | null);
      }),
    );
  });
}
export async function select<T>(
  table: string,
  column: string,
  value: string,
  map: (value: unknown) => T | null = row<T>,
): Promise<T[]> {
  if (hosted()) {
    const { data, error } = await databaseClient()
      .from(`family_${table}`)
      .select('*')
      .eq(column, value)
      .limit(200);
    if (error) throw unavailable();
    return (data || []).map((item) => map(item)!);
  }
  if (readOnly()) return [];
  return local((db) =>
    db
      .prepare(`SELECT * FROM ${table} WHERE ${column} = ? LIMIT 200`)
      .all(value)
      .map((item) => map(item)!),
  );
}
/** Conditional update: `where` must still match, so concurrent changes cannot be lost. */
export async function update(
  table: string,
  patch: Record<string, string | number | null>,
  where: Record<string, string | number | null>,
): Promise<boolean> {
  if (hosted()) {
    let query = databaseClient().from(`family_${table}`).update(patch);
    for (const [key, value] of Object.entries(where))
      query = value === null ? query.is(key, null) : query.eq(key, value);
    const { data, error } = await query.select('id');
    if (error) throw unavailable();
    return !!data?.length;
  }
  if (readOnly()) return false;
  return local((db) => {
    const sets = Object.keys(patch),
      conditions = Object.entries(where);
    return !!db
      .prepare(
        `UPDATE ${table} SET ${sets.map((key) => `${key}=?`).join(',')} WHERE ${conditions
          .map(([key, value]) => (value === null ? `${key} IS NULL` : `${key}=?`))
          .join(' AND ')}`,
      )
      .run(
        ...sets.map((key) => patch[key]),
        ...conditions.filter(([, value]) => value !== null).map(([, value]) => value),
      ).changes;
  });
}
export async function remove(table: string, column: string, value: string) {
  if (hosted()) {
    const { error } = await databaseClient().from(`family_${table}`).delete().eq(column, value);
    if (error) throw unavailable();
    return;
  }
  if (readOnly()) return;
  await local((db) => db.prepare(`DELETE FROM ${table} WHERE ${column} = ?`).run(value));
}

/** Invites made by a helper are marked so that using one can name them. */
const HELPER_PREFIX = 'helper:';
export const helperCreator = (username: string) => HELPER_PREFIX + username;
export const invitedByHelper = (createdBy: string) =>
  createdBy.startsWith(HELPER_PREFIX) ? createdBy.slice(HELPER_PREFIX.length) : null;

export async function createInvite(accountId: string, createdBy: string, ttl = INVITE_MS) {
  const token = newToken(),
    now = Date.now();
  // Pending invites for the account are replaced: only the newest link works.
  for (const invite of await select<Invite>('invites', 'account_id', accountId))
    if (!invite.used_at) await remove('invites', 'id', invite.id);
  const invite: Invite = {
    id: randomUUID(),
    account_id: accountId,
    token_hash: tokenHash(token),
    created_by: createdBy,
    created_at: now,
    expires_at: now + ttl,
    used_at: null,
    device_id: null,
  };
  await insert('invites', { ...invite });
  return { invite, token };
}
export async function findInvite(token: string) {
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const [invite] = await select<Invite>('invites', 'token_hash', tokenHash(token));
  return invite && !invite.used_at && invite.expires_at > Date.now() ? invite : null;
}
export async function cancelInvites(accountId: string) {
  for (const invite of await select<Invite>('invites', 'account_id', accountId))
    if (!invite.used_at) await remove('invites', 'id', invite.id);
}
/** Marks the invite used before creating the device, so a link can only ever set up one. */
export async function acceptInvite(invite: Invite, label: string) {
  const now = Date.now(),
    deviceId = randomUUID();
  if (
    !(await update(
      'invites',
      { used_at: now, device_id: deviceId },
      { id: invite.id, used_at: null },
    ))
  )
    throw new HttpError(410, 'Undangan ini sudah digunakan atau kedaluwarsa.');
  return createDevice(invite.account_id, 'invite', label, deviceId);
}
export async function createDevice(
  accountId: string,
  method: DeviceMethod,
  label: string,
  id: string = randomUUID(),
  policy: DevicePolicy = 'personal',
) {
  const token = newToken(),
    now = Date.now();
  const device: Device = {
    id,
    account_id: accountId,
    method,
    label: label.slice(0, 120),
    token_hash: tokenHash(token),
    pending_hash: null,
    previous_hash: null,
    created_at: now,
    last_seen_at: now,
    rotated_at: now,
    expires_at: now + DEVICE_POLICY[policy].absolute,
    idle_ms: DEVICE_POLICY[policy].idle,
    revoked_at: null,
  };
  await insert('devices', { ...device });
  return { device, token };
}
export async function findDevice(id: string) {
  const [device] = await select<Device>('devices', 'id', id);
  return device || null;
}
/** Rows are kept after revocation, so filter before the limit; most recently used first. */
async function signedInDevices(accountId: string): Promise<Device[]> {
  if (hosted()) {
    const { data, error } = await databaseClient()
      .from('family_devices')
      .select('*')
      .eq('account_id', accountId)
      .is('revoked_at', null)
      .order('last_seen_at', { ascending: false })
      .limit(200);
    if (error) throw unavailable();
    return data as Device[];
  }
  if (readOnly()) return [];
  return local((db) =>
    db
      .prepare(
        'SELECT * FROM devices WHERE account_id = ? AND revoked_at IS NULL ORDER BY last_seen_at DESC LIMIT 200',
      )
      .all(accountId)
      .map((item) => row<Device>(item)!),
  );
}
export async function listDevices(accountId: string) {
  const now = Date.now();
  return (await signedInDevices(accountId)).filter((device) => deviceActive(device, now));
}
export async function listInvites(accountId: string) {
  const now = Date.now();
  return (await select<Invite>('invites', 'account_id', accountId)).filter(
    (invite) => !invite.used_at && invite.expires_at > now,
  );
}
/** Accepts the current token, or promotes a rotated one the device has now received. */
export async function checkDeviceToken(device: Device, token: string) {
  const presented = tokenHash(token),
    now = Date.now();
  if (device.pending_hash && presented === device.pending_hash) {
    await update(
      'devices',
      {
        token_hash: presented,
        previous_hash: device.token_hash,
        pending_hash: null,
        last_seen_at: now,
        rotated_at: now,
      },
      { id: device.id, pending_hash: presented },
    );
    return true;
  }
  if (
    device.previous_hash &&
    presented === device.previous_hash &&
    now - device.rotated_at < PREVIOUS_GRACE_MS
  )
    return true;
  if (presented !== device.token_hash) return false;
  // Sliding expiry needs only coarse precision: avoid a write on every request.
  if (now - device.last_seen_at > 3600000)
    await update('devices', { last_seen_at: now }, { id: device.id, token_hash: presented });
  return true;
}
/**
 * Issues a replacement token. The current one keeps working until the new one is seen.
 * Deriving it from the current token gives tabs renewing in parallel the same
 * replacement, so whichever response arrives last still holds a valid token.
 */
export async function rotateDevice(device: Device, secret: string) {
  const token = createHmac('sha256', secret)
    .update(`device-rotation:${device.id}:${device.token_hash}`)
    .digest('base64url');
  const rotated = await update(
    'devices',
    { pending_hash: tokenHash(token) },
    { id: device.id, token_hash: device.token_hash },
  );
  return rotated ? token : null;
}
/** Records that this device now has a passkey, without touching how long it stays signed in. */
export async function markPasskeyDevice(id: string) {
  await update('devices', { method: 'passkey' }, { id });
}
export async function revokeDevice(id: string, accountId?: string) {
  const where: Record<string, string | null> = { id, revoked_at: null };
  if (accountId) where.account_id = accountId;
  return update('devices', { revoked_at: Date.now() }, where);
}
export async function revokeAccountDevices(accountId: string) {
  await update('devices', { revoked_at: Date.now() }, { account_id: accountId, revoked_at: null });
}
export async function revokeAllDevices() {
  await update('devices', { revoked_at: Date.now() }, { revoked_at: null });
}

export async function savePasskey(passkey: Passkey) {
  await insert('passkeys', { ...passkey });
}
export async function findPasskey(id: string) {
  const [passkey] = await select<Passkey>('passkeys', 'id', id, passkeyRow);
  return passkey || null;
}
export async function listPasskeys(accountId: string) {
  return select<Passkey>('passkeys', 'account_id', accountId, passkeyRow);
}
/** Counter updates are conditional so a replayed assertion cannot race a newer one. */
export async function usePasskey(passkey: Passkey, counter: number) {
  return update(
    'passkeys',
    { counter, last_used_at: Date.now() },
    { id: passkey.id, counter: passkey.counter },
  );
}
export async function deletePasskey(id: string, accountId: string) {
  const passkey = await findPasskey(id);
  if (!passkey || passkey.account_id !== accountId) return false;
  await remove('passkeys', 'id', id);
  return true;
}
/**
 * Remove every way an account could sign in without a password, and the unused links it
 * made for relatives it was trusted to help.
 */
export async function forgetAccount({ id: accountId, username }: { id: string; username: string }) {
  for (const helped of await select<{ account_id: string }>('helpers', 'helper_id', accountId))
    for (const invite of await select<Invite>('invites', 'account_id', helped.account_id))
      if (!invite.used_at && invite.created_by === helperCreator(username))
        await remove('invites', 'id', invite.id);
  await cancelInvites(accountId);
  await revokeAccountDevices(accountId);
  await remove('passkeys', 'account_id', accountId);
  await remove('recovery_codes', 'account_id', accountId);
  await remove('helpers', 'account_id', accountId);
  await remove('helpers', 'helper_id', accountId);
  await remove('access_events', 'account_id', accountId);
}
export function deviceLabel(userAgent: string | null) {
  const ua = userAgent || '';
  const system = /iPhone/.test(ua)
    ? 'iPhone'
    : /iPad/.test(ua)
      ? 'iPad'
      : /Android/.test(ua)
        ? 'Android'
        : /Windows/.test(ua)
          ? 'Windows'
          : /Mac OS X/.test(ua)
            ? 'Mac'
            : /Linux/.test(ua)
              ? 'Linux'
              : '';
  const browser = /SamsungBrowser/.test(ua)
    ? 'Samsung Internet'
    : /Edg\//.test(ua)
      ? 'Edge'
      : /Firefox\//.test(ua)
        ? 'Firefox'
        : /Chrome\//.test(ua)
          ? 'Chrome'
          : /Safari\//.test(ua)
            ? 'Safari'
            : '';
  return [system, browser].filter(Boolean).join(' · ') || 'Perangkat';
}
