import { expect, test, type Page } from '@playwright/test';
const origin = 'http://127.0.0.1:3100';
const headers = { Origin: origin };
test.beforeEach(async ({ context }) => {
  await context.addCookies([{ name: 'silsilah_locale', value: 'id', url: origin }]);
});
async function admin(page: Page) {
  await page.request.post('/api/sesi', {
    headers,
    data: { username: 'admin', password: 'admin12345' },
  });
}
async function openProfile(page: Page, name: string) {
  await page
    .getByRole('combobox', { name: 'Cari nama atau nama panggilan…', exact: true })
    .fill(name);
  await page.getByRole('option').filter({ hasText: name }).first().click();
  await expect(page.locator('.profile-panel h2')).toHaveText(name);
}
/** Restores the family afterwards: these tests add and archive members. */
async function withRestoredFamily(page: Page, run: () => Promise<void>) {
  const backup = await (await page.request.get('/api/keluarga?jenis=ekspor')).json();
  try {
    await run();
  } finally {
    const preview = await (
      await page.request.post('/api/impor', {
        headers,
        data: { action: 'preview', mode: 'replace', data: backup },
      })
    ).json();
    const restore = await page.request.post('/api/impor', {
      headers,
      data: { action: 'apply', mode: 'replace', data: backup, revision: preview.revision },
    });
    expect(restore.status()).toBe(200);
  }
}

