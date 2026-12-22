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
  const name = `Permintaan Anggota ${Date.now()}`;
  const partner = `Permintaan Pasangan ${Date.now()}`;
  await loginFamily(page);
  // A profile links to the proposals page with that person filled in.
  await openProfile(page, 'Budi');
  await expect(page.getByRole('button', { name: 'Tambah anak', exact: true })).toHaveCount(0);
  await page.getByRole('link', { name: 'Ajukan anggota baru', exact: true }).click();
  await expect(page).toHaveURL(/\/usulan\?of=/);
  // The page is just the list plus a button; the profile link opens the form with Budi filled in.
  await expect(page.locator('.proposal-input-row')).toHaveCount(0);
  const form = page.locator('[role="dialog"]').filter({ hasText: 'Ajukan anggota baru' });
  await expect(form.locator('.relation-fields .person-choice')).toContainText('Budi');
  await form.getByLabel('Nama lengkap *', { exact: true }).fill(name);
  await form.getByRole('radio', { name: 'Anak perempuan', exact: true }).check();
  await form.getByText('Tambah detail lain', { exact: true }).click();
  await form.getByLabel('Pekerjaan', { exact: true }).fill('Guru permintaan');
  // Both parents can be named at once; a sole current partner is suggested.
  await form.getByRole('button', { name: /^Ganti: Orang tua kedua/ }).click();
  await form.getByRole('combobox', { name: 'Cari anggota…' }).first().fill('Aminah');
  await page.getByRole('option').filter({ hasText: 'Aminah' }).first().click();
  await form.getByRole('button', { name: 'Kirim permintaan', exact: true }).click();
  await expect(form).toHaveCount(0);
  await expect(page.getByText('Permintaan dikirim untuk ditinjau.')).toBeVisible();

  // The button opens an empty form; the related member is required.
  await page.getByRole('button', { name: 'Ajukan anggota baru', exact: true }).click();
  await expect(form.getByRole('combobox', { name: 'Cari anggota…' }).first()).toBeFocused();
  await form.getByLabel('Nama lengkap *', { exact: true }).fill(partner);
  await form.getByLabel('Hubungan', { exact: true }).selectOption('partner');
  await form.getByRole('radio', { name: 'Istri', exact: true }).check();
  await form.getByRole('button', { name: 'Kirim permintaan', exact: true }).click();
  await expect(form.getByText('Pilih anggota terkait.')).toBeVisible();
  await form.getByRole('combobox', { name: 'Cari anggota…' }).first().fill('Budi');
  await page.getByRole('option').filter({ hasText: 'Budi' }).first().click();
  await form.getByRole('button', { name: 'Kirim permintaan', exact: true }).click();
  await expect(form).toHaveCount(0);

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
  expect(created.person.occupation).toBe('Guru permintaan');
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
  await dialog.getByRole('radio', { name: 'Belum tahu', exact: true }).check();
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

test('automatic approval applies family requests as soon as they are sent', async ({
  page,
  browser,
}) => {
  const context = await browser.newContext();
  await context.addCookies([{ name: 'silsilah_locale', value: 'id', url: origin }]);
  const admin = await context.newPage();
  await admin.request.post('/api/auth', {
    headers: { Origin: origin },
    data: { username: 'admin', password: 'admin12345' },
  });
  await admin.goto('/permintaan');
  const toggle = admin.getByRole('checkbox', { name: 'Setujui permintaan secara otomatis' });
  await expect(toggle).not.toBeChecked();
  await toggle.click();
  await expect(admin.getByText('Persetujuan otomatis dinyalakan.')).toBeVisible();
  try {
    const name = `Otomatis ${Date.now()}`;
    await loginFamily(page);
    await page.goto('/usulan');
    await page.getByRole('button', { name: 'Ajukan anggota baru', exact: true }).click();
    const form = page.locator('[role="dialog"]').filter({ hasText: 'Ajukan anggota baru' });
    await form.getByLabel('Nama lengkap *', { exact: true }).fill(name);
    await form.getByRole('radio', { name: 'Belum tahu', exact: true }).check();
    await form.getByRole('combobox', { name: 'Cari anggota…' }).first().fill('Budi');
    await page.getByRole('option').filter({ hasText: 'Budi' }).first().click();
    await form.getByRole('button', { name: 'Kirim permintaan', exact: true }).click();
    await expect(page.getByText('Anggota baru langsung ditambahkan.')).toBeVisible();
    await expect(page.locator('.proposal-row').filter({ hasText: name })).toContainText(
      'Disetujui',
    );
    expect((await search(page, name)).map((p) => p.name)).toEqual([name]);
  } finally {
    // Later tests expect requests to wait for review again.
    await admin.request.post('/api/profile-requests', {
      headers: { Origin: origin },
      data: { action: 'settings', autoApprove: false },
    });
    await context.close();
  }
});

