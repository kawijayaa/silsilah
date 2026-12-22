import { expect, test } from '@playwright/test';
const origin = 'http://127.0.0.1:3100';
test('admins create ancestry branches, graph filters and profile badges update, spouses are optional, and family users cannot manage branches', async ({
  page,
  context,
  browser,
}) => {
  await context.addCookies([{ name: 'silsilah_locale', value: 'id', url: origin }]);
  expect(
    (
      await page.request.post('/api/sesi', {
        headers: { Origin: origin },
        data: { username: 'admin', password: 'admin12345' },
      })
    ).ok(),
  ).toBe(true);
  await page.goto('/kelola/cabang');
  await page.getByRole('button', { name: 'Tambah cabang', exact: true }).click();
  await page.getByLabel('Nama cabang', { exact: true }).fill('Nurhaliza');
  await page.getByRole('combobox', { name: 'Cari anggota pendiri…' }).fill('Siti Nurhaliza');
  await page.getByRole('option').filter({ hasText: 'Siti Nurhaliza' }).first().click();
  await expect(page.locator('.branch-founder')).toContainText('Siti Nurhaliza');
  await expect(page.getByLabel('Sertakan pasangan saat ini', { exact: true })).not.toBeChecked();
  await page.getByRole('button', { name: 'Simpan cabang', exact: true }).click();
  await expect(page.locator('.branch-row strong')).toHaveText('Keluarga Nurhaliza');
  const meta = await (await page.request.get('/api/keluarga?jenis=info')).json();
  const branch = meta.branches.find((item: { name: string }) => item.name === 'Nurhaliza');
  await context.addCookies([{ name: 'silsilah_locale', value: 'en', url: origin }]);
  await page.reload();
  await expect(page.locator('.branch-row strong')).toHaveText('Nurhaliza Family');
  await page.getByRole('button', { name: 'Edit branch Nurhaliza Family', exact: true }).click();
  await expect(page.getByLabel('Branch name', { exact: true })).toHaveValue('Nurhaliza');
  await context.addCookies([{ name: 'silsilah_locale', value: 'id', url: origin }]);
  const filtered = await (await page.request.get(`/api/keluarga?cabang=${branch.id}`)).json();
  expect(filtered.people.map((person: { id: string }) => person.id)).toEqual(
    expect.arrayContaining(['siti', 'naufal', 'aisha']),
  );
  expect(filtered.people.map((person: { id: string }) => person.id)).not.toContain('adi');
  await page.goto('/?tampilan=semua');
  await page.getByLabel('Cabang keluarga', { exact: true }).selectOption(branch.id);
  await expect(
    page.getByLabel('Cabang keluarga', { exact: true }).locator('option:checked'),
  ).toHaveText('Keluarga Nurhaliza');
  await expect(page.locator('.tree-info')).toContainText(`${filtered.shown} dari`);
  await page
    .getByRole('combobox', { name: 'Cari nama atau nama panggilan…', exact: true })
    .fill('Siti Nurhaliza');
  await page.getByRole('option').filter({ hasText: 'Siti Nurhaliza' }).first().click();
  await expect(page.locator('.profile-branches [data-slot="badge"]')).toHaveText(
    'Keluarga Nurhaliza',
  );
  await page.getByRole('button', { name: 'Tutup profil', exact: true }).click();
  await page
    .getByRole('combobox', { name: 'Cari nama atau nama panggilan…', exact: true })
    .fill('Budi Wiratama');
  await page.getByRole('option').filter({ hasText: 'Budi Wiratama' }).first().click();
  await expect(page.getByLabel('Cabang keluarga', { exact: true })).toHaveValue('');
  await page.goto('/kelola/cabang');
  await page.getByRole('button', { name: 'Edit cabang Keluarga Nurhaliza', exact: true }).click();
  await page.getByLabel('Sertakan pasangan saat ini', { exact: true }).check();
  await page.getByRole('button', { name: 'Simpan cabang', exact: true }).click();
  await expect(page.locator('.branch-row')).toContainText(`${filtered.shown + 1} anggota aktif`);
  const exported = await (await page.request.get('/api/keluarga?jenis=ekspor')).json();
  expect(
    exported.branches.find((item: { id: string }) => item.id === branch.id).includeSpouses,
  ).toBe(true);
  const family = await browser.newContext();
  try {
    await family.request.post(`${origin}/api/sesi`, {
      headers: { Origin: origin },
      data: { username: 'keluarga', password: 'keluarga123' },
    });
    expect(
      (
        await family.request.post(`${origin}/api/cabang`, {
          headers: { Origin: origin },
          data: { action: 'delete', id: branch.id, version: 2 },
        })
      ).status(),
    ).toBe(403);
  } finally {
    await family.close();
  }
  await page.getByRole('button', { name: 'Hapus cabang Keluarga Nurhaliza', exact: true }).click();
  await page
    .locator('.confirmation-modal')
    .getByRole('button', { name: 'Hapus cabang', exact: true })
    .click();
  await expect(page.locator('.branch-row')).toHaveCount(0);
});
