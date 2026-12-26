import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { NextRequest } from 'next/server';
import type { Session } from '../src/lib/types';

const jar = vi.hoisted(() => ({ value: '' }));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => ({ value: jar.value }) }) }));
import { COOKIE, decodeSession, deviceSession, newSession, signSession } from '../src/lib/auth';
import { createAccount, findAccount, updateAccount } from '../src/lib/accounts';
import { createDevice, createInvite, listDevices } from '../src/lib/devices';
import { normalizeRecoveryCode, recordAccess } from '../src/lib/recovery';
import { mutateFamily, readFamily } from '../src/lib/store';
import {
  DELETE as accountDelete,
  POST as accounts,
  GET as accountList,
} from '../src/app/api/akun/route';
import { GET as family } from '../src/app/api/keluarga/route';
import { POST as devices } from '../src/app/api/perangkat/route';
import { POST as invites } from '../src/app/api/undangan/route';
import { GET as myAccessGet, POST as myAccess } from '../src/app/api/akses-saya/route';
import { POST as passkeys } from '../src/app/api/kunci-sandi/route';
import { POST as requests } from '../src/app/api/permintaan/route';
import { POST as recovery } from '../src/app/api/pemulihan/route';

const origin = 'http://localhost:3000';
let directory: string;
beforeEach(async () => {
  directory = await mkdtemp(path.join(os.tmpdir(), 'silsilah-recovery-'));
  for (const name of ['VERCEL', 'NETLIFY', 'SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY'])
    vi.stubEnv(name, '');
  vi.stubEnv('SILSILAH_DATA_DIR', directory);
  vi.stubEnv('DEMO_MODE', 'true');
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(directory, { recursive: true, force: true });
});
const signIn = (session: Session) => (jar.value = signSession(session));
const asAdmin = () => signIn(newSession('admin', 1, false));
const post = (handler: (req: NextRequest) => Promise<Response>, data: object) =>
  handler(
    new NextRequest(`${origin}/api`, {
      method: 'POST',
      headers: { origin, host: 'localhost:3000', cookie: `${COOKIE}=${jar.value}` },
      body: JSON.stringify(data),
    }),
  );
async function relative(username: string, members: string[], password = '') {
  const account = await createAccount({
    username,
    password_hash: password,
    role: 'family',
    member_id: members.length === 1 ? members[0] : null,
    member_ids: members,
  });
  const { device, token } = await createDevice(account.id, 'invite', 'Phone');
  const session = deviceSession(account, device, token, 1, members[0]);
  return { account, device, session, stale: { ...session, authAt: Date.now() - 3600000 } };
}
const cookieOf = (response: Response) =>
  decodeSession(decodeURIComponent(response.headers.get('set-cookie')!.split(/=(.*?);/)[1]));

