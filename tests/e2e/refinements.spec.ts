import { test, expect } from '@playwright/test';
test('the first visit opens in Indonesian and remembers a language chosen on the sign-in page', async ({
  page,
  context,
}) => {
  await page.goto('/masuk');
  await expect(page.locator('[role="dialog"]')).toHaveCount(0);
  await expect(page.getByLabel('Nama pengguna', { exact: true })).toBeVisible();
  await page.getByLabel('Bahasa', { exact: true }).selectOption('en');
  await expect(page.getByLabel('Username', { exact: true })).toBeVisible();
  await expect
    .poll(async () => (await context.cookies()).find((c) => c.name === 'silsilah_locale')?.value)
    .toBe('en');
  await page.reload();
  await expect(page.getByLabel('Username', { exact: true })).toBeVisible();
});
test('profile photo is above fields, death date is persisted, education years are optional, and X asks before discarding', async ({
  page,
  context,
}) => {
  await context.addCookies([
    { name: 'silsilah_locale', value: 'id', url: 'http://127.0.0.1:3100' },
  ]);
  await page.request.post('/api/sesi', {
    headers: { Origin: 'http://127.0.0.1:3100' },
    data: { username: 'admin', password: 'admin12345' },
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Tambah anggota', exact: true }).click();
  // Adding starts with the essentials; the photo and the rest wait behind one line.
  await expect(page.locator('.photo-editor')).toBeHidden();
  await page.getByRole('radio', { name: 'Belum tahu', exact: true }).check();
  await page.getByLabel('Nama lengkap *', { exact: true }).fill('Anggota meninggal pengujian');
  await page.getByLabel('Tanggal lahir', { exact: true }).fill('01/01/1900');
  await page.getByLabel('Sudah meninggal dunia', { exact: true }).check();
  await page.getByLabel('Tanggal meninggal', { exact: true }).fill('02/03/1980');
  await page.getByRole('button', { name: 'Simpan profil', exact: true }).click();
  await expect(
    page.locator('.profile-panel').getByText('2 Maret 1980', { exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Edit profil', exact: true }).click();
  const photo = await page.locator('.photo-editor').boundingBox();
  const name = await page.getByLabel('Nama lengkap *', { exact: true }).boundingBox();
  expect(photo!.y + photo!.height).toBeLessThan(name!.y);
  await expect(page.getByLabel('Tanggal meninggal', { exact: true })).toHaveValue('02/03/1980');
  await page.getByRole('button', { name: 'Tambah pendidikan', exact: true }).click();
  await expect(
    page.getByLabel('Tahun mulai', { exact: true }).locator('..').locator('.required-mark'),
  ).toHaveCount(0);
  await page
    .locator('.editor-form')
    .evaluate((form) => (form.closest('[role="dialog"]')!.scrollTop = 0));
  await page.locator('.modal').getByRole('button', { name: 'Tutup', exact: true }).click();
  await page
    .locator('.confirmation-modal')
    .getByRole('button', { name: 'Buang', exact: true })
    .click();
  await expect(page.locator('.editor-form')).toHaveCount(0);
  await expect(page.locator('.confirmation-modal')).toHaveCount(0);
});

test('login preferences and credit sit below the form, and identity has no preferences', async ({
  page,
  context,
}) => {
  await context.addCookies([
    { name: 'silsilah_locale', value: 'id', url: 'http://127.0.0.1:3100' },
  ]);
  await page.goto('/masuk');
  const form = await page.locator('.login-card').boundingBox();
  const footer = await page.locator('.login-footer').boundingBox();
  expect(footer!.y).toBeGreaterThanOrEqual(form!.y + form!.height);
  expect(footer!.y + footer!.height).toBeLessThanOrEqual(720);
  await expect(page.locator('.login-footer').getByLabel('Bahasa', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'muhammadoka.dev', exact: true })).toHaveAttribute(
    'href',
    'https://muhammadoka.dev',
  );
  await page.screenshot({ path: '/tmp/silsilah-login-refined.png', animations: 'disabled' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: '/tmp/silsilah-login-refined-mobile.png', animations: 'disabled' });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.request.post('/api/sesi', {
    headers: { Origin: 'http://127.0.0.1:3100' },
    data: { username: 'keluarga', password: 'keluarga123' },
  });
  await page.goto('/masuk/siapa');
  await expect(
    page.getByRole('heading', { name: 'Siapa Anda dalam keluarga?', exact: true }),
  ).toBeVisible();
  await expect(page.locator('.identify-card .preference-controls')).toHaveCount(0);
});

test('collapsed navigation retains branding, roles translate, and tree controls match', async ({
  page,
  context,
}) => {
  await context.addCookies([
    { name: 'silsilah_locale', value: 'id', url: 'http://127.0.0.1:3100' },
  ]);
  await page.request.post('/api/sesi', {
    headers: { Origin: 'http://127.0.0.1:3100' },
    data: { username: 'keluarga', password: 'keluarga123' },
  });
  await page.request.patch('/api/sesi', {
    headers: { Origin: 'http://127.0.0.1:3100' },
    data: { personId: 'siti' },
  });
  await page.goto('/');
  await expect(page.locator('.account small')).toHaveText('Keluarga');
  await page.getByLabel('Tampilan lainnya', { exact: true }).selectOption('nearby');
  const depth = await page
    .locator('.depth-select')
    .filter({ hasText: 'Jumlah generasi' })
    .boundingBox();
  const reference = await page.locator('.reference-select').boundingBox();
  expect(depth!.width).toBeCloseTo(reference!.width, 0);
  await page.getByRole('button', { name: 'Pengaturan', exact: true }).click();
  await page.getByLabel('Bahasa', { exact: true }).selectOption('en');
  await expect(page.locator('.account small')).toHaveText('Family');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Find relationship', exact: true }).click();
  await expect(page.locator('.settings-popover')).toHaveCount(0);
  await expect(page.locator('nav .nav-item.active')).toHaveCount(1);
  await expect(page.locator('nav .nav-item.active')).toHaveText('Find relationship');
  await page.getByRole('button', { name: 'Family tree', exact: true }).click();
  await expect(page.locator('nav .nav-item.active')).toHaveText('Family tree');
  await page.getByRole('button', { name: 'Hide navigation', exact: true }).click();
  await expect(page.locator('.collapsed-brand')).toBeVisible();
  await expect(page.locator('.collapsed-brand')).toHaveText('silsilah');
  await page.screenshot({ path: '/tmp/silsilah-collapsed-brand.png', animations: 'disabled' });
  await page.getByRole('button', { name: 'Show navigation', exact: true }).click();
  await expect(page.locator('.app-shell:visible .sidebar')).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  // Phones start with the tree menu collapsed.
  await page.getByRole('button', { name: /^Show tree menu/ }).click();
  const mobileDepth = await page
    .locator('.depth-select')
    .filter({ hasText: 'Generations' })
    .boundingBox();
  const mobileReference = await page.locator('.reference-select').boundingBox();
  expect(mobileDepth!.width).toBeCloseTo(mobileReference!.width, 0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test('shadcn controls support calendar keyboard dismissal and reduced motion', async ({
  page,
  context,
}) => {
  await context.addCookies([
    { name: 'silsilah_locale', value: 'id', url: 'http://127.0.0.1:3100' },
  ]);
  await page.request.post('/api/sesi', {
    headers: { Origin: 'http://127.0.0.1:3100' },
    data: { username: 'admin', password: 'admin12345' },
  });
  await page.goto('/');
  await expect(page.locator('.app-shell:visible .sidebar')).toBeVisible();
  expect(
    await page
      .locator('.app-shell:visible .sidebar')
      .evaluate((el) => getComputedStyle(el).transitionDuration),
  ).toContain('0.18s');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect(
    await page
      .locator('.app-shell:visible .sidebar')
      .evaluate((el) => getComputedStyle(el).transitionDuration),
  ).toBe('0s');
  await page.getByRole('button', { name: 'Sembunyikan navigasi', exact: true }).click();
  await expect(page.locator('.app-shell:visible .sidebar')).toBeHidden();
  await page.getByRole('button', { name: 'Tampilkan navigasi', exact: true }).click();
  await expect(page.locator('.app-shell:visible .sidebar')).toBeVisible();
  await page.getByRole('button', { name: 'Tambah anggota', exact: true }).click();
  await expect(page.locator('.editor-form [data-slot="input"]').first()).toBeVisible();
  await page.getByLabel('Tanggal lahir', { exact: true }).fill('1900');
  await page.getByRole('button', { name: 'Pilih tanggal lahir', exact: true }).click();
  await expect(page.locator('[data-slot="popover-content"]')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-slot="popover-content"]')).toHaveCount(0);
  await expect(page.locator('.editor-form')).toBeVisible();
  await expect(page.locator('.confirmation-modal')).toHaveCount(0);
  await page.locator('.modal').getByRole('button', { name: 'Tutup', exact: true }).click();
});

test('searching in the "seen from" dialog never makes the dialog scroll', async ({ page }) => {
  await page.request.post('/api/sesi', {
    headers: { Origin: 'http://127.0.0.1:3100' },
    data: { username: 'admin', password: 'admin12345' },
  });
  for (const [width, height] of [
    [1280, 720],
    [320, 568],
  ]) {
    await page.setViewportSize({ width, height });
    await page.goto('/?fokus=siti&dari=naufal');
    // Phones start with these choices folded away.
    if (width < 760) await page.getByRole('button', { name: /Dilihat dari:/ }).click();
    await page.locator('.reference-select').click();
    const dialog = page.getByRole('dialog', { name: 'Lihat keluarga dari siapa?' });
    await dialog.getByRole('combobox').fill('a');
    const results = dialog.getByRole('listbox');
    await expect(results.getByRole('option').first()).toBeVisible();
    expect(await dialog.evaluate((box) => getComputedStyle(box).overflowY)).toBe('visible');
    const box = (await results.boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(height);
    // The last result can still be reached and picked.
    await results.getByRole('option').last().click();
    await expect(dialog).toHaveCount(0);
  }
});
