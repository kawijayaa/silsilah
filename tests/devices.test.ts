import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import os from 'node:os';
import {
  acceptInvite,
  checkDeviceToken,
  createDevice,
  createInvite,
  DEVICE_POLICY,
  deviceActive,
  findDevice,
  findInvite,
  forgetAccount,
  listDevices,
  revokeAccountDevices,
  revokeDevice,
  rotateDevice,
  markPasskeyDevice,
} from '../src/lib/devices';
import {
  ADMIN_SESSION_MS,
  decodeSession,
  isFresh,
  newSession,
  sessionValid,
  signSession,
} from '../src/lib/auth';
import { seedFamily } from '../src/lib/seed';

const SECRET = 'test-secret';
let directory: string;
beforeEach(async () => {
  directory = await mkdtemp(path.join(os.tmpdir(), 'silsilah-devices-'));
  vi.stubEnv('SILSILAH_DATA_DIR', directory);
  vi.stubEnv('VERCEL', '');
  vi.stubEnv('NETLIFY', '');
  vi.stubEnv('SUPABASE_URL', '');
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', '');
});
afterEach(async () => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  await rm(directory, { recursive: true, force: true });
});

it('invite links work once, store only a hash, and are replaced by newer invites', async () => {
  const first = await createInvite('account-1', 'admin');
  expect(first.invite.token_hash).not.toContain(first.token);
  const second = await createInvite('account-1', 'admin');
  expect(await findInvite(first.token)).toBeNull();
  const invite = (await findInvite(second.token))!;
  expect(invite.account_id).toBe('account-1');
  const { device } = await acceptInvite(invite, 'Android · Chrome');
  expect(device.method).toBe('invite');
  await expect(acceptInvite(invite, 'Another phone')).rejects.toMatchObject({ status: 410 });
  expect(await findInvite(second.token)).toBeNull();
  expect(await findInvite('not-a-token')).toBeNull();
});

it('invites expire after three days', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  const { token } = await createInvite('account-1', 'admin');
  vi.setSystemTime(Date.now() + 3 * 86400000 + 1);
  expect(await findInvite(token)).toBeNull();
});

it('rotation keeps the old token until the new one is seen, then rejects copies of it', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  const { device, token } = await createDevice('account-1', 'invite', 'Phone');
  const next = (await rotateDevice(device, SECRET))!;
  // The response carrying the new token may be lost: the old one still works.
  expect(await checkDeviceToken((await findDevice(device.id))!, token)).toBe(true);
  expect(await checkDeviceToken((await findDevice(device.id))!, next)).toBe(true);
  // Requests already in flight with the old token succeed briefly...
  expect(await checkDeviceToken((await findDevice(device.id))!, token)).toBe(true);
  vi.setSystemTime(Date.now() + 61000);
  // ...but a copied old cookie stops working once the real device has moved on.
  expect(await checkDeviceToken((await findDevice(device.id))!, token)).toBe(false);
  expect(await checkDeviceToken((await findDevice(device.id))!, next)).toBe(true);
  expect(await checkDeviceToken((await findDevice(device.id))!, 'forged')).toBe(false);
});

it('device sessions slide while used, stop when idle or past the cap, and can be revoked alone', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  const start = Date.now();
  const { device, token } = await createDevice('account-1', 'invite', 'Phone');
  const other = await createDevice('account-1', 'invite', 'Tablet');
  vi.setSystemTime(start + 20 * 86400000);
  expect(await checkDeviceToken((await findDevice(device.id))!, token)).toBe(true);
  vi.setSystemTime(start + 45 * 86400000);
  // Used on day 20, so still inside the 30-day idle window on day 45.
  expect(deviceActive((await findDevice(device.id))!)).toBe(true);
  expect(deviceActive((await findDevice(other.device.id))!)).toBe(false);
  vi.setSystemTime(start + DEVICE_POLICY.personal.absolute + 1);
  expect(deviceActive((await findDevice(device.id))!)).toBe(false);
  vi.setSystemTime(start);
  expect(await revokeDevice(device.id, 'someone-else')).toBe(false);
  expect(await revokeDevice(device.id, 'account-1')).toBe(true);
  expect(deviceActive((await findDevice(device.id))!)).toBe(false);
  expect((await listDevices('account-1')).map((d) => d.id)).toEqual([other.device.id]);
  await forgetAccount({ id: 'account-1', username: 'relative' });
  expect(await listDevices('account-1')).toEqual([]);
});

