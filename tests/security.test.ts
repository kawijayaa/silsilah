import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  equalUsername,
  decodeSession,
  newSession,
  passwordHash,
  sessionValid,
  signSession,
  verifyPassword,
} from '../src/lib/auth';
import { assertParentLink, personSchema, validateDate } from '../src/lib/validation';
import { seedFamily } from '../src/lib/seed';
import { sameOrigin } from '../src/lib/auth';
import { NextRequest } from 'next/server';

describe('server-side session boundaries', () => {
  it('matches environment usernames consistently with database usernames', () => {
    expect(equalUsername(' Admin ', 'admin')).toBe(true);
    expect(equalUsername('ADMIN', ' admin ')).toBe(true);
    expect(equalUsername('different', 'admin')).toBe(false);
  });
  it('rejects forged/tampered and expired cookies', () => {
    const s = {
        ...newSession('family', 1, false),
        userId: 'account-1',
        username: 'member',
        credentialVersion: 'account-version',
      },
      signed = signSession(s);
    expect(decodeSession(signed)?.role).toBe('family');
    expect(decodeSession(signed + 'broken')).toBeNull();
    expect(decodeSession(signSession({ ...s, exp: Date.now() - 1 }))).toBeNull();
    const pieces = signed.split('.');
    const forged = Buffer.from(JSON.stringify({ ...s, role: 'admin' })).toString('base64url');
    expect(decodeSession(`${forged}.${pieces[1]}`)).toBeNull();
  });
  it('revokes all viewer sessions without invalidating admin accounts', () => {
    const f = seedFamily(0),
      viewer = newSession('family', f.viewerEpoch, false),
      admin = newSession('admin', f.viewerEpoch, false);
    expect(sessionValid(viewer, f)).toBe(true);
    f.viewerEpoch++;
    expect(sessionValid(viewer, f)).toBe(false);
    expect(sessionValid(admin, f)).toBe(true);
    f.revokedSessions.push({ id: admin.id, expires: admin.exp });
    expect(sessionValid(admin, f)).toBe(false);
  });
  it('stores bcrypt hashes and verifies passwords', async () => {
    const hash = await passwordHash('new-family-password');
    expect(hash).not.toContain('new-family-password');
    expect(await verifyPassword('new-family-password', hash)).toBe(true);
    expect(await verifyPassword('wrong', hash)).toBe(false);
    expect(await passwordHash('new-family-password')).not.toBe(hash);
  });
});

describe('authoritative relationship and profile validation', () => {
  it('rejects ancestry cycles, self links, missing members and duplicates', () => {
    const f = seedFamily(0);
    expect(() => assertParentLink(f, 'siti', 'hasan', 'biological')).toThrow('lingkaran');
    expect(() => assertParentLink(f, 'siti', 'siti', 'biological')).toThrow('sendiri');
    expect(() => assertParentLink(f, 'missing', 'siti', 'biological')).toThrow('aktif');
    expect(() => assertParentLink(f, 'rahmat', 'siti', 'biological')).toThrow('sudah ada');
    expect(() => assertParentLink(f, 'hasan', 'rani', 'adoptive')).not.toThrow();
  });
  it('accepts partial historical DOB and rejects impossible/future dates', () => {
    expect(() => validateDate('1832')).not.toThrow();
    expect(() => validateDate('2000-02-29')).not.toThrow();
    expect(() => validateDate('2001-02-29')).toThrow();
    expect(() => validateDate('2020-13')).toThrow();
    expect(() => validateDate('2999')).toThrow();
    const p = seedFamily(0).people[0];
    expect(personSchema.parse(p).name).toBe(p.name);
    expect(() => personSchema.parse({ ...p, name: ' ' })).toThrow();
    expect(() => personSchema.parse({ ...p, interests: Array(31).fill('Musik') })).toThrow();
  });
});

describe('origin checks behind a local Docker bind hostname', () => {
  afterEach(() => vi.unstubAllEnvs());
  it('accepts only the configured public address when a proxy rewrites Host', () => {
    const request = (origin: string) =>
      new NextRequest('http://app:3000/api/sesi', { headers: { host: 'app:3000', origin } });
    expect(sameOrigin(request('https://silsilah.example'))).toBe(false);
    vi.stubEnv('APP_ORIGIN', 'https://silsilah.example/');
    expect(sameOrigin(request('https://silsilah.example'))).toBe(true);
    expect(sameOrigin(request('http://silsilah.example'))).toBe(false);
    expect(sameOrigin(request('https://evil.example'))).toBe(false);
    // An address without https:// has no usable origin and must not match "null".
    vi.stubEnv('APP_ORIGIN', 'silsilah.example:443');
    expect(sameOrigin(request('null'))).toBe(false);
    expect(sameOrigin(request('http://app:3000'))).toBe(true);
  });
  it('accepts the browser-facing origin and rejects foreign origins or ports', () => {
    const request = (origin?: string) =>
      new NextRequest('http://0.0.0.0:3000/api/sesi', {
        headers: { host: 'localhost:3000', ...(origin ? { origin } : {}) },
      });
    expect(sameOrigin(request('http://localhost:3000'))).toBe(true);
    expect(sameOrigin(request('http://evil.example'))).toBe(false);
    expect(sameOrigin(request('http://localhost:4000'))).toBe(false);
    expect(sameOrigin(request())).toBe(false);
    expect(sameOrigin(request('null'))).toBe(false);
  });
});

it('bcrypt does not silently truncate long or multibyte passwords', async () => {
  const hash = await passwordHash('a'.repeat(72));
  expect(hash).toMatch(/^\$2b\$12\$/);
  expect(await verifyPassword('a'.repeat(72), hash)).toBe(true);
  expect(await verifyPassword('a'.repeat(72) + 'extra', hash)).toBe(false);
  await expect(passwordHash('é'.repeat(37))).rejects.toThrow('terlalu panjang');
});

it('request bodies stop being read once they exceed the route limit', async () => {
  const { body } = await import('../src/lib/http');
  let pulled = 0;
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      pulled++;
      controller.enqueue(new TextEncoder().encode('x'.repeat(1024)));
    },
  });
  const request = new NextRequest('http://localhost/api/sesi', {
    method: 'POST',
    body: stream,
    duplex: 'half',
  });
  await expect(body(request, 3000)).rejects.toMatchObject({ status: 413 });
  expect(pulled).toBeLessThan(10);
  const declared = new NextRequest('http://localhost/api/sesi', {
    method: 'POST',
    body: '{}',
    headers: { 'content-length': '999999' },
  });
  await expect(body(declared, 3000)).rejects.toMatchObject({ status: 413 });
  const ok = new NextRequest('http://localhost/api/sesi', { method: 'POST', body: '{"a":"é"}' });
  await expect(body(ok, 3000)).resolves.toEqual({ a: 'é' });
});
