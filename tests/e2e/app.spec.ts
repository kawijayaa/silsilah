import { test, expect, type Page, type Locator } from '@playwright/test';
test.beforeEach(async ({ context }) => {
  await context.addCookies([
    { name: 'silsilah_locale', value: 'id', url: 'http://127.0.0.1:3100' },
  ]);
});
import sharp from 'sharp';
async function expectReadableFeedback(locator: Locator) {
  const result = await locator.evaluate((element) => {
    const style = getComputedStyle(element);
    const luminance = (color: string) => {
      const channels = color
        .match(/[\d.]+/g)!
        .slice(0, 3)
        .map(Number)
        .map((v) => {
          const normalized = v / 255;
          return normalized <= 0.04045 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4;
        });
      return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
    };
    const foreground = luminance(style.color),
      background = luminance(style.backgroundColor);
    const rect = element.getBoundingClientRect();
    const top = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
    return {
      contrast:
        (Math.max(foreground, background) + 0.05) / (Math.min(foreground, background) + 0.05),
      uncovered: !!top && element.contains(top),
    };
  });
  expect(result.contrast).toBeGreaterThanOrEqual(4.5);
  expect(result.uncovered).toBe(true);
}
async function login(page: Page, admin = false) {
  await page.goto(admin ? '/masuk/admin' : '/masuk');
  if (!(await page.context().cookies()).some((cookie) => cookie.name === 'silsilah_locale'))
    await page.getByRole('button', { name: 'Bahasa Indonesia', exact: true }).click();
  await page.getByLabel('Nama pengguna', { exact: true }).fill(admin ? 'admin' : 'keluarga');
  await page.getByLabel('Kata sandi', { exact: true }).fill(admin ? 'admin12345' : 'keluarga123');
  await page
    .getByRole('button', {
      name: 'Masuk',
      exact: true,
    })
    .click();
  if (!admin) {
    await expect(page.getByRole('heading', { name: 'Siapa Anda dalam keluarga?' })).toBeVisible();
    await page
      .getByRole('combobox', { name: 'Cari nama atau nama panggilan…' })
      .fill('Siti Nurhaliza');
    await page.getByRole('option').filter({ hasText: 'Siti Nurhaliza' }).first().click();
    await page.getByRole('button', { name: 'Buka silsilah keluarga', exact: true }).click();
  }
  await expect(page).toHaveURL('http://127.0.0.1:3100/');
  await expect(page.getByRole('heading', { name: 'Silsilah keluarga', exact: true })).toBeVisible();
}
async function find(page: Page, name: string) {
  const search = page.getByRole('combobox', {
    name: 'Cari nama atau nama panggilan…',
    exact: true,
  });
  await search.fill(name);
  await page.getByRole('option').filter({ hasText: name }).first().click();
}
test('private reads, search, profiles, deep generations and relationship path', async ({
  page,
}) => {
  const anonymous = await page.request.get('/api/family?kind=search&q=Siti');
  expect(anonymous.status()).toBe(401);
  await login(page);
  await expect(page.locator('.member-card').first()).toBeVisible();
  await expect(page.locator('.graph-status.error')).toHaveCount(0);
  await find(page, 'Siti Nurhaliza');
  await expect(
    page.locator('.profile-panel').getByText('S1 Arsitektur', { exact: false }),
  ).toBeVisible();
  await expect(
    page.locator('.profile-panel').getByText('Fotografi', { exact: true }),
  ).toBeVisible();
  await page.mouse.click(260, 600);
  await expect(page.locator('.profile-panel')).toHaveCount(0);
  await find(page, 'Hasan Wiratama');
  await expect(
    page.locator('.generation-box').getByText('Leluhur 5 generasi', { exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Tutup profil', exact: true }).click();
  await page.getByRole('button', { name: 'Cari hubungan', exact: true }).click();
  await page.getByRole('combobox', { name: 'Cari anggota yang dibandingkan…' }).fill('Budi');
  await page.getByRole('option').filter({ hasText: 'Budi Wiratama' }).click();
  await page.getByRole('button', { name: 'Temukan hubungan', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Paman', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Lihat jalur di silsilah', exact: true }).click();
  await expect(page.locator('.member-card.highlighted').first()).toBeVisible();
  const denied = await page.request.post('/api/people', {
    headers: { Origin: 'http://127.0.0.1:3100' },
    data: { action: 'archive', id: 'siti' },
  });
  expect(denied.status()).toBe(403);
  const noOrigin = await page.request.post('/api/access', { data: { action: 'revoke' } });
  expect(noOrigin.status()).toBe(403);
});
test('individual admin can add/edit, link, reject cycles, and archive/restore', async ({
  page,
}) => {
  await login(page, true);
  const name = `Anggota Uji ${Date.now()}`;
  await page.getByRole('button', { name: 'Tambah anggota', exact: true }).click();
  await page.getByLabel('Nama lengkap *', { exact: true }).fill(name);
  await page
    .getByLabel('Nama panggilan lainnya (pisahkan dengan koma)', { exact: true })
    .fill('Uji');
  await page.getByLabel('Domisili saat ini', { exact: true }).fill('Bandung');
  await page.getByLabel('Pekerjaan', { exact: true }).fill('Guru');
  await page.getByLabel('Keahlian (pisahkan dengan koma)').fill('Mengajar, Musik');
  await page.getByRole('button', { name: 'Tambah pendidikan', exact: true }).click();
  await page.getByLabel('Institusi 1', { exact: true }).fill('Universitas Uji');
  await page.getByLabel('Jenjang / jurusan', { exact: true }).fill('S1 Pendidikan');
  await page.getByLabel('Jenjang pendidikan', { exact: true }).selectOption('S1');
  await page.getByLabel('Tahun mulai', { exact: true }).fill('2001');
  await page.getByLabel('Tahun akhir', { exact: true }).fill('2005');
  const photo = await sharp({
    create: { width: 32, height: 32, channels: 3, background: '#617a55' },
  })
    .png()
    .toBuffer();
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'foto.png', mimeType: 'image/png', buffer: photo });
  await page.getByRole('button', { name: 'Gunakan foto', exact: true }).click();
  await page.getByRole('button', { name: 'Simpan profil', exact: true }).click();
  await expect(
    page.locator('.profile-panel').getByRole('heading', { name, exact: true }),
  ).toBeVisible();
  await expect(page.locator('.profile-panel').getByText('Guru', { exact: true })).toBeVisible();
  await expect(
    page.locator('.profile-panel').getByText('S1 Pendidikan', { exact: false }),
  ).toBeVisible();
  const image = page.locator('.profile-hero img');
  await expect(image).toBeVisible();
  const imageURL = await image.getAttribute('src');
  expect((await page.request.get(imageURL!)).headers()['content-type']).toBe('image/webp');
  await page.getByRole('button', { name: 'Edit profil', exact: true }).click();
  await page.getByLabel('Pekerjaan', { exact: true }).fill('Guru dan penulis');
  await page.getByRole('button', { name: 'Simpan profil', exact: true }).click();
  await expect(
    page.locator('.profile-panel').getByText('Guru dan penulis', { exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Edit hubungan', exact: true }).click();
  await page
    .locator('[role="dialog"]')
    .getByRole('combobox', { name: 'Cari nama atau nama panggilan…' })
    .fill('Siti');
  await page.getByRole('option').filter({ hasText: 'Siti Nurhaliza' }).click();
  await page.getByLabel('Jenis hubungan', { exact: true }).selectOption('child');
  await page.getByRole('button', { name: 'Simpan hubungan', exact: true }).click();
  await expect(page.locator('[role="dialog"] .link-form')).toHaveCount(0);
  await expect(page.locator('.generation-box').getByText('Anak', { exact: true })).toBeVisible();
  const cycle = await page.request.post('/api/people', {
    headers: { Origin: 'http://127.0.0.1:3100' },
    data: { action: 'link', from: 'siti', to: 'hasan', type: 'biological' },
  });
  expect(cycle.status()).toBe(400);
  await page.getByRole('button', { name: 'Arsipkan anggota', exact: true }).click();
  await page
    .locator('.confirmation-modal')
    .getByRole('button', { name: 'Lanjutkan', exact: true })
    .click();
  await page.getByRole('button', { name: 'Kelola keluarga', exact: true }).click();
  await expect(page.locator('.existing-link').filter({ hasText: name })).toBeVisible();
  await page
    .locator('.existing-link')
    .filter({ hasText: name })
    .getByRole('button', { name: 'Pulihkan' })
    .click();
  await expect(page.locator('.existing-link').filter({ hasText: name })).toHaveCount(0);
  await expect(page.getByText('Anggota dipulihkan.', { exact: true })).toBeVisible();
});
test('shared viewer sessions are independent and global revoke preserves admin', async ({
  browser,
}) => {
  const viewer1 = await browser.newContext(),
    viewer2 = await browser.newContext(),
    admin = await browser.newContext();
  const p1 = await viewer1.newPage(),
    p2 = await viewer2.newPage(),
    pa = await admin.newPage();
  await login(p1);
  await login(p2);
  await login(pa, true);
  await p1.getByRole('button', { name: 'Keluar dari perangkat ini' }).click();
  await expect(p1).toHaveURL(/masuk/);
  expect((await p2.request.get('/api/family?kind=meta')).status()).toBe(200);
  const revoked = await pa.request.post('/api/access', {
    headers: { Origin: 'http://127.0.0.1:3100' },
    data: { action: 'revoke' },
  });
  expect(revoked.ok()).toBe(true);
  expect((await p2.request.get('/api/family?kind=meta')).status()).toBe(401);
  expect((await pa.request.get('/api/family?kind=meta')).status()).toBe(200);
  await viewer1.close();
  await viewer2.close();
  await admin.close();
});
test('mobile search and relationships do not overflow', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page);
  await find(page, 'Rizky Wiratama');
  await expect(
    page.locator('.profile-panel').getByText('Kiki', { exact: false }).first(),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Tutup profil', exact: true }).click();
  await page.getByRole('button', { name: 'Buka navigasi' }).click();
  await page.getByRole('button', { name: 'Cari hubungan', exact: true }).click();
  await expect(page.locator('.relations-section')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
});

test('credential rotation denies old passwords and sessions, with admin recovery', async ({
  browser,
}) => {
  const viewer = await browser.newContext();
  const admin = await browser.newContext();
  const pv = await viewer.newPage(),
    pa = await admin.newPage();
  await login(pv);
  await login(pa, true);
  const headers = { Origin: 'http://127.0.0.1:3100' };
  try {
    const rotate = await pa.request.post('/api/access', {
      headers,
      data: { action: 'rotate', password: 'uji-keluarga-baru' },
    });
    expect(rotate.status()).toBe(200);
    expect((await pv.request.get('/api/family?kind=meta')).status()).toBe(401);
    const old = await pv.request.post('/api/auth', {
      headers,
      data: { role: 'viewer', username: 'keluarga', password: 'keluarga123' },
    });
    expect(old.status()).toBe(401);
    const fresh = await pv.request.post('/api/auth', {
      headers,
      data: { role: 'viewer', username: 'keluarga', password: 'uji-keluarga-baru' },
    });
    expect(fresh.status()).toBe(200);
    expect((await pv.request.get('/api/family?kind=meta')).status()).toBe(200);
    expect((await pa.request.get('/api/family?kind=meta')).status()).toBe(200);
  } finally {
    await pa.request.post('/api/access', {
      headers,
      data: { action: 'rotate', password: 'keluarga123' },
    });
    await viewer.close();
    await admin.close();
  }
});

test('keyboard graph opening and profile Escape return to browsing', async ({ page }) => {
  await login(page);
  const card = page.getByRole('button', { name: 'Buka profil Siti Nurhaliza', exact: true });
  await card.focus();
  await card.press('Enter');
  await expect(page.getByRole('dialog', { name: 'Profil anggota keluarga' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Profil anggota keluarga' })).toHaveCount(0);
});

test('language and appearance persist, full tree filters, tools preserve graph, target recenters', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  await login(page);
  await expect(page.locator('.member-card.reference')).toBeVisible();
  await expect(page.locator('.react-flow__viewport')).toHaveCSS('transform', /matrix\(1, 0, 0, 1,/);
  const full = await (await page.request.get('/api/family')).json();
  expect(full.shown).toBe(full.count);
  expect(full.shown).toBeGreaterThan(700);
  await expect(page.getByLabel('Jangkauan generasi')).toHaveValue('0');
  const background = () =>
    page.locator('.graph-area').evaluate((e) => getComputedStyle(e).backgroundColor);
  await expect.poll(background).toBe('rgb(21, 35, 28)');
  await page.getByRole('button', { name: 'Pengaturan', exact: true }).click();
  await page.getByLabel('Tampilan', { exact: true }).selectOption('light');
  await expect.poll(background).toBe('rgb(244, 247, 240)');
  await page.getByLabel('Bahasa', { exact: true }).selectOption('en');
  await expect(page.getByRole('heading', { name: 'Family tree', exact: true })).toBeVisible();
  await page.getByLabel('Appearance', { exact: true }).selectOption('dark');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(page.getByLabel('Appearance', { exact: true })).toHaveValue('dark');
  await page.getByRole('button', { name: 'Close settings', exact: true }).click();
  await expect(page.locator('.member-card.reference')).toBeVisible();
  await page.getByLabel('Generation depth').selectOption('1');
  await expect(page.getByRole('button', { name: 'Close family', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.locator('.tree-info')).not.toContainText(
    `Showing ${full.count} of ${full.count}`,
  );
  await page.getByRole('button', { name: 'Everyone', exact: true }).click();
  await expect(page.locator('.tree-info')).toContainText(`Showing ${full.count} of ${full.count}`);
  const graph = page.locator('.react-flow');
  await graph.evaluate((e) => e.setAttribute('data-preserved', 'yes'));
  await page.getByRole('button', { name: 'Find relationship', exact: true }).click();
  await expect(page.locator('.workspace-panel')).toBeVisible();
  await expect(graph).toHaveAttribute('data-preserved', 'yes');
  await page.getByRole('button', { name: 'Close panel' }).click();
  await page.getByRole('button', { name: 'Find relationship', exact: true }).click();
  await expect(page.locator('.chosen-person').first()).toContainText('Siti Nurhaliza');
  await page.getByRole('button', { name: 'Close panel' }).click();
  await page.locator('.reference-select').click();
  await page.getByRole('dialog').getByRole('combobox').fill('Hasan Wiratama');
  await page.getByRole('option').filter({ hasText: 'Hasan Wiratama' }).first().click();
  await expect(page.locator('.graph-area[data-target]')).toHaveAttribute('data-target', 'hasan');
  await expect(
    page.getByRole('button', { name: 'Open profile of Hasan Wiratama', exact: true }),
  ).toBeInViewport();
  await page.getByRole('button', { name: 'Pan down', exact: true }).click();
  await page.getByRole('button', { name: 'Return to reference', exact: true }).click();
  await expect(
    page.getByRole('button', { name: 'Open profile of Hasan Wiratama', exact: true }),
  ).toBeInViewport();
});

test('family login chooses own profile and uses it for the graph and relations after reload', async ({
  page,
}) => {
  await page.goto('/masuk');
  await page.getByLabel('Nama pengguna', { exact: true }).fill('keluarga');
  await page.getByLabel('Kata sandi', { exact: true }).fill('keluarga123');
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Siapa Anda dalam keluarga?' })).toBeVisible();
  await page
    .getByRole('combobox', { name: 'Cari nama atau nama panggilan…' })
    .fill('Budi Wiratama');
  await page.getByRole('option').filter({ hasText: 'Budi Wiratama' }).first().click();
  await page.getByRole('button', { name: 'Buka silsilah keluarga', exact: true }).click();
  await expect(page.locator('.graph-area[data-target]')).toHaveAttribute('data-target', 'budi');
  await expect(page.locator('.reference-select')).toContainText('Budi');
  await page.reload();
  await expect(page.locator('.graph-area[data-target]')).toHaveAttribute('data-target', 'budi');
  await page.getByRole('button', { name: 'Cari hubungan', exact: true }).click();
  await expect(page.locator('.chosen-person').first()).toContainText('Budi Wiratama');
});

test('JSON import previews, applies atomically, rejects viewer and stale revision, and restores exported data', async ({
  page,
}) => {
  await login(page, true);
  const headers = { Origin: 'http://127.0.0.1:3100' };
  const backup = await (await page.request.get('/api/family?kind=export')).json();
  const suffix = Date.now(),
    personId = `json-${suffix}`,
    data = {
      people: [{ id: personId, name: `Impor Uji ${suffix}`, dob: '1920' }],
      parents: [{ parent: personId, child: 'siti', type: 'biological' }],
      partners: [],
    };
  await page.getByRole('button', { name: 'Kelola keluarga', exact: true }).click();
  const card = page.locator('.import-card');
  await expect(card).toHaveCount(1);
  await expect(card.getByLabel('Pilih file JSON')).toBeEnabled();
  await card.getByLabel('Pilih file JSON').setInputFiles({
    name: 'keluarga.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(data)),
  });
  await card.getByRole('button', { name: 'Pratinjau impor', exact: true }).click();
  await expect(card.locator('.import-preview')).toContainText(
    '1 anggota baru, 1 hubungan orang tua, 0 pasangan.',
  );
  expect((await (await page.request.get(`/api/family?kind=search&q=${suffix}`)).json()).total).toBe(
    0,
  );
  await card.getByRole('button', { name: 'Terapkan impor', exact: true }).click();
  await expect(page.locator('.toast')).toContainText('Data keluarga berhasil diimpor.');
  try {
    expect(
      (await (await page.request.get(`/api/family?kind=search&q=${suffix}`)).json()).total,
    ).toBe(1);
    const duplicate = await page.request.post('/api/import', {
      headers,
      data: { action: 'preview', mode: 'merge', data },
    });
    expect(duplicate.status()).toBe(409);
    const staleData = { people: [{ id: `stale-${suffix}`, name: 'Stale' }] };
    const preview = await (
      await page.request.post('/api/import', {
        headers,
        data: { action: 'preview', mode: 'merge', data: staleData },
      })
    ).json();
    await page.request.post('/api/people', { headers, data: { action: 'archive', id: personId } });
    const stale = await page.request.post('/api/import', {
      headers,
      data: { action: 'apply', mode: 'merge', data: staleData, revision: preview.revision },
    });
    expect(stale.status()).toBe(409);
    const broken = await page.request.post('/api/import', {
      headers,
      data: {
        action: 'preview',
        mode: 'merge',
        data: { people: [{ id: 'invalid-date', name: 'Bad', dob: '2001-02-29' }] },
      },
    });
    expect(broken.status()).toBe(400);
  } finally {
    const preview = await (
      await page.request.post('/api/import', {
        headers,
        data: { action: 'preview', mode: 'replace', data: backup },
      })
    ).json();
    const restore = await page.request.post('/api/import', {
      headers,
      data: { action: 'apply', mode: 'replace', data: backup, revision: preview.revision },
    });
    expect(restore.status()).toBe(200);
  }
  expect((await page.request.get('/api/family?kind=meta')).status()).toBe(200);
  await page.getByRole('button', { name: 'Keluar dari perangkat ini' }).click();
  await expect(page).toHaveURL(/masuk/);
  await login(page);
  const forbidden = await page.request.post('/api/import', {
    headers,
    data: { action: 'preview', mode: 'merge', data },
  });
  expect(forbidden.status()).toBe(403);
});

test('database accounts use family/admin roles, role changes revoke sessions, environment admin stays protected', async ({
  page,
  browser,
}) => {
  await login(page, true);
  const headers = { Origin: 'http://127.0.0.1:3100' };
  const username = `relative-${Date.now()}`;
  await page.getByRole('button', { name: 'Kelola keluarga', exact: true }).click();
  await page.getByRole('button', { name: 'Tambah akun', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Tambah akun', exact: true });
  await dialog.getByLabel('Nama pengguna', { exact: true }).fill(username);
  await dialog.getByLabel('Kata sandi', { exact: true }).fill('relative-password');
  await dialog.getByLabel('Peran').selectOption('family');
  await dialog.getByRole('button', { name: 'Simpan akun', exact: true }).click();
  await expect(page.locator('.accounts-card')).toContainText(username);
  const list = await (await page.request.get('/api/accounts')).json();
  const user = list.accounts.find((a: { username: string }) => a.username === username);
  expect(user.role).toBe('family');
  expect(user).not.toHaveProperty('password_hash');
  expect(list.accounts.find((a: { id: string }) => a.id === 'env-admin').source).toBe(
    'environment',
  );
  const family = await browser.newContext(),
    relative = await family.newPage();
  try {
    await relative.goto('/masuk');
    await relative.getByRole('button', { name: 'Bahasa Indonesia', exact: true }).click();
    await relative.getByLabel('Nama pengguna', { exact: true }).fill(username);
    await relative.getByLabel('Kata sandi', { exact: true }).fill('relative-password');
    await relative.getByRole('button', { name: 'Masuk', exact: true }).click();
    await relative.getByRole('combobox', { name: 'Cari nama atau nama panggilan…' }).fill('Siti');
    await relative.getByRole('option').filter({ hasText: 'Siti Nurhaliza' }).first().click();
    await relative.getByRole('button', { name: 'Buka silsilah keluarga', exact: true }).click();
    await expect(relative.locator('.graph-area[data-target]')).toHaveAttribute(
      'data-target',
      'siti',
    );
    expect((await relative.request.get('/api/accounts')).status()).toBe(403);
    expect(
      (
        await relative.request.post('/api/people', {
          headers,
          data: { action: 'archive', id: 'siti' },
        })
      ).status(),
    ).toBe(403);
    expect(
      (await (await page.request.get('/api/accounts')).json()).accounts.find(
        (a: { id: string }) => a.id === user.id,
      ).member_id,
    ).toBe('siti');
    const promotion = await page.request.post('/api/accounts', {
      headers,
      data: {
        action: 'update',
        id: user.id,
        version: user.version,
        role: 'admin',
        active: true,
        memberId: 'siti',
      },
    });
    expect(promotion.status()).toBe(200);
    expect((await relative.request.get('/api/family?kind=meta')).status()).toBe(401);
    const adminLogin = await relative.request.post('/api/auth', {
      headers,
      data: { username, password: 'relative-password', role: 'admin' },
    });
    expect(adminLogin.status()).toBe(200);
    expect((await relative.request.get('/api/accounts')).status()).toBe(200);
    const promoted = (await promotion.json()).account;
    const disable = await page.request.post('/api/accounts', {
      headers,
      data: {
        action: 'update',
        id: user.id,
        version: promoted.version,
        role: 'admin',
        active: false,
      },
    });
    expect(disable.status()).toBe(200);
    expect((await relative.request.get('/api/family?kind=meta')).status()).toBe(401);
    expect(
      (
        await relative.request.post('/api/auth', {
          headers,
          data: { username, password: 'relative-password', role: 'admin' },
        })
      ).status(),
    ).toBe(401);
    const reserved = await page.request.post('/api/accounts', {
      headers,
      data: {
        action: 'create',
        username: 'admin',
        password: 'replace-admin-password',
        role: 'family',
      },
    });
    expect(reserved.status()).toBe(409);
    const editEnv = await page.request.post('/api/accounts', {
      headers,
      data: { action: 'update', id: 'env-admin', version: 0, role: 'family', active: false },
    });
    expect(editEnv.status()).toBe(404);
    expect((await page.request.get('/api/accounts')).status()).toBe(200);
  } finally {
    await family.close();
  }
});

test('family requests profile edits and admin reviews without premature changes', async ({
  browser,
}) => {
  const user = await browser.newContext(),
    manager = await browser.newContext();
  const page = await user.newPage(),
    admin = await manager.newPage();
  await page.emulateMedia({ colorScheme: 'dark' });
  await login(page);
  await login(admin, true);
  await find(page, 'Siti Nurhaliza');
  const original = await (await page.request.get('/api/family?kind=profile&id=siti')).json();
  await page.getByRole('button', { name: 'Ajukan perubahan profil', exact: true }).click();
  await page.getByLabel('Pekerjaan', { exact: true }).fill('Pekerjaan usulan');
  await page.getByRole('button', { name: 'Kirim permintaan', exact: true }).click();
  await expect(page.getByText('Permintaan dikirim untuk ditinjau.', { exact: true })).toBeVisible();
  await expect(page.locator('.profile-panel .profile-feedback')).toBeVisible();
  await expectReadableFeedback(page.locator('.profile-panel .profile-feedback'));
  await page.screenshot({ path: '/tmp/silsilah-profile-feedback-dark.png' });
  await page.emulateMedia({ colorScheme: 'light' });
  await expectReadableFeedback(page.locator('.profile-panel .profile-feedback'));
  await expect(page.locator('.profile-panel .request-profile-details')).toHaveCount(0);
  const pending = await (await page.request.get('/api/family?kind=profile&id=siti')).json();
  expect(pending.person.occupation).toBe(original.person.occupation);
  await page.getByRole('button', { name: 'Ajukan perubahan profil', exact: true }).click();
  await page.getByLabel('Pekerjaan', { exact: true }).fill('Permintaan duplikat');
  await page.getByRole('button', { name: 'Kirim permintaan', exact: true }).click();
  await expect(
    page.getByRole('alert').filter({ hasText: 'Permintaan gagal dikirim.' }),
  ).toBeVisible();
  await expectReadableFeedback(
    page.getByRole('alert').filter({ hasText: 'Permintaan gagal dikirim.' }),
  );
  await page.emulateMedia({ colorScheme: 'dark' });
  await expectReadableFeedback(
    page.getByRole('alert').filter({ hasText: 'Permintaan gagal dikirim.' }),
  );
  await page.screenshot({ path: '/tmp/silsilah-profile-error-dark.png' });
  await expect(page.getByLabel('Pekerjaan', { exact: true })).toHaveValue('Permintaan duplikat');
  await page.locator('[role="dialog"]').getByRole('button', { name: 'Batal', exact: true }).click();
  await page
    .locator('.confirmation-modal')
    .getByRole('button', { name: 'Lanjutkan', exact: true })
    .click();

  const requests = await (await page.request.get('/api/profile-requests')).json();
  const request = requests.requests.find((r: { status: string }) => r.status === 'pending');
  const compact = await (await page.request.get('/api/profile-requests?compact=1')).json();
  expect(compact.requests[0].before).toBeUndefined();
  expect(compact.requests[0].changes).toBeUndefined();
  expect(compact.requests[0].changedFields).toContain('occupation');
  expect((await admin.request.get('/api/profile-requests?id=missing-request')).status()).toBe(404);
  const familyDetail = await user.newPage();
  await familyDetail.goto(`/permintaan/${request.id}`);
  await expect(familyDetail).toHaveURL('http://127.0.0.1:3100/');
  await familyDetail.close();
  const denied = await page.request.post('/api/profile-requests', {
    headers: { Origin: 'http://127.0.0.1:3100' },
    data: { action: 'approve', id: request.id },
  });
  expect(denied.status()).toBe(403);
  const other = await page.request.post('/api/profile-requests', {
    headers: { Origin: 'http://127.0.0.1:3100' },
    data: { action: 'submit', id: 'budi', person: original.person },
  });
  expect(other.status()).toBe(403);
  await admin.getByRole('button', { name: 'Permintaan profil', exact: true }).click();
  await expect(admin).toHaveURL(/\/permintaan$/);
  await expect(admin.locator('.tree-section')).toBeHidden();
  await expect(admin.locator('.request-profile-details')).toHaveCount(0);
  await admin.getByRole('link', { name: 'Lihat detail', exact: true }).click();
  await expect(admin).toHaveURL(new RegExp(`/permintaan/${request.id}$`));
  await expect(admin.locator('.comparison-arrow')).toHaveCount(1);
  await admin.screenshot({ path: '/tmp/silsilah-request-detail.png' });
  await admin.setViewportSize({ width: 390, height: 844 });
  const beforeBox = await admin.locator('.request-original').boundingBox();
  const arrowBox = await admin.locator('.comparison-arrow').boundingBox();
  const proposedBox = await admin.locator('.request-proposed').boundingBox();
  expect(arrowBox!.y).toBeGreaterThanOrEqual(beforeBox!.y + beforeBox!.height);
  expect(proposedBox!.y).toBeGreaterThanOrEqual(arrowBox!.y + arrowBox!.height);
  await admin.screenshot({
    animations: 'disabled',
    path: '/tmp/silsilah-request-detail-mobile.png',
  });
  await admin.setViewportSize({ width: 1280, height: 720 });
  await expect(
    admin.locator('.profile-request').getByText('Pekerjaan usulan', { exact: true }),
  ).toBeVisible();
  await admin.getByRole('button', { name: 'Setujui', exact: true }).click();
  await expect(admin.getByText('Permintaan disetujui.', { exact: true })).toBeVisible();
  await admin.getByRole('link', { name: 'Permintaan profil', exact: true }).click();
  await expect(admin.locator('.profile-request')).toHaveCount(0);
  await admin.getByLabel('Status permintaan', { exact: true }).selectOption('approved');
  await expect(admin.locator('.profile-request')).toHaveCount(1);
  await expect(
    admin.locator('.profile-request').getByRole('button', { name: 'Setujui', exact: true }),
  ).toHaveCount(0);
  await admin.getByLabel('Status permintaan', { exact: true }).selectOption('pending');
  const updated = await (await page.request.get('/api/family?kind=profile&id=siti')).json();
  expect(updated.person.occupation).toBe('Pekerjaan usulan');
  await page.reload();
  await find(page, 'Siti Nurhaliza');
  await expect(
    page.locator('.profile-requests').getByText('Disetujui', { exact: false }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Ajukan perubahan profil', exact: true }).click();
  await page.getByLabel('Pekerjaan', { exact: true }).fill('Ditolak usulan');
  await page.getByRole('button', { name: 'Kirim permintaan', exact: true }).click();
  await expect(page.getByText('Permintaan dikirim untuk ditinjau.', { exact: true })).toBeVisible();
  await admin.reload();
  await admin.getByRole('button', { name: 'Permintaan profil', exact: true }).click();
  await admin.getByRole('link', { name: 'Lihat detail', exact: true }).click();
  await admin.getByRole('button', { name: 'Tolak', exact: true }).click();
  await admin.getByLabel('Alasan penolakan', { exact: true }).fill('Mohon lengkapi pekerjaan.');
  await admin.getByRole('link', { name: 'Permintaan profil', exact: true }).click();
  await expect(admin.locator('.confirmation-modal')).toBeVisible();
  await admin
    .locator('.confirmation-modal')
    .getByRole('button', { name: 'Batal', exact: true })
    .click();
  await expect(admin.getByLabel('Alasan penolakan', { exact: true })).toHaveValue(
    'Mohon lengkapi pekerjaan.',
  );
  await admin.getByRole('button', { name: 'Kirim penolakan', exact: true }).click();
  await expect(admin.getByText('Permintaan ditolak.', { exact: true })).toBeVisible();
  await admin.getByRole('link', { name: 'Permintaan profil', exact: true }).click();
  await expect(admin.locator('.profile-request')).toHaveCount(0);
  const unchanged = await (await page.request.get('/api/family?kind=profile&id=siti')).json();
  expect(unchanged.person.occupation).toBe('Pekerjaan usulan');
  await page.reload();
  // The member is also told about the review, with its reason.
  await expect(page.locator('.review-notice')).toContainText('Mohon lengkapi pekerjaan.');
  await find(page, 'Siti Nurhaliza');
  await expect(
    page.locator('.profile-panel').getByText('Mohon lengkapi pekerjaan.', { exact: false }),
  ).toBeVisible();
  await user.close();
  await manager.close();
});

test('date entry and picker use day/month/year and photo cropping is explicit', async ({
  page,
  browser,
}) => {
  await login(page, true);
  await page.getByRole('button', { name: 'Tambah anggota', exact: true }).click();
  const name = 'Tanggal dan foto ' + Date.now();
  await page.getByLabel('Nama lengkap *', { exact: true }).fill(name);
  const dob = page.getByLabel('Tanggal lahir', { exact: true });
  await dob.fill('31/02/1940');
  await page.getByRole('button', { name: 'Simpan profil', exact: true }).click();
  expect(await dob.evaluate((input: HTMLInputElement) => input.validity.valid)).toBe(false);
  await dob.fill('31/12/1940');
  await page.getByLabel('Pilih tanggal lahir', { exact: true }).click();
  await page.getByLabel('Pilih tahun').selectOption('1941');
  await page.getByLabel('Pilih bulan').selectOption('0');
  await page.getByRole('button', { name: /Kamis, 2 Januari 1941/i }).click();
  await expect(dob).toHaveValue('02/01/1941');
  const photo = await sharp({
    create: { width: 1200, height: 600, channels: 3, background: '#f00000' },
  })
    .png()
    .toBuffer();
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'wide.png', mimeType: 'image/png', buffer: photo });
  await expect(page.locator('.editor-form button[type=submit]')).toBeDisabled();
  const selection = page.locator('.ReactCrop__crop-selection');
  await expect(selection).toBeVisible();
  const beforeMove = await selection.evaluate((element) =>
    parseFloat((element as HTMLElement).style.left),
  );
  await selection.focus();
  await selection.press('ArrowRight');
  await expect
    .poll(() => selection.evaluate((element) => parseFloat((element as HTMLElement).style.left)))
    .toBeGreaterThan(beforeMove);
  await page.getByLabel('Perbesar foto', { exact: true }).focus();
  await page.getByLabel('Perbesar foto', { exact: true }).press('End');
  await page.getByLabel('Posisi horizontal', { exact: true }).focus();
  await page.getByLabel('Posisi horizontal', { exact: true }).press('End');
  await page.getByRole('button', { name: 'Batal potong', exact: true }).click();
  await page
    .locator('.confirmation-modal')
    .getByRole('button', { name: 'Lanjutkan', exact: true })
    .click();
  await expect(page.locator('.photo-editor img')).toHaveCount(0);
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'wide.png', mimeType: 'image/png', buffer: photo });
  await page.getByRole('button', { name: 'Gunakan foto', exact: true }).click();
  await expect(page.locator('.photo-editor img')).toBeVisible();
  await page.getByRole('button', { name: 'Simpan profil', exact: true }).click();
  await expect(
    page.locator('.profile-panel').getByText('2 Januari 1941', { exact: true }),
  ).toBeVisible();
  const url = await page.locator('.profile-hero img').getAttribute('src');
  const response = await page.request.get(url!);
  const metadata = await sharp(await response.body()).metadata();
  expect(metadata.width).toBe(600);
  expect(metadata.height).toBe(600);
  expect(metadata.format).toBe('webp');
  const etag = response.headers()['etag'];
  expect(etag).toBeTruthy();
  expect(response.headers()['cache-control']).toBe('private, no-cache');
  expect(response.headers()['server-timing']).toContain('request;dur=');
  const unchanged = await page.request.get(url!, { headers: { 'If-None-Match': etag } });
  expect(unchanged.status()).toBe(304);
  const anonymous = await browser.newContext();
  try {
    const denied = await anonymous.request.get(`http://127.0.0.1:3100${url}`, {
      headers: { 'If-None-Match': etag },
    });
    expect(denied.status()).toBe(401);
  } finally {
    await anonymous.close();
  }
  await page.getByRole('button', { name: 'Edit profil', exact: true }).click();
  await expect(page.getByLabel('Tanggal lahir', { exact: true })).toHaveValue('02/01/1941');
  const existingPhoto = await page.locator('.photo-editor img').getAttribute('src');
  await page.getByRole('button', { name: 'Potong foto', exact: true }).click();
  await expect(selection).toBeVisible();
  await page.getByRole('button', { name: 'Batal potong', exact: true }).click();
  await page
    .locator('.confirmation-modal')
    .getByRole('button', { name: 'Lanjutkan', exact: true })
    .click();
  await expect(page.locator('.photo-editor img')).toHaveAttribute('src', existingPhoto!);
  await page.getByRole('button', { name: 'Potong foto', exact: true }).click();
  await page.getByLabel('Perbesar foto', { exact: true }).focus();
  await page.getByLabel('Perbesar foto', { exact: true }).press('End');
  await page.getByRole('button', { name: 'Gunakan foto', exact: true }).click();
  await expect(page.locator('.photo-editor img')).toHaveAttribute('src', /^data:image\/webp/);
  await page.getByLabel('Tanggal lahir', { exact: true }).fill('1840');
  await page.getByRole('button', { name: 'Simpan profil', exact: true }).click();
  await expect(page.locator('.profile-panel').getByText('1840', { exact: true })).toBeVisible();
  const changed = await page.request.get(url!, { headers: { 'If-None-Match': etag } });
  expect(changed.status()).toBe(200);
  expect(changed.headers()['etag']).not.toBe(etag);
});

test('dedicated admin pages show loading feedback and protect unfinished edits', async ({
  page,
}) => {
  await login(page, true);
  await expect(page.getByRole('button', { name: 'Direktori anggota', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Tambah anggota', exact: true }).click();
  await page.getByLabel('Nama lengkap *', { exact: true }).fill('Perubahan belum disimpan');
  await page.locator('[role="dialog"]').getByRole('button', { name: 'Batal', exact: true }).click();
  await page.screenshot({ path: test.info().outputPath('discard-confirmation.png') });
  await page
    .locator('.confirmation-modal')
    .getByRole('button', { name: 'Batal', exact: true })
    .click();
  await expect(page.getByLabel('Nama lengkap *', { exact: true })).toHaveValue(
    'Perubahan belum disimpan',
  );
  await page.locator('[role="dialog"]').getByRole('button', { name: 'Batal', exact: true }).click();
  await page
    .locator('.confirmation-modal')
    .getByRole('button', { name: 'Lanjutkan', exact: true })
    .click();
  await expect(page.locator('[role="dialog"]')).toHaveCount(0);
  await page.route('**/api/accounts', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.continue();
  });
  await page.getByRole('button', { name: 'Kelola keluarga', exact: true }).click();
  await expect(page).toHaveURL(/\/kelola$/);
  await expect(page.getByRole('progressbar')).toBeVisible();
  await expect(page.locator('.skeleton').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Tambah akun', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Akses keluarga', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Permintaan profil', exact: true }).click();
  await expect(page).toHaveURL(/\/permintaan$/);
  await expect(page.locator('.tree-section')).toBeHidden();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Permintaan profil', exact: true })).toBeVisible();
});

test('member age, death year and larger photos display in both languages', async ({ page }) => {
  await login(page, true);
  const profileResponse = await page.request.get('/api/family?kind=profile&id=siti&ref=siti');
  const { person } = await profileResponse.json();
  const updated = await page.request.post('/api/people', {
    headers: { Origin: 'http://127.0.0.1:3100' },
    data: {
      action: 'save',
      id: person.id,
      person: { ...person, dob: '1980-10-07', deceased: true, dod: '2020-10-06' },
    },
  });
  expect(updated.ok()).toBe(true);
  await page.reload();
  const card = page.getByRole('button', { name: 'Buka profil Siti Nurhaliza', exact: true });
  await expect(card).toContainText('1980 – 2020');
  await find(page, 'Siti Nurhaliza');
  await expect(page.locator('.profile-details')).toContainText('Usia saat meninggal');
  await expect(page.locator('.profile-details')).toContainText('39 tahun');
  const avatar = page.locator('.profile-hero .avatar');
  expect((await avatar.boundingBox())!.width).toBe(144);
  await page
    .context()
    .addCookies([{ name: 'silsilah_locale', value: 'en', url: 'http://127.0.0.1:3100' }]);
  await page.reload();
  await page
    .getByRole('combobox', { name: 'Search name or nickname…', exact: true })
    .fill('Siti Nurhaliza');
  await page.getByRole('option').filter({ hasText: 'Siti Nurhaliza' }).first().click();
  await expect(page.locator('.profile-details')).toContainText('Age at death');
  await expect(page.locator('.profile-details')).toContainText('39 years');
  await page.request.post('/api/people', {
    headers: { Origin: 'http://127.0.0.1:3100' },
    data: {
      action: 'save',
      id: person.id,
      person: {
        ...person,
        version: (await (await page.request.get('/api/family?kind=profile&id=siti')).json()).person
          .version,
      },
    },
  });
});

test('member IDs with URL and list separators load in profiles and relationship paths', async ({
  page,
}) => {
  await login(page, true);
  const headers = { Origin: 'http://127.0.0.1:3100' };
  const backup = await (await page.request.get('/api/family?kind=export')).json();
  const suffix = Date.now(),
    personId = `a,b&c #${suffix} +x`;
  const data = { people: [{ id: personId, name: `Pemisah Uji ${suffix}`, dob: '1950' }] };
  const preview = await (
    await page.request.post('/api/import', {
      headers,
      data: { action: 'preview', mode: 'merge', data },
    })
  ).json();
  expect(
    (
      await page.request.post('/api/import', {
        headers,
        data: { action: 'apply', mode: 'merge', data, revision: preview.revision },
      })
    ).status(),
  ).toBe(200);
  try {
    const id = encodeURIComponent(personId);
    const profile = await page.request.get(`/api/family?kind=profile&id=${id}`);
    expect((await profile.json()).person.id).toBe(personId);
    // An unrelated member appears in a nearby view only through the traced path.
    const graph = await (
      await page.request.get(`/api/family?focus=siti&ref=siti&mode=nearby&depth=1&p=siti&p=${id}`)
    ).json();
    expect(graph.people.some((person: { id: string }) => person.id === personId)).toBe(true);
  } finally {
    const restorePreview = await (
      await page.request.post('/api/import', {
        headers,
        data: { action: 'preview', mode: 'replace', data: backup },
      })
    ).json();
    const restore = await page.request.post('/api/import', {
      headers,
      data: { action: 'apply', mode: 'replace', data: backup, revision: restorePreview.revision },
    });
    expect(restore.status()).toBe(200);
  }
});