it('adding a passkey never shortens how long the device stays signed in', async () => {
  const { device } = await createDevice('account-1', 'invite', 'Phone');
  await markPasskeyDevice(device.id);
  expect(await findDevice(device.id)).toEqual({ ...device, method: 'passkey' });
  const borrowed = await createDevice('account-1', 'passkey', 'Laptop', undefined, 'borrowed');
  expect(borrowed.device.idle_ms).toBe(DEVICE_POLICY.borrowed.idle);
  expect(borrowed.device.expires_at).toBeLessThanOrEqual(Date.now() + 7 * 86400000);
});

it('session rules: short admin sessions, device sessions bound to accounts, no shared family login, freshness', () => {
  const family = seedFamily(0);
  const admin = newSession('admin', family.viewerEpoch, true);
  expect(admin.exp - Date.now()).toBeLessThanOrEqual(ADMIN_SESSION_MS);
  const shared = newSession('family', family.viewerEpoch, true);
  expect(isFresh(shared)).toBe(true);
  expect(isFresh({ authAt: Date.now() - 16 * 60000 })).toBe(false);
  expect(isFresh({})).toBe(false);
  // A family session without a stored account is never accepted.
  expect(decodeSession(signSession(shared))).toBeNull();
  const device = {
    ...shared,
    userId: 'account-1',
    credentialVersion: '',
    deviceId: 'device-1',
    deviceToken: 'token',
  };
  expect(decodeSession(signSession(device))?.deviceId).toBe('device-1');
  // A device session must belong to a family account.
  expect(decodeSession(signSession({ ...device, userId: undefined }))).toBeNull();
  expect(decodeSession(signSession({ ...device, role: 'admin' }))).toBeNull();
  // Ending password sessions does not sign out personal devices.
  family.viewerEpoch++;
  expect(sessionValid(device, family)).toBe(true);
  expect(sessionValid({ ...shared, userId: 'account-2' }, family)).toBe(false);
});

it('renewals from several tabs return one token, whichever response arrives last', async () => {
  const { device, token } = await createDevice('account-1', 'invite', 'Phone');
  const [first, second] = await Promise.all([
    rotateDevice(device, SECRET),
    rotateDevice(device, SECRET),
  ]);
  expect(second).toBe(first);
  expect(first).not.toBe(token);
  expect(await checkDeviceToken((await findDevice(device.id))!, first!)).toBe(true);
  // A renewal that started before the promotion must not replace the promoted token.
  expect(await rotateDevice(device, SECRET)).toBeNull();
  expect(await checkDeviceToken((await findDevice(device.id))!, first!)).toBe(true);
  const next = await rotateDevice((await findDevice(device.id))!, SECRET);
  expect(next).not.toBe(first);
  expect(await rotateDevice((await findDevice(device.id))!, 'other-secret')).not.toBe(next);
});
it('signs out every device of an account, beyond the page limit, and keeps other accounts', async () => {
  const template = (await createDevice('account-1', 'passkey', 'Phone')).device;
  const db = new DatabaseSync(path.join(directory, 'devices.sqlite'));
  const keys = Object.keys(template) as (keyof typeof template)[];
  const insert = db.prepare(
    `INSERT INTO devices (${keys.join(',')}) VALUES (${keys.map(() => '?').join(',')})`,
  );
  db.exec('BEGIN');
  for (let i = 0; i < 204; i++)
    insert.run(...keys.map((key) => (key === 'id' ? `device-${i}` : template[key])));
  db.exec('COMMIT');
  const other = await createDevice('account-2', 'passkey', 'Tablet');
  await revokeAccountDevices('account-1');
  const { active } = db
    .prepare('SELECT COUNT(*) AS active FROM devices WHERE account_id=? AND revoked_at IS NULL')
    .get('account-1') as { active: number };
  db.close();
  expect(active).toBe(0);
  const fresh = await createDevice('account-1', 'passkey', 'New phone');
  expect((await listDevices('account-1')).map((d) => d.id)).toEqual([fresh.device.id]);
  expect((await listDevices('account-2')).map((d) => d.id)).toEqual([other.device.id]);
});