test('a recovery code is forgiving to type, works once, and tells the other devices', async () => {
  const elder = await relative('elder', ['siti']);
  asAdmin();
  const { code } = await (
    await post(devices, { action: 'create-code', accountId: elder.account.id })
  ).json();
  expect(code).toMatch(/^[0-9A-Z]{4}(-[0-9A-Z]{4}){3}$/);
  jar.value = '';
  const typed = code.toLowerCase().replace(/-/g, ' ').replace(/0/g, 'o').replace(/1/g, 'l');
  expect(normalizeRecoveryCode(typed)).toBe(code.replace(/-/g, ''));
  expect(await (await post(recovery, { action: 'inspect', code: typed })).json()).toEqual({
    name: 'Siti Nurhaliza',
  });
  const accepted = await post(recovery, { action: 'accept', code: typed });
  expect(accepted.status).toBe(200);
  const session = cookieOf(accepted)!;
  expect(session.userId).toBe(elder.account.id);
  expect((await post(recovery, { action: 'accept', code })).status).toBe(410);
  expect((await post(recovery, { action: 'inspect', code: 'AAAA' })).status).toBe(410);
  // The old phone hears about it; the new one caused it.
  const summary = async () =>
    (await (await myAccessGet(new NextRequest(`${origin}/api?baru=1`))).json()).events.map(
      (event: { kind: string }) => event.kind,
    );
  signIn(elder.session);
  expect(await summary()).toContain('device-recovery');
  signIn(session);
  expect(await summary()).not.toContain('device-recovery');
  expect((await readFamily()).audit.at(-1)?.action).toContain('kode pemulihan');
});
test('two people using one code at the same moment get one sign-in', async () => {
  const elder = await relative('elder', ['siti']);
  asAdmin();
  const { code } = await (
    await post(devices, { action: 'create-code', accountId: elder.account.id })
  ).json();
  jar.value = '';
  const results = await Promise.all([
    post(recovery, { action: 'accept', code }),
    post(recovery, { action: 'accept', code }),
  ]);
  expect(results.map((r) => r.status).sort()).toEqual([200, 410]);
});
test('only a chosen helper with a fresh check can let a relative in', async () => {
  const elder = await relative('elder', ['siti']);
  const helper = await relative('helper', ['adi']);
  const help = { action: 'help', id: elder.account.id };
  signIn(helper.session);
  expect((await post(myAccess, help)).status).toBe(403);
  asAdmin();
  const set = (helperIds: string[]) =>
    post(devices, { action: 'set-helpers', accountId: elder.account.id, helperIds });
  expect((await set([elder.account.id])).status).toBe(400);
  expect((await set([helper.account.id])).status).toBe(200);
  signIn(helper.stale);
  expect(await (await post(myAccess, help)).json()).toMatchObject({ code: 'reauth' });
  signIn(helper.session);
  const { token, expiresAt } = await (await post(myAccess, help)).json();
  expect(expiresAt - Date.now()).toBeLessThanOrEqual(30 * 60000);
  // Helping is one-way.
  signIn(elder.session);
  expect((await post(myAccess, { action: 'help', id: helper.account.id })).status).toBe(403);
  // Withdrawing trust also withdraws a link that has not been used.
  asAdmin();
  await set([]);
  jar.value = '';
  expect((await post(invites, { action: 'accept', token })).status).toBe(410);
  asAdmin();
  await set([helper.account.id]);
  signIn(helper.session);
  const again = await (await post(myAccess, help)).json();
  jar.value = '';
  expect((await post(invites, { action: 'accept', token: again.token })).status).toBe(200);
  signIn(elder.session);
  const mine = await (await myAccessGet(new NextRequest(`${origin}/api`))).json();
  expect(mine.events[0]).toMatchObject({ kind: 'device-helper', actor: 'helper' });
  expect(mine.helpers).toEqual([{ accountId: helper.account.id, name: 'Aditya Pratama' }]);
});
test('a helper who loses access leaves no working link behind', async () => {
  const elder = await relative('elder', ['siti']);
  for (const how of ['disable', 'promote', 'delete']) {
    const helper = await relative(`helper-${how}`, ['adi'], 'some-hash');
    asAdmin();
    await post(devices, {
      action: 'set-helpers',
      accountId: elder.account.id,
      helperIds: [helper.account.id],
    });
    signIn(helper.session);
    const { token } = await (await post(myAccess, { action: 'help', id: elder.account.id })).json();
    asAdmin();
    const { id, version } = helper.account;
    const response = await (how === 'delete'
      ? post(accountDelete, { id, version })
      : post(accounts, {
          action: 'update',
          id,
          version,
          role: how === 'promote' ? 'admin' : 'family',
          active: how !== 'disable',
        }));
    expect(response.status).toBe(200);
    jar.value = '';
    expect((await post(invites, { action: 'accept', token })).status).toBe(410);
  }
  // An admin's own invite for the relative is not the helper's to lose.
  const helper = await relative('last', ['adi']);
  asAdmin();
  await post(devices, {
    action: 'set-helpers',
    accountId: elder.account.id,
    helperIds: [helper.account.id],
  });
  const { token } = await createInvite(elder.account.id, 'admin');
  await post(accountDelete, { id: helper.account.id, version: helper.account.version });
  jar.value = '';
  expect((await post(invites, { action: 'accept', token })).status).toBe(200);
});
test('answering a sign-in notice settles only the events it showed', async () => {
  const elder = await relative('elder', ['siti']);
  const second = await createDevice(elder.account.id, 'invite', 'Second');
  const other = deviceSession(elder.account, second.device, second.token, 1, 'siti');
  await recordAccess(elder.account.id, 'device-invite', 'admin', 'Second', second.device.id);
  for (let i = 0; i < 6; i++) await recordAccess(elder.account.id, 'code', 'admin', '');
  const waiting = async (session: Session): Promise<string[]> => {
    signIn(session);
    const { events } = await (await myAccessGet(new NextRequest(`${origin}/api?baru=1`))).json();
    return events.map((event: { id: string }) => event.id);
  };
  const shown = await waiting(other);
  expect(shown).toHaveLength(5);
  expect((await post(myAccess, { action: 'seen', ids: shown })).status).toBe(200);
  expect(await waiting(other)).toHaveLength(1);
  // The first phone is still asked about the second one's sign-in.
  expect(await waiting(elder.session)).toHaveLength(2);
  const stranger = await relative('stranger', ['adi']);
  const left = await waiting(elder.session);
  signIn(stranger.session);
  await post(myAccess, { action: 'seen', ids: left });
  expect(await waiting(elder.session)).toEqual(left);
});
test('an account cannot become an active family account without a member', async () => {
  const admin = await createAccount({
    username: 'second-admin',
    password_hash: 'hash',
    role: 'admin',
    member_id: null,
  });
  asAdmin();
  const change = async (values: object) => {
    const { id, version } = (await findAccount(admin.id))!;
    return (await post(accounts, { action: 'update', id, version, role: 'family', ...values }))
      .status;
  };
  expect(await change({})).toBe(400);
  expect((await findAccount(admin.id))!.role).toBe('admin');
  expect(await change({ active: false })).toBe(200);
  expect(await change({ active: true })).toBe(400);
  expect(await change({ active: true, memberIds: ['siti'] })).toBe(200);
  // An active account from before this rule can still get a new password.
  await updateAccount((await findAccount(admin.id))!, { member_ids: null, member_id: null });
  expect(await change({ password: 'a-new-password' })).toBe(200);
});
test('people can only sign out their own devices', async () => {
  const elder = await relative('elder', ['siti']);
  const other = await relative('other', ['adi']);
  signIn(other.stale);
  expect((await post(myAccess, { action: 'revoke', id: elder.device.id })).status).toBe(404);
  const second = await createDevice(other.account.id, 'invite', 'Stranger');
  expect((await post(myAccess, { action: 'revoke', id: second.device.id })).status).toBe(200);
  expect(await listDevices(other.account.id)).toHaveLength(1);
  expect(await listDevices(elder.account.id)).toHaveLength(1);
});
test('a phone without a password or passkey can propose, but an old sign-in never skips review', async () => {
  await mutateFamily((f) => void (f.autoApproveRequests = true));
  const { stale, session } = await relative('elder', ['siti', 'adi']);
  const person = (await readFamily()).people.find((p) => p.id === 'siti')!;
  const { id: _id, archived: _archived, branchIds: _branches, ...values } = person;
  const submit = (occupation: string, version: number) =>
    post(requests, { action: 'submit', id: 'siti', person: { ...values, occupation, version } });
  signIn(stale);
  const waiting = await submit('Penjahit', person.version);
  expect(await waiting.json()).toMatchObject({ status: 'pending' });
  const [request] = (await readFamily()).profileRequests!;
  expect(request.actingPersonId).toBe('siti');
  await mutateFamily((f) => void (f.profileRequests = []));
  signIn(session);
  expect(await (await submit('Guru', person.version)).json()).toMatchObject({ status: 'approved' });
});
test('an unlinked account can look but not propose', async () => {
  const { account, session } = await relative('viewer', ['siti']);
  await updateAccount((await findAccount(account.id))!, { member_ids: null }, false);
  signIn({ ...session, personId: 'siti' });
  expect((await family(new NextRequest(`${origin}/api/keluarga?jenis=info`))).status).toBe(200);
  for (const target of [{ id: 'siti' }, { link: { of: 'siti', as: 'child' } }])
    expect(
      (await post(requests, { action: 'submit', ...target, person: { name: 'X', version: 1 } }))
        .status,
    ).toBe(403);
});
test('a first passkey can be added late from the phone itself, but not by households', async () => {
  const start = async (session: Session) => {
    signIn(session);
    const response = await post(passkeys, { action: 'register-options' });
    return { status: response.status, body: await response.json() };
  };
  const elder = await relative('elder', ['siti']);
  const late = await start(elder.stale);
  expect(late.body.options.authenticatorSelection.authenticatorAttachment).toBe('platform');
  const withPassword = await relative('teen', ['naufal'], 'some-hash');
  expect((await start(withPassword.stale)).body.code).toBe('reauth');
  const household = await relative('home', ['adi', 'budi']);
  expect((await start(household.session)).status).toBe(403);
});
test("children's contact details stay within the family's own accounts", async () => {
  await mutateFamily((f) => {
    const child = f.people.find((p) => p.id === 'naufal')!;
    Object.assign(child, {
      dob: '2015-01-01',
      deceased: false,
      phone: '+62811111',
      email: 'a@b.c',
    });
  });
  const parentLink = (await readFamily()).parents.find((link) => link.child === 'naufal')!;
  const profile = async () =>
    (await family(new NextRequest(`${origin}/api/keluarga?jenis=profil&id=naufal`))).json();
  signIn((await relative('uncle', ['budi'])).session);
  const hidden = await profile();
  expect(hidden.contactsHidden).toBe(true);
  expect(JSON.stringify(hidden)).not.toMatch(/62811111|a@b\.c/);
  signIn((await relative('parent', [parentLink.parent])).session);
  expect((await profile()).person.phone).toBe('+62811111');
  asAdmin();
  expect((await profile()).person.phone).toBe('+62811111');
});
test('family accounts need a member, stay small, and can be created in bulk', async () => {
  asAdmin();
  const create = (memberIds?: string[] | null) =>
    post(accounts, { action: 'create', username: 'someone', role: 'family', memberIds });
  expect((await create()).status).toBe(400);
  expect((await create(null)).status).toBe(400);
  const ids = (await readFamily()).people.filter((p) => !p.archived).map((p) => p.id);
  expect((await create(ids.slice(0, 6))).status).toBe(400);
  const list = async () =>
    (
      await (await accountList(new NextRequest(`${origin}/api/akun?jenis=calon`))).json()
    ).people.map((p: { id: string }) => p.id);
  expect(await list()).toContain('siti');
  const made = await post(accounts, { action: 'bulk', personIds: ['siti', 'adi'] });
  expect(made.status).toBe(201);
  const { invites: links } = await made.json();
  expect(links).toHaveLength(2);
  expect(await list()).not.toContain('siti');
  expect((await post(accounts, { action: 'bulk', personIds: ['siti'] })).status).toBe(409);
  jar.value = '';
  expect((await post(invites, { action: 'accept', token: links[0].token })).status).toBe(200);
});