test('the tree view lives in the URL: Back restores it and shared links open it', async ({
  page,
}) => {
  await admin(page);
  await page.goto('/');
  await expect(page.locator('.member-card').first()).toBeVisible();
  const otherViews = page.getByLabel('Tampilan lainnya', { exact: true });
  await otherViews.selectOption('ancestors');
  await expect(page).toHaveURL(/tampilan=leluhur/);
  await expect(page).toHaveURL(/generasi=2/);
  await otherViews.selectOption('descendants');
  await expect(page).toHaveURL(/tampilan=keturunan/);
  await page.goBack();
  await expect(otherViews).toHaveValue('ancestors');
  // Going back past the first change returns to the view the page opened with.
  await page.goBack();
  await expect(page.getByRole('button', { name: 'Keluarga saya', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.goForward();
  await expect(otherViews).toHaveValue('ancestors');
  // A shared link restores the reference person and view.
  await page.goto('/?dari=budi&fokus=budi&tampilan=dekat&generasi=1');
  await expect(page.locator('.reference-select strong')).toHaveText(/Budi/);
  await expect(otherViews).toHaveValue('nearby');
  await expect(page.locator('.member-card.reference')).toContainText('Budi');
});

test('admins quick-add relatives, see duplicate warnings, undo archiving and read member history', async ({
  page,
}) => {
  await admin(page);
  await page.goto('/');
  await withRestoredFamily(page, async () => {
    const suffix = Date.now();
    const name = `Anak Uji ${suffix}`;
    await openProfile(page, 'Siti Nurhaliza');
    await page.getByRole('button', { name: 'Tambah anak', exact: true }).click();
    const editor = page.locator('.editor-form');
    await expect(
      page.getByRole('heading', { name: 'Tambah anak untuk Siti Nurhaliza' }),
    ).toBeVisible();
    await editor.getByLabel('Nama lengkap').fill(name);
    await editor.getByRole('radio', { name: 'Belum tahu', exact: true }).check();
    await editor.getByRole('button', { name: 'Simpan profil', exact: true }).click();
    // The profile stays on the parent so another child can be added straight away.
    await expect(page.locator('.profile-panel h2')).toHaveText('Siti Nurhaliza');
    await page.locator('.profile-panel .relatives button').filter({ hasText: name }).click();
    await expect(page.locator('.profile-panel h2')).toHaveText(name);
    await expect(page.locator('.profile-panel .relatives')).toContainText('Siti Nurhaliza');
    await expect(page.locator('.profile-panel .relatives')).toContainText('Orang tua');
    // Relative names were once white on white and clipped to a narrow column.
    const row = await page
      .locator('.profile-panel .relatives > button')
      .first()
      .evaluate((button) => ({
        color: getComputedStyle(button.querySelector('strong')!).color,
        width: button.querySelector('span:nth-child(2)')!.getBoundingClientRect().width,
      }));
    expect(row.color).not.toBe('rgb(255, 255, 255)');
    expect(row.width).toBeGreaterThan(100);
    await page.getByRole('button', { name: 'Tutup profil', exact: true }).click();

    // Adding the same name again warns before creating a second record.
    await page.locator('.workspace-header').getByRole('button', { name: 'Tambah anggota' }).click();
    await editor.getByLabel('Nama lengkap').fill(name);
    await editor.getByRole('radio', { name: 'Belum tahu', exact: true }).check();
    await editor.getByRole('button', { name: 'Simpan profil', exact: true }).click();
    await expect(page.locator('.duplicate-warning')).toContainText(name);
    await page.getByRole('button', { name: 'Tetap simpan', exact: true }).click();
    await expect(page.locator('.profile-panel h2')).toHaveText(name);

    // Archiving offers an undo that restores the member.
    await page.getByRole('button', { name: 'Arsipkan anggota', exact: true }).click();
    const toast = page.locator('.toast');
    await expect(toast).toContainText('Anggota diarsipkan.');
    await toast.getByRole('button', { name: 'Urungkan', exact: true }).click();
    await expect(page.locator('.profile-panel h2')).toHaveText(name);

    // Change history: per member, and filterable in Kelola.
    await page.locator('.profile-history summary').click();
    await expect(page.locator('.profile-history .audit-list')).toContainText('Memulihkan');
    expect(
      (
        await (
          await page.request.get(`/api/keluarga?jenis=riwayat&kata=${encodeURIComponent(name)}`)
        ).json()
      ).total,
    ).toBeGreaterThanOrEqual(3);
  });
});

test('removed relationships can be restored from the relationship editor', async ({ page }) => {
  await admin(page);
  await page.goto('/');
  await withRestoredFamily(page, async () => {
    await openProfile(page, 'Siti Nurhaliza');
    const before = await page.locator('.profile-panel .relatives button').count();
    await page.getByRole('button', { name: 'Edit hubungan', exact: true }).click();
    await page.locator('.recorded-relations summary').click();
    await page.locator('.recorded-relations .existing-link button').first().click();
    const notice = page.locator('.link-form .profile-feedback');
    await expect(notice).toContainText('dihapus');
    await notice.getByRole('button', { name: 'Urungkan', exact: true }).click();
    await expect(notice).toHaveCount(0);
    await page.getByRole('button', { name: 'Tutup', exact: true }).click();
    await expect(page.locator('.profile-panel .relatives button')).toHaveCount(before);
  });
});

test('an unfinished wedding date is never saved as an empty or older one', async ({ page }) => {
  await admin(page);
  await page.goto('/');
  await withRestoredFamily(page, async () => {
    let saves = 0;
    page.on('request', (request) => {
      if (request.method() === 'POST' && request.url().endsWith('/api/anggota')) saves++;
    });
    await openProfile(page, 'Siti Nurhaliza');
    await page.getByRole('button', { name: 'Edit hubungan', exact: true }).click();
    const editor = page.locator('.link-form');
    await editor.locator('.recorded-relations summary').click();
    await editor
      .getByRole('button', { name: /^Tanggal menikah: / })
      .first()
      .click();
    const recorded = editor.locator('.married-form');
    await recorded.getByLabel('Tanggal menikah', { exact: true }).fill('31/02/1990');
    await recorded.getByRole('button', { name: 'Simpan tanggal' }).click();
    await expect(recorded.getByLabel('Tanggal menikah', { exact: true })).toBeFocused();
    expect(saves).toBe(0);
    await recorded.getByLabel('Tanggal menikah', { exact: true }).fill('12/05/1990');
    await recorded.getByRole('button', { name: 'Simpan tanggal' }).click();
    await expect(recorded).toHaveCount(0);
    await expect(editor.locator('.recorded-relations')).toContainText('1990');
    expect(saves).toBe(1);

    await editor.getByRole('combobox', { name: 'Cari nama atau nama panggilan…' }).fill('Naufal');
    await editor.getByRole('option', { name: /Naufal/ }).click();
    await editor
      .getByRole('combobox', { name: 'Jenis hubungan', exact: true })
      .selectOption('partner');
    const added = editor.getByLabel('Tanggal menikah', { exact: true });
    await added.fill('31/02/1990');
    await editor.getByRole('button', { name: 'Simpan hubungan' }).click();
    await expect(added).toBeFocused();
    expect(saves).toBe(1);
  });
});

test('relationship paths explain each step in plain words', async ({ page }) => {
  await admin(page);
  await page.goto('/?halaman=hubungan');
  await page.getByRole('combobox', { name: 'Cari anggota keluarga…' }).fill('Budi');
  await page.getByRole('option').filter({ hasText: 'Budi Wiratama' }).click();
  const explanation = page.locator('.path-explanation');
  await expect(explanation.locator('li').first()).toBeHidden();
  await explanation.getByText('Lihat penjelasan').click();
  await expect(explanation.locator('li').first()).toContainText(/adalah (ayah|ibu)/);
});

test('tree options show the legend, remember the minimap, and export the view', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await admin(page);
  await page.goto('/');
  await expect(page.locator('.member-card').first()).toBeVisible();
  await expect(page.locator('.react-flow__minimap')).toHaveCount(0);
  await expect(page.locator('.graph-legend')).toHaveCount(0);
  const options = page.getByRole('button', { name: 'Opsi silsilah', exact: true });
  await options.click();
  await expect(page.locator('.graph-legend')).toBeVisible();
  await page.getByLabel('Peta kecil', { exact: true }).check();
  await expect(page.locator('.react-flow__minimap')).toBeVisible();
  await page.reload();
  await expect(page.locator('.member-card').first()).toBeVisible();
  await expect(page.locator('.react-flow__minimap')).toBeVisible();
  await options.click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Unduh gambar tampilan ini', exact: true }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('silsilah.png');
  const bytes = await (await file.createReadStream()).toArray();
  const png = Buffer.concat(bytes);
  expect(png.subarray(1, 4).toString()).toBe('PNG');
  expect(png.length).toBeGreaterThan(10000);
  await page.keyboard.press('Escape');
  // Zoomed far out, cards switch to their simpler style.
  for (let i = 0; i < 6; i++)
    await page.getByRole('button', { name: 'Perkecil silsilah', exact: true }).click();
  await expect(page.locator('.graph-area.zoomed-out')).toBeVisible();
});

test('members are told when an admin has reviewed their profile request', async ({
  page,
  browser,
}) => {
  await admin(page);
  await withRestoredFamily(page, async () => {
    const member = await browser.newContext();
    await member.addCookies([{ name: 'silsilah_locale', value: 'id', url: origin }]);
    const memberPage = await member.newPage();
    await memberPage.request.post('/api/sesi', {
      headers,
      data: { username: 'keluarga', password: 'keluarga123' },
    });
    await memberPage.request.patch('/api/sesi', { headers, data: { personId: 'siti' } });
    const { person } = await (
      await memberPage.request.get('/api/keluarga?jenis=profil&id=siti')
    ).json();
    const { id: _id, archived: _archived, ...values } = person;
    const submitted = await memberPage.request.post('/api/permintaan', {
      headers,
      data: {
        action: 'submit',
        id: 'siti',
        person: { ...values, occupation: `Uji ${Date.now()}` },
      },
    });
    expect(submitted.status()).toBe(200);
    const { requestId } = await submitted.json();
    const reviewed = await page.request.post('/api/permintaan', {
      headers,
      data: { action: 'reject', id: requestId, reason: 'Data pekerjaan perlu dicek.' },
    });
    expect(reviewed.status()).toBe(200);
    await memberPage.goto('/');
    const notice = memberPage.locator('.review-notice');
    await expect(notice).toContainText('ditolak');
    await expect(notice).toContainText('Data pekerjaan perlu dicek.');
    await notice.getByRole('button', { name: 'Tutup', exact: true }).click();
    await expect(notice).toHaveCount(0);
    await memberPage.reload();
    await expect(memberPage.locator('.member-card').first()).toBeVisible();
    await expect(notice).toHaveCount(0);
    await member.close();
  });
});
