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
  await page.getByRole('combobox', { name: 'Cari nama atau nama panggilan…' }).fill('Siti');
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
  const partner = `Usulan Pasangan ${Date.now()}`;
  await loginFamily(page);
  // A profile links to the proposals page with that person filled in.
  await openProfile(page, 'Budi');
  await expect(page.getByRole('button', { name: 'Tambah anak', exact: true })).toHaveCount(0);
  await page.getByRole('link', { name: 'Usulkan anggota baru', exact: true }).click();
  await expect(page).toHaveURL(/\/usulan\?of=/);
  const first = page.locator('.proposal-input-row').first();
  await expect(first.locator('.proposal-relative .person-choice').first()).toContainText('Budi');
  await first.getByLabel(/^Nama lengkap ·/).fill(name);

  // Every field is available, through the full form, without leaving the table.
  await first.getByRole('button', { name: /^Ubah data anggota ·/ }).click();
  const details = page.locator('[role="dialog"]').filter({ hasText: 'Ubah data anggota' });
  await expect(details.getByLabel('Nama lengkap *', { exact: true })).toHaveValue(name);
  await details.getByLabel('Pekerjaan', { exact: true }).fill('Guru usulan');
  await details.getByRole('button', { name: 'Terapkan', exact: true }).click();
  await expect(details).toHaveCount(0);
  await expect(first.getByLabel(/^Nama lengkap ·/)).toHaveValue(name);

  // Both parents can be named at once; a sole current partner is suggested.
  const coParent = first.locator('.proposal-co-parent');
  await expect(coParent.locator('.person-choice')).toBeVisible();
  await coParent.getByRole('button', { name: /^Ganti: Orang tua kedua/ }).click();
  await coParent.getByRole('combobox').fill('Aminah');
  await page.getByRole('option').filter({ hasText: 'Aminah' }).first().click();

  // A member added through the form becomes a new row; a missing relative holds the table back.
  await page.getByRole('button', { name: 'Tambah anggota', exact: true }).click();
  const added = page.locator('[role="dialog"]').filter({ hasText: 'Tambah anggota keluarga' });
  await added.getByLabel('Nama lengkap *', { exact: true }).fill(partner);
  await added.getByRole('button', { name: 'Terapkan', exact: true }).click();
  await expect(added).toHaveCount(0);
  const second = page.locator('.proposal-input-row').nth(1);
  await expect(second.getByLabel(/^Nama lengkap ·/)).toHaveValue(partner);
  await second.getByLabel(/^Hubungan ·/).selectOption('partner');
  await page.getByRole('button', { name: 'Kirim permintaan', exact: true }).click();
  await expect(page.getByText('Isi nama dan pilih anggota terkait.')).toBeVisible();
  await expect(page.locator('.proposal-row')).toHaveCount(0);
  await second.locator('.proposal-relative').getByRole('combobox').first().fill('Budi');
  await page.getByRole('option').filter({ hasText: 'Budi' }).first().click();
  await page.getByRole('button', { name: 'Kirim permintaan', exact: true }).click();
  await expect(page.getByText('2 permintaan dikirim untuk ditinjau.')).toBeVisible();

  // Pending: listed for its author in a table, not yet part of the family.
  const row = page.locator('.proposal-row').filter({ hasText: name });
  await expect(row).toContainText('Anak dari Budi');
  await expect(row).toContainText('Menunggu tinjauan');
  await expect(page.locator('.proposal-row').filter({ hasText: partner })).toContainText(
    'Pasangan dari Budi',
  );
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
  const review = admin.locator('tr.profile-request').filter({ hasText: name });
  await expect(review).toContainText('Anggota baru: anak dari Budi');
  await review.getByRole('link', { name: 'Lihat detail', exact: true }).click();
  await expect(admin.getByText('Anggota baru: anak dari Budi')).toBeVisible();
  await expect(admin.locator('.request-original')).toHaveCount(0);
  await expect(admin.locator('.request-proposed').filter({ hasText: name })).toBeVisible();
  await admin.getByRole('button', { name: 'Setujui', exact: true }).click();
  await expect(admin.getByText('Permintaan disetujui.', { exact: true })).toBeVisible();

  const [member] = await search(admin, name);
  expect(member.name).toBe(name);
  const created = await (
    await admin.request.get(`/api/family?kind=profile&id=${member.id}`)
  ).json();
  expect(created.person.occupation).toBe('Guru usulan');
  expect(created.links.map((e: { person: { name: string } }) => e.person.name).join()).toContain(
    'Aminah',
  );
  const profile = await (
    await admin.request.get(`/api/family?kind=profile&id=${member.id}`)
  ).json();
  expect(profile.links.map((e: { person: { name: string } }) => e.person.name).join()).toContain(
    'Budi',
  );

  // Leave nothing pending for later tests that expect an empty review queue.
  const pending = await (await admin.request.get('/api/profile-requests?compact=1')).json();
  const leftover = pending.requests.find(
    (request: { personName: string }) => request.personName === partner,
  );
  expect(
    (
      await admin.request.post('/api/profile-requests', {
        headers: { Origin: origin },
        data: { action: 'reject', id: leftover.id, reason: 'Contoh penolakan' },
      })
    ).ok(),
  ).toBe(true);

  await page.goto('/usulan');
  const rejected = page.locator('.proposal-row').filter({ hasText: partner });
  await expect(rejected).toContainText('Ditolak');
  await expect(rejected).toContainText('Contoh penolakan');

  await page.goto('/');
  await expect(page.locator('.review-notice')).toContainText(
    `Permintaan anggota baru ${name} disetujui.`,
  );
  await context.close();
});

