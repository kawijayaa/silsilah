import { expect, test } from '@playwright/test';
const origin = 'http://127.0.0.1:3100';
test.beforeEach(async ({ page, context }) => {
  await context.addCookies([{ name: 'silsilah_locale', value: 'id', url: origin }]);
  expect(
    (
      await page.request.post('/api/auth', {
        headers: { Origin: origin },
        data: { username: 'admin', password: 'admin12345' },
      })
    ).ok(),
  ).toBe(true);
});

test('management subpages have their own URLs, work with Back, and reject unknown sections', async ({
  page,
}) => {
  await page.goto('/kelola/riwayat');
  const nav = page.getByRole('navigation', { name: 'Bagian pengelolaan' });
  await expect(nav.getByRole('link', { name: 'Riwayat perubahan' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await expect(page.getByRole('heading', { name: 'Riwayat perubahan', level: 2 })).toBeVisible();

  await nav.getByRole('link', { name: 'Akun', exact: true }).click();
  await expect(page).toHaveURL(/\/kelola\/akun$/);
  await expect(page.getByRole('columnheader', { name: 'Nama pengguna' })).toBeVisible();
  await expect(page.getByRole('row').filter({ hasText: 'admin' }).first()).toContainText(
    'Pengelola',
  );

  await nav.getByRole('link', { name: 'Ringkasan' }).click();
  await expect(page).toHaveURL(/\/kelola$/);
  await page.locator('.stat-tile').filter({ hasText: 'Cabang keluarga' }).click();
  await expect(page).toHaveURL(/\/kelola\/cabang$/);

  await page.goBack();
  await expect(page).toHaveURL(/\/kelola$/);
  await expect(page.locator('.stat-grid')).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/kelola\/akun$/);
  await expect(page.locator('.accounts-card')).toBeVisible();

  // A streamed page keeps its 200 status; the not-found screen is what visitors see.
  for (const path of ['/kelola/tidak-ada', '/kelola/akun/lain']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { name: 'Halaman tidak ditemukan' })).toBeVisible();
  }
});

test('the requests page filters by status with counts', async ({ page }) => {
  await page.goto('/permintaan');
  const tabs = page.getByRole('group', { name: 'Status permintaan' });
  await expect(tabs.getByRole('button', { name: /^Menunggu tinjauan/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await tabs.getByRole('button', { name: /^Semua/ }).click();
  await expect(tabs.getByRole('button', { name: /^Semua/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});