test('a relative corrects someone, adds several people, and links one already recorded', async ({
  page,
  browser,
}) => {
  const stamp = String(Date.now());
  await loginFamily(page);
  await openProfile(page, 'Rani');
  await page.getByRole('button', { name: 'Ada yang salah?', exact: true }).click();
  const fix = page.locator('[role="dialog"]').filter({ hasText: 'Usulkan perbaikan untuk' });
  await expect(fix.getByLabel('Telepon / WhatsApp', { exact: true })).toHaveCount(0);
  await fix.getByText('Tambah detail lain', { exact: true }).click();
  await fix.getByLabel('Tempat lahir', { exact: true }).fill(`Kota ${stamp}`);
  await fix.getByLabel('Dari mana Anda tahu? (opsional)').fill('Dari Ibu');
  await fix.getByRole('button', { name: 'Kirim permintaan', exact: true }).click();
  await expect(fix).toHaveCount(0);

  // Two siblings in a row: the shared parents are filled in from the profile.
  await page.goto('/usulan?of=siti');
  const form = page.locator('[role="dialog"]').filter({ hasText: 'Ajukan anggota baru' });
  await form.getByLabel('Hubungan', { exact: true }).selectOption('sibling');
  await expect(form.getByRole('checkbox', { name: /Rahmat/ })).toBeChecked();
  for (const name of [`Saudara Satu ${stamp}`, `Saudara Dua ${stamp}`]) {
    await form.getByRole('radio', { name: 'Saudara perempuan', exact: true }).check();
    await form.getByLabel('Nama lengkap *', { exact: true }).fill(name);
    await form.getByRole('button', { name: 'Kirim & tambah lagi', exact: true }).click();
    await expect(form.getByRole('status').filter({ hasText: name })).toBeVisible();
    await expect(form.getByLabel('Nama lengkap *', { exact: true })).toHaveValue('');
  }
  // Someone recorded under a slightly different spelling is offered instead of a second record.
  await form.getByLabel('Hubungan', { exact: true }).selectOption('partner');
  await form.getByLabel('Nama lengkap *', { exact: true }).fill('Budi Wiratamah');
  await form.getByRole('button', { name: /^Ini orangnya: Budi Wiratama/ }).click();
  await expect(page.getByText('akan dicatat sebagai pasangan dari Siti Nurhaliza')).toBeVisible();
  await page.getByRole('button', { name: 'Kirim permintaan', exact: true }).click();
  await expect(
    page.locator('.proposal-row').filter({ hasText: 'Budi Wiratama' }).first(),
  ).toBeVisible();

  const context = await browser.newContext();
  await context.addCookies([{ name: 'silsilah_locale', value: 'id', url: origin }]);
  const admin = await context.newPage();
  await admin.request.post('/api/auth', {
    headers: { Origin: origin },
    data: { username: 'admin', password: 'admin12345' },
  });
  // The reviewer adjusts the correction and approves it in one step.
  await admin.goto('/permintaan');
  await admin
    .locator('tr.profile-request')
    .filter({ hasText: 'Usulan dari kerabat' })
    .getByRole('link', { name: 'Lihat detail', exact: true })
    .click();
  await expect(admin.getByText('Dari Ibu')).toBeVisible();
  await admin.getByRole('button', { name: 'Perbaiki dulu', exact: true }).click();
  await admin.getByLabel('Tempat lahir', { exact: true }).fill(`Kabupaten ${stamp}`);
  await admin.getByRole('button', { name: 'Simpan & setujui', exact: true }).click();
  await expect(admin.getByText('Permintaan disetujui.', { exact: true })).toBeVisible();
  const rani = await (await admin.request.get('/api/family?kind=profile&id=rani')).json();
  expect(rani.person.birthplace).toBe(`Kabupaten ${stamp}`);
  const { requests } = await (await admin.request.get('/api/profile-requests?compact=1')).json();
  for (const request of requests.filter((r: { status: string }) => r.status === 'pending'))
    await admin.request.post('/api/profile-requests', {
      headers: { Origin: origin },
      data: { action: 'reject', id: request.id, reason: 'Uji selesai' },
    });
  await context.close();
});
