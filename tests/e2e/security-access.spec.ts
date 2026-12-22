import { expect, test } from '@playwright/test';
import { rm } from 'node:fs/promises';
import path from 'node:path';

const origin = 'http://127.0.0.1:3100';
const headers = { Origin: origin };

test('anonymous and tampered sessions cannot read protected endpoints or pages', async ({
  request,
}) => {
  const endpoints = [
    ...[
      'silsilah',
      'cari',
      'profil',
      'foto',
      'hubungan',
      'info',
      'arsip',
      'ekspor',
      'ulang-tahun',
    ].map((kind) => `/api/keluarga?jenis=${kind}&id=siti`),
    '/api/foto?foto=storage:profiles/' + 'a'.repeat(64) + '.webp',
    '/api/akun',
    '/api/nama',
    '/api/permintaan',
  ];
  for (const Cookie of ['', 'silsilah_session=eyJyb2xlIjoiYWRtaW4ifQ.invalid']) {
    for (const endpoint of endpoints) {
      const response = await request.get(endpoint, {
        headers: { Cookie, 'If-None-Match': '*' },
      });
      expect(response.status(), endpoint).toBe(401);
      expect(response.headers()['cache-control']).toContain('no-store');
    }
    for (const endpoint of [
      '/',
      '/ulang-tahun',
      '/kelola',
      '/permintaan',
      '/permintaan/unknown',
      '/masuk/siapa',
    ]) {
      const response = await request.get(endpoint, { headers: { Cookie }, maxRedirects: 0 });
      // A redirect after streaming begins is carried in the HTML/RSC payload.
      if (response.status() === 307) {
        expect(response.headers().location).toMatch(
          endpoint === '/' ? /^\/masuk$/ : /^\/masuk\?lanjut=%2F/,
        );
      } else {
        expect(response.status(), endpoint).toBe(200);
        const html = await response.text();
        expect(html).toContain('NEXT_REDIRECT');
        expect(html).toContain('/masuk');
        expect(html).not.toContain('Aditya Pratama');
        expect(html).not.toContain('initialMeta');
      }
    }
  }
});

test('family sessions cannot access administrator reads or mutations', async ({ request }) => {
  expect(
    (
      await request.post('/api/sesi', {
        headers,
        data: { username: 'keluarga', password: 'keluarga123' },
      })
    ).status(),
  ).toBe(200);
  for (const endpoint of [
    '/api/akun',
    '/api/nama',
    '/api/keluarga?jenis=ekspor',
    '/api/keluarga?jenis=arsip',
  ]) {
    expect((await request.get(endpoint)).status(), endpoint).toBe(403);
  }
  for (const endpoint of [
    '/api/akun',
    '/api/anggota',
    '/api/cabang',
    '/api/akses',
    '/api/impor',
    '/api/nama',
  ]) {
    expect((await request.post(endpoint, { headers, data: {} })).status(), endpoint).toBe(403);
  }
  expect((await request.delete('/api/sesi', { headers })).status()).toBe(200);
  expect((await request.get('/api/keluarga')).status()).toBe(401);
});

test('rotating forwarding headers cannot bypass login limits', async ({ request }) => {
  const data = { username: 'admin', password: 'deliberately-incorrect' };
  const blocked = { ...headers, 'X-Forwarded-For': '192.0.2.210' };
  // The preceding account tests also exercise incorrect passwords. Reset only
  // this suite's isolated counter file before/after intentionally locking it.
  const file = path.join(process.cwd(), '.data', 'e2e', 'login-limits.sqlite');
  await rm(file, { force: true });
  try {
    for (let attempt = 0; attempt < 10; attempt++) {
      expect((await request.post('/api/sesi', { headers: blocked, data })).status()).toBe(401);
    }
    const rejected = await request.post('/api/sesi', {
      headers: {
        ...headers,
        'X-Forwarded-For': '192.0.2.211',
        'X-Vercel-Forwarded-For': '192.0.2.212',
      },
      data,
    });
    expect(rejected.status()).toBe(429);
    expect(Number(rejected.headers()['retry-after'])).toBeGreaterThan(0);
    expect(rejected.headers()['cache-control']).toContain('no-store');
    expect(
      (
        await request.post('/api/sesi', {
          headers,
          data: { username: 'another-account', password: 'wrong' },
        })
      ).status(),
    ).toBe(429);
  } finally {
    await rm(file, { force: true });
  }
});
