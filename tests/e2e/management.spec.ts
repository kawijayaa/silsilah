import { readFile, rename, writeFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
const origin = 'http://127.0.0.1:3100';
test.beforeEach(async ({ page, context }) => {
  await context.addCookies([{ name: 'silsilah_locale', value: 'id', url: origin }]);
  expect(
    (
      await page.request.post('/api/sesi', {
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
  await nav.getByRole('link', { name: 'Cabang keluarga' }).click();
  await expect(page).toHaveURL(/\/kelola\/cabang$/);

  await page.goBack();
  await expect(page).toHaveURL(/\/kelola$/);
  await expect(page.locator('.overview-pending')).toBeVisible();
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

test('names recorded in capitals are shown first, then tidied together', async ({ page }) => {
  // Saving and importing tidy names already, so older records are written straight to storage.
  const file = '.data/e2e/family.json';
  const edit = async (change: (family: any) => void) => {
    const family = JSON.parse(await readFile(file, 'utf8'));
    change(family);
    family.revision++;
    await writeFile(`${file}.test`, JSON.stringify(family));
    await rename(`${file}.test`, file);
  };
  // Any change makes sure the file exists.
  const added = await page.request.post('/api/anggota', {
    headers: { Origin: origin },
    data: {
      action: 'save',
      person: {
        name: 'UJI KAPITAL',
        nickname: 'UJI',
        gender: 'unknown',
        dob: '',
        residence: '',
        occupation: '',
        biography: '',
        education: [],
        expertise: [],
        interests: [],
        photo: '',
        deceased: false,
      },
    },
  });
  expect(added.ok()).toBe(true);
  const { id } = await added.json();
  try {
    await edit((family) => {
      const person = family.people.find((p: any) => p.id === id);
      expect(person).toMatchObject({ name: 'Uji Kapital', nickname: 'Uji' });
      Object.assign(person, { name: 'HJ. UJI BINTI KAPITAL', nickname: 'UJI', nicknames: ['UJI'] });
    });
    await page.goto('/kelola/data');
    const panel = page.locator('.name-tidier');
    const row = panel.getByRole('row').filter({ hasText: 'HJ. UJI BINTI KAPITAL (UJI)' });
    await expect(row).toContainText('Hj. Uji binti Kapital (Uji)');
    const stale = await page.request.post('/api/nama', {
      headers: { Origin: origin },
      data: { revision: 0 },
    });
    expect(stale.status()).toBe(409);
    await panel.getByRole('button', { name: /^Rapikan nama \d+ anggota$/ }).click();
    await expect(page.locator('.toast')).toContainText('dirapikan');
    await expect(panel).toContainText('Tidak ada nama yang seluruhnya huruf besar.');
    const profile = await page.request.get(`/api/keluarga?jenis=profil&id=${id}`);
    expect((await profile.json()).person).toMatchObject({
      name: 'Hj. Uji binti Kapital',
      nickname: 'Uji',
      nicknames: ['Uji'],
    });
  } finally {
    await edit((family) => {
      family.people = family.people.filter((p: any) => p.id !== id);
    });
  }
});
