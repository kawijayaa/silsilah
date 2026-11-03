import { expect, test, type Page } from '@playwright/test';
const origin = 'http://127.0.0.1:3100';
test.beforeEach(async ({ context }) => {
  await context.addCookies([{ name: 'silsilah_locale', value: 'id', url: origin }]);
});
async function loginFamily(page: Page) {
  await page.goto('/masuk');
  await page.getByLabel('Nama pengguna', { exact: true }).fill('keluarga');
  await page.getByLabel('Kata sandi', { exact: true }).fill('keluarga123');
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Siapa Anda dalam keluarga?' })).toBeVisible();
  await page.getByRole('combobox').fill('Siti');
  await page.getByRole('option').filter({ hasText: 'Siti Nurhaliza' }).first().click();
  await page.getByRole('button', { name: 'Buka silsilah keluarga', exact: true }).click();
  await expect(page.locator('.member-card').first()).toBeVisible();
}
async function openProfile(page: Page, name: string) {
  await page
    .getByRole('combobox', { name: 'Cari nama atau nama panggilan…', exact: true })
    .fill(name);
  await page.getByRole('option').filter({ hasText: name }).first().click();
}
const search = async (page: Page, name: string) =>
  (await (await page.request.get(`/api/family?kind=search&q=${encodeURIComponent(name)}`)).json())
    .people as { id: string; name: string }[];

test('family proposes a relative on any profile, and only approval adds them', async ({
  page,
  browser,
}) => {
  const name = `Usulan Anggota ${Date.now()}`;
  await loginFamily(page);
  await openProfile(page, 'Budi');
  await expect(page.getByRole('button', { name: 'Ajukan perubahan profil' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Tambah anak', exact: true }).click();
  const dialog = page.locator('[role="dialog"]').filter({ hasText: 'Tambah anak untuk' });
  await expect(dialog.getByText('setelah permintaan ini disetujui pengelola')).toBeVisible();
  await dialog.getByLabel('Nama lengkap', { exact: false }).first().fill(name);
  await dialog.getByRole('button', { name: 'Kirim permintaan', exact: true }).click();
  await expect(page.getByText('Permintaan dikirim untuk ditinjau.', { exact: true })).toBeVisible();

  // Pending: listed for its author on that profile, not yet part of the family.
  const list = page.locator('.profile-panel .request-new-member');
  await expect(list.getByRole('heading', { name })).toBeVisible();
  await expect(list).toContainText('Anggota baru: anak dari Budi');
  expect(await search(page, name)).toEqual([]);

  const context = await browser.newContext();
  await context.addCookies([{ name: 'silsilah_locale', value: 'id', url: origin }]);
  const admin = await context.newPage();
  expect(
    (
      await admin.request.post('/api/auth', {
        headers: { Origin: origin },
        data: { username: 'admin', password: 'admin12345' },
      })
    ).ok(),
  ).toBe(true);
  await admin.goto('/permintaan');
  const row = admin.locator('tr.profile-request').filter({ hasText: name });
  await expect(row).toContainText('Anggota baru: anak dari Budi');
  await row.getByRole('link', { name: 'Lihat detail', exact: true }).click();
  await expect(admin.getByText('Anggota baru: anak dari Budi')).toBeVisible();
  await expect(admin.locator('.request-original')).toHaveCount(0);
  await expect(admin.locator('.request-proposed').filter({ hasText: name })).toBeVisible();
  await admin.getByRole('button', { name: 'Setujui', exact: true }).click();
  await expect(admin.getByText('Permintaan disetujui.', { exact: true })).toBeVisible();

  const [member] = await search(admin, name);
  expect(member.name).toBe(name);
  const profile = await (
    await admin.request.get(`/api/family?kind=profile&id=${member.id}`)
  ).json();
  expect(profile.links.map((e: { person: { name: string } }) => e.person.name).join()).toContain(
    'Budi',
  );

  await page.reload();
  await expect(page.locator('.review-notice')).toContainText(
    `Permintaan anggota baru ${name} disetujui.`,
  );
  await context.close();
});

test('new member proposals are refused for admins and hidden from anonymous readers', async ({
  page,
}) => {
  const proposal = {
    action: 'submit',
    link: { as: 'child', of: 'budi' },
    person: { name: 'Tidak Boleh', nickname: '', gender: 'unknown', dob: '', version: 0 },
  };
  expect(
    (
      await page.request.post('/api/profile-requests', {
        headers: { Origin: origin },
        data: proposal,
      })
    ).status(),
  ).toBe(401);
  await page.request.post('/api/auth', {
    headers: { Origin: origin },
    data: { username: 'admin', password: 'admin12345' },
  });
  expect(
    (
      await page.request.post('/api/profile-requests', {
        headers: { Origin: origin },
        data: proposal,
      })
    ).status(),
  ).toBe(403);
});
