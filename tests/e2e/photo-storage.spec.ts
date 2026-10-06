import { expect, test } from '@playwright/test';

test('photo endpoints are private and migration is admin-only', async ({ browser }) => {
  const context = await browser.newContext();
  try {
    expect(
      (
        await context.request.get(
          'http://127.0.0.1:3100/api/photos?photo=storage:profiles/test.webp',
        )
      ).status(),
    ).toBe(401);
    expect((await context.request.get('http://127.0.0.1:3100/api/photos/migrate')).status()).toBe(
      401,
    );
    const login = await context.request.post('http://127.0.0.1:3100/api/auth', {
      headers: { Origin: 'http://127.0.0.1:3100' },
      data: { username: 'keluarga', password: 'keluarga123' },
    });
    expect(login.ok()).toBe(true);
    expect((await context.request.get('http://127.0.0.1:3100/api/photos/migrate')).status()).toBe(
      403,
    );
    expect(
      (
        await context.request.post('http://127.0.0.1:3100/api/photos/migrate', {
          headers: { Origin: 'http://127.0.0.1:3100' },
          data: {},
        })
      ).status(),
    ).toBe(403);
  } finally {
    await context.close();
  }
});

test('admin migration shows batch progress, failure and resumable completion', async ({
  page,
  context,
}) => {
  await context.addCookies([
    { name: 'silsilah_locale', value: 'id', url: 'http://127.0.0.1:3100' },
  ]);
  expect(
    (
      await page.request.post('/api/auth', {
        headers: { Origin: 'http://127.0.0.1:3100' },
        data: { username: 'admin', password: 'admin12345' },
      })
    ).ok(),
  ).toBe(true);
  // Exercise the admin UI with deterministic Storage responses; binary Storage
  // operations, migration integrity and permissions are verified separately.
  await page.route('**/api/family?kind=meta*', async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...(await response.json()), storage: 'Supabase' } });
  });
  let posts = 0,
    remaining = 5;
  await page.route('**/api/photos/migrate', async (route) => {
    if (route.request().method() === 'GET')
      return route.fulfill({ json: { enabled: true, remaining } });
    posts++;
    if (posts === 2)
      return route.fulfill({
        status: 503,
        json: { error: 'Verifikasi foto gagal. Foto lama tetap tersimpan.' },
      });
    await new Promise((resolve) => setTimeout(resolve, 300));
    remaining = posts === 1 ? 2 : 0;
    await route.fulfill({ json: { migrated: 3, remaining } });
  });
  await page.goto('/kelola');
  // Initial metadata is server-rendered. Exercise a normal refresh with a mocked
  // branch save, then provide hosted Storage capabilities through the metadata API.
  await page.route('**/api/branches', (route) => route.fulfill({ json: { ok: true } }));
  await page.getByRole('button', { name: 'Tambah cabang', exact: true }).click();
  await page.getByLabel('Nama cabang', { exact: true }).fill('Storage test');
  await page.getByRole('combobox', { name: 'Cari anggota pendiri…' }).fill('Siti Nurhaliza');
  await page.getByRole('option').filter({ hasText: 'Siti Nurhaliza' }).first().click();
  await page.getByRole('button', { name: 'Simpan cabang', exact: true }).click();
  const card = page
    .locator('.management-card')
    .filter({ has: page.getByRole('heading', { name: 'Penyimpanan foto' }) });
  await expect(card.getByText('Foto lama: 5')).toBeVisible();
  await card.getByRole('button', { name: 'Pindahkan foto lama' }).click();
  await expect(card.getByRole('button', { name: 'Memindahkan foto…' })).toHaveAttribute(
    'aria-busy',
    'true',
  );
  await expect(card.getByRole('alert')).toContainText('Verifikasi foto gagal');
  await expect(card.getByText('Foto lama: 2')).toBeVisible();
  await card.getByRole('button', { name: 'Pindahkan foto lama' }).click();
  await expect(card.getByText('Semua foto sudah menggunakan Storage.')).toBeVisible();
  await expect(card.getByRole('alert')).toHaveCount(0);
  expect(posts).toBe(3);
});
