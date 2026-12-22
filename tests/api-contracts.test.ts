import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { NextRequest } from 'next/server';
import type { Session } from '../src/lib/types';

const jar = vi.hoisted(() => ({ value: '' }));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => ({ value: jar.value }) }) }));
import { deviceSession, newSession, signSession } from '../src/lib/auth';
import { createAccount } from '../src/lib/accounts';
import { createDevice, deviceActive, findDevice } from '../src/lib/devices';
import { mutateFamily, readFamily } from '../src/lib/store';
import { GET as family } from '../src/app/api/keluarga/route';
import { POST as people } from '../src/app/api/anggota/route';
import { POST as accounts } from '../src/app/api/akun/route';
import { DELETE as logout } from '../src/app/api/sesi/route';
import { POST as renew } from '../src/app/api/sesi/perpanjang/route';

const origin = 'http://localhost:3000';
let directory: string;
beforeEach(async () => {
  directory = await mkdtemp(path.join(os.tmpdir(), 'silsilah-api-'));
  for (const name of ['VERCEL', 'NETLIFY', 'SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY'])
    vi.stubEnv(name, '');
  vi.stubEnv('SILSILAH_DATA_DIR', directory);
  vi.stubEnv('DEMO_MODE', 'true');
  signIn(newSession('admin', 1, false));
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(directory, { recursive: true, force: true });
});
const signIn = (session: Session) => (jar.value = signSession(session));
const read = async (query: string) =>
  (await family(new NextRequest(`${origin}/api/keluarga?${query}`))).json();
const request = (url: string, method: string, data?: object) =>
  new NextRequest(origin + url, {
    method,
    headers: { origin, host: 'localhost:3000', cookie: `silsilah_session=${jar.value}` },
    ...(data ? { body: JSON.stringify(data) } : {}),
  });
async function phone() {
  const account = await createAccount({
    username: 'relative',
    password_hash: 'hash',
    role: 'family',
    member_id: 'siti',
  });
  const { device, token } = await createDevice(account.id, 'invite', 'Phone');
  return { account, device, session: deviceSession(account, device, token, 1, 'siti') };
}

test('depth 0 loads every generation while a missing depth stays at two', async () => {
  const shown = async (depth: string) =>
    (await read(`fokus=siti&acuan=siti&tampilan=leluhur${depth}`)).people.map(
      (person: { id: string }) => person.id,
    );
  expect(await shown('')).not.toContain('hasan');
  expect(await shown('&generasi=0')).toContain('hasan');
  expect(await shown('&generasi=2')).toEqual(await shown(''));
});
test('an empty family returns an empty tree and no starting person', async () => {
  await mutateFamily((f) => {
    f.people = [];
    f.parents = [];
    f.partners = [];
  });
  for (const query of ['', 'fokus=&acuan=', 'fokus=&acuan=&tampilan=dekat&generasi=0'])
    expect(await read(query)).toMatchObject({ people: [], parents: [], count: 0, shown: 0 });
  expect(await read('jenis=info&acuan=&fokus=')).toMatchObject({ startingPerson: null, count: 0 });
});
test('removing a relationship records both names, and history is searchable in English', async () => {
  const link = (await readFamily()).parents.find(
    (e) => e.parent === 'rahmat' && e.child === 'siti',
  )!;
  await people(request('/api/anggota', 'POST', { action: 'unlink', linkId: link.id }));
  const { entries } = await read('jenis=riwayat&kata=removed');
  expect(entries[0]).toMatchObject({
    action: 'Menghapus hubungan Rahmat Wiratama → Siti Nurhaliza',
    person: 'siti',
  });
  expect((await read('jenis=riwayat&kata=menghapus')).total).toBe(1);
});
test('signing out revokes the device without rewriting the family record', async () => {
  const { device, session } = await phone();
  const { revision } = await readFamily();
  signIn(session);
  expect((await logout(request('/api/sesi', 'DELETE'))).status).toBe(200);
  expect(deviceActive((await findDevice(device.id))!)).toBe(false);
  expect((await readFamily()).revision).toBe(revision);
  expect((await renew(request('/api/sesi/perpanjang', 'POST'))).status).toBe(401);
});
test('a password reset signs out devices; other account edits keep them', async () => {
  const { account, device } = await phone();
  const save = async (version: number, change: object) => {
    const response = await accounts(
      request('/api/akun', 'POST', {
        action: 'update',
        id: account.id,
        version,
        role: 'family',
        ...change,
      }),
    );
    expect(response.status).toBe(200);
    return (await response.json()).account;
  };
  const edited = await save(1, { memberIds: ['siti', 'naufal'] });
  expect(edited).toMatchObject({ member_ids: ['siti', 'naufal'], member_id: 'siti' });
  expect(deviceActive((await findDevice(device.id))!)).toBe(true);
  const reset = await save(edited.version, { password: 'a-new-password' });
  expect(reset).toMatchObject({ member_ids: ['siti', 'naufal'] });
  expect(deviceActive((await findDevice(device.id))!)).toBe(false);
});