test('admins name both parents when adding a child, with the partner suggested', async ({
  page,
}) => {
  await page.request.post('/api/auth', {
    headers: { Origin: origin },
    data: { username: 'admin', password: 'admin12345' },
  });
  const name = `Anak Berdua ${Date.now()}`;
  await page.goto('/');
  await openProfile(page, 'Siti Nurhaliza');
  await page.getByRole('button', { name: 'Tambah anak', exact: true }).click();
  const dialog = page.locator('[role="dialog"]').filter({ hasText: 'Tambah anak untuk' });
  await expect(dialog.locator('.person-choice')).toContainText('Aditya');
  await dialog.getByLabel('Nama lengkap', { exact: false }).first().fill(name);
  await dialog.getByRole('button', { name: 'Simpan profil', exact: true }).click();
  await expect(page.getByText('Anggota baru ditambahkan.', { exact: true })).toBeVisible();
  const [member] = await search(page, name);
  const profile = await (await page.request.get(`/api/family?kind=profile&id=${member.id}`)).json();
  const parents = profile.links.map((e: { person: { name: string } }) => e.person.name).join();
  expect(parents).toContain('Siti');
  expect(parents).toContain('Aditya');
});

test('admins keep direct adding and are sent away from the proposals page', async ({ page }) => {
  await page.request.post('/api/auth', {
    headers: { Origin: origin },
    data: { username: 'admin', password: 'admin12345' },
  });
  await page.goto('/usulan');
  await expect(page).toHaveURL(/\/permintaan$/);
});

test('the find relationship panel follows the graph reference person', async ({ page }) => {
  await page.request.post('/api/auth', {
    headers: { Origin: origin },
    data: { username: 'admin', password: 'admin12345' },
  });
  await page.goto('/?tool=relations');
  const panel = page.locator('.workspace-panel');
  await expect(panel).toBeVisible();
  await page.locator('.reference-select').click();
  await page.locator('[role="dialog"]').getByRole('combobox').fill('Budi');
  await page.getByRole('option').filter({ hasText: 'Budi' }).first().click();
  await expect(panel.getByText('Budi', { exact: false }).first()).toBeVisible();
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
