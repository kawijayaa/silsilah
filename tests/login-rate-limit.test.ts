import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { reserveLoginAttempt } from '../src/lib/login-rate-limit';

const database = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock('../src/lib/supabase', () => ({ databaseClient: () => database }));
const secret = 'isolated-limiter-test-secret';
let directory: string;
beforeEach(async () => {
  directory = await mkdtemp(path.join(os.tmpdir(), 'silsilah-login-limits-'));
  vi.stubEnv('SILSILAH_DATA_DIR', directory);
  vi.stubEnv('VERCEL', '');
  vi.stubEnv('NETLIFY', '');
  vi.stubEnv('SUPABASE_URL', '');
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', '');
  database.rpc.mockReset();
});
afterEach(async () => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  await rm(directory, { recursive: true, force: true });
});

it('atomically reserves capacity before concurrent password checks and ignores spoofed local forwarding headers', async () => {
  const attempts = await Promise.allSettled(
    Array.from({ length: 30 }, (_, i) =>
      reserveLoginAttempt(
        new Headers({ 'x-forwarded-for': `192.0.2.${i + 1}` }),
        `user-${i}`,
        secret,
      ),
    ),
  );
  expect(attempts.filter((result) => result.status === 'fulfilled')).toHaveLength(10);
  for (const result of attempts.filter((result) => result.status === 'rejected')) {
    expect(result.reason).toMatchObject({ status: 429, retryAfter: expect.any(Number) });
  }
});

it('persists the limit across module reloads and releases only a successful attempt once', async () => {
  for (let i = 0; i < 9; i++) await reserveLoginAttempt(new Headers(), 'family', secret);
  const release = await reserveLoginAttempt(new Headers(), 'family', secret);
  await release();
  await release();
  vi.resetModules();
  const fresh = await import('../src/lib/login-rate-limit');
  await fresh.reserveLoginAttempt(new Headers(), 'family', secret);
  await expect(fresh.reserveLoginAttempt(new Headers(), 'family', secret)).rejects.toMatchObject({
    status: 429,
  });
});

it('expires fixed windows without extending lockout on rejected attempts; old releases cannot clear new failures', async () => {
  let now = 1_000_000;
  vi.spyOn(Date, 'now').mockImplementation(() => now);
  const oldRelease = await reserveLoginAttempt(new Headers(), 'family', secret);
  for (let i = 0; i < 9; i++) await reserveLoginAttempt(new Headers(), 'family', secret);
  now += 100_000;
  await expect(reserveLoginAttempt(new Headers(), 'family', secret)).rejects.toMatchObject({
    retryAfter: 200,
  });
  now += 200_001;
  for (let i = 0; i < 10; i++) await reserveLoginAttempt(new Headers(), 'family', secret);
  await oldRelease();
  await expect(reserveLoginAttempt(new Headers(), 'family', secret)).rejects.toMatchObject({
    status: 429,
  });
});

it('stores only keyed digests instead of usernames or client addresses', async () => {
  await reserveLoginAttempt(new Headers(), 'private-account-name', secret);
  const stored = (await readFile(path.join(directory, 'login-limits.sqlite'))).toString();
  expect(stored).not.toContain('private-account-name');
  expect(stored).not.toContain(secret);
});

function hosted() {
  vi.stubEnv('VERCEL', '1');
  vi.stubEnv('SUPABASE_URL', 'https://example.invalid');
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'test-only');
  database.rpc.mockImplementation(async (name, input) => ({
    error: null,
    data:
      name === 'reserve_family_login'
        ? {
            retryAfter: 0,
            receipt: input.p_keys.map((key: string) => ({ key, expires: Date.now() + 300_000 })),
          }
        : null,
  }));
}
const vercelHeaders = (ip: string) => new Headers({ 'x-vercel-forwarded-for': ip });

it('uses shared RPCs with Vercel IP and normalized account budgets, without sending raw identifiers', async () => {
  hosted();
  const headers = vercelHeaders('192.0.2.1');
  headers.set('x-forwarded-for', 'attacker-controlled');
  const release = await reserveLoginAttempt(headers, ' Family ', secret);
  const first = database.rpc.mock.calls[0][1];
  expect(first.p_limits.slice().sort((a: number, b: number) => a - b)).toEqual([10, 20]);
  await reserveLoginAttempt(vercelHeaders('192.0.2.1'), 'family', secret);
  expect(database.rpc.mock.calls[1][1]).toEqual(first);
  await reserveLoginAttempt(vercelHeaders('192.0.2.2'), 'family', secret);
  expect(
    database.rpc.mock.calls[2][1].p_keys.filter((key: string) => first.p_keys.includes(key)),
  ).toHaveLength(1);
  expect(JSON.stringify(database.rpc.mock.calls)).not.toContain('192.0.2.1');
  expect(JSON.stringify(database.rpc.mock.calls)).not.toContain('Family');
  await release();
  await release();
  expect(database.rpc.mock.calls.filter(([name]) => name === 'release_family_login')).toHaveLength(
    1,
  );
});

it('returns shared lockout decisions and fails closed on unavailable or malformed RPC responses', async () => {
  hosted();
  database.rpc.mockResolvedValueOnce({ error: null, data: { retryAfter: 123, receipt: [] } });
  await expect(
    reserveLoginAttempt(vercelHeaders('192.0.2.1'), 'family', secret),
  ).rejects.toMatchObject({ status: 429, retryAfter: 123 });
  for (const result of [
    { error: { code: 'missing-function' }, data: null },
    { error: null, data: {} },
  ]) {
    database.rpc.mockResolvedValueOnce(result);
    await expect(
      reserveLoginAttempt(vercelHeaders('192.0.2.1'), 'family', secret),
    ).rejects.toMatchObject({ status: 503 });
  }
});

it('rejects missing trusted IPs and never falls back to instance-local counters on Vercel', async () => {
  hosted();
  await expect(
    reserveLoginAttempt(new Headers({ 'x-forwarded-for': '192.0.2.1' }), 'family', secret),
  ).rejects.toMatchObject({ status: 503 });
  vi.stubEnv('SUPABASE_URL', '');
  await expect(
    reserveLoginAttempt(vercelHeaders('192.0.2.1'), 'family', secret),
  ).rejects.toMatchObject({ status: 503 });
  expect(database.rpc).not.toHaveBeenCalled();
});

it('keys self-hosted logins on an explicitly trusted proxy header so one client cannot lock out everyone', async () => {
  vi.stubEnv('TRUSTED_CLIENT_IP_HEADER', 'X-Real-IP');
  for (let i = 0; i < 10; i++)
    await reserveLoginAttempt(new Headers({ 'x-real-ip': '192.0.2.1' }), `user-${i}`, secret);
  await expect(
    reserveLoginAttempt(new Headers({ 'x-real-ip': '192.0.2.1' }), 'another', secret),
  ).rejects.toMatchObject({ status: 429 });
  await expect(
    reserveLoginAttempt(new Headers({ 'x-real-ip': '192.0.2.2' }), 'another', secret),
  ).resolves.toBeTypeOf('function');
  await expect(
    reserveLoginAttempt(new Headers({ 'x-forwarded-for': '192.0.2.3' }), 'another', secret),
  ).rejects.toMatchObject({ status: 503 });
});
