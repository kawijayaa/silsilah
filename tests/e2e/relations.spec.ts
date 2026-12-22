import { expect, test, type Page } from '@playwright/test';

const origin = 'http://127.0.0.1:3100';
const admin = (page: Page) =>
  page.request.post('/api/sesi', {
    headers: { Origin: origin },
    data: { username: 'admin', password: 'admin12345' },
  });
const answer = (page: Page) => page.locator('.relation-result');

test('picking one person answers at once, survives a refresh, and Back undoes it', async ({
  page,
}) => {
  await admin(page);
  await page.goto('/?halaman=hubungan&dari=naufal');
  const search = page.getByRole('combobox', { name: 'Cari anggota keluarga…' });
  await search.fill('Rizky');
  const option = page.locator('.relation-question [role=option]').first();
  // Parents tell relatives with the same name apart.
  await expect(option).toContainText('Anak dari');
  await option.click();
  await expect(answer(page).getByRole('heading', { level: 2 })).toHaveText('Paman (adik ibu)');
  await expect(answer(page)).toContainText('Sebaliknya, Naufal Aditya adalah keponakan');
  await expect(answer(page).locator('.relation-node.start')).toContainText('Naufal Aditya');
  await expect(page).toHaveURL(/halaman=hubungan.*dengan=rizky/);
  await page.reload();
  await expect(answer(page).getByRole('heading', { level: 2 })).toHaveText('Paman (adik ibu)');
  await search.fill('Alya');
  await page.locator('.relation-question [role=option]').first().click();
  await expect(answer(page)).toContainText('Leluhur bersama: Rahmat Wiratama (kakek)');
  await page.goBack();
  await expect(answer(page).getByRole('heading', { level: 2 })).toHaveText('Paman (adik ibu)');
  // Asking again from the menu starts over, offering whoever was looked up last.
  await page.getByRole('button', { name: 'Cari hubungan', exact: true }).click();
  await expect(answer(page)).toHaveCount(0);
  await page.locator('.relation-recent').getByRole('button').filter({ hasText: 'Alya' }).click();
  await expect(answer(page).getByRole('heading', { level: 2 })).toHaveText('Sepupu pertama');
});

test('a profile links to the drawing, which opens profiles and the tree', async ({ page }) => {
  await admin(page);
  await page.goto('/?fokus=siti&dari=naufal');
  await page.getByRole('combobox', { name: 'Cari nama atau nama panggilan…' }).fill('Alya');
  await page.locator('.workspace-search [role=option]').first().click();
  const profile = page.getByRole('complementary', { name: 'Profil anggota', exact: true });
  await expect(profile.locator('.generation-box')).toContainText('Sepupu pertama Naufal');
  await profile.getByRole('button', { name: 'Lihat hubungannya', exact: true }).click();
  await expect(profile).toHaveCount(0);
  await answer(page).locator('.relation-node').filter({ hasText: 'Rahmat' }).click();
  await expect(profile).toContainText('Rahmat Wiratama');
  await page.getByRole('button', { name: 'Tutup profil', exact: true }).click();
  await answer(page).getByRole('button', { name: 'Lihat jalur di silsilah' }).click();
  await expect(page.locator('.member-card.highlighted').first()).toBeVisible();
});

test('changing who it is worked out from keeps the other person', async ({ page }) => {
  await admin(page);
  await page.goto('/?halaman=hubungan&dari=naufal&dengan=rizky');
  await expect(answer(page)).toBeVisible();
  await page.getByRole('button', { name: 'Ganti dilihat dari siapa', exact: true }).click();
  await page.getByRole('combobox', { name: 'Lihat dari siapa?' }).fill('Siti');
  await page.locator('.relation-from-change [role=option]').first().click();
  await expect(page.locator('.tool-panel-heading')).toContainText('Siti Nurhaliza');
  await expect(answer(page).getByRole('heading', { level: 2 })).toHaveText('Adik kandung');
});

test('a shared answer asks for a sign-in first, then opens in full on a phone', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/?halaman=hubungan&dari=naufal&dengan=alya');
  await expect(page).toHaveURL(/\/masuk\?lanjut=/);
  await page.getByLabel('Nama pengguna', { exact: true }).fill('admin');
  await page.getByLabel('Kata sandi', { exact: true }).fill('admin12345');
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
  await expect(answer(page).getByRole('heading', { level: 2 })).toHaveText('Sepupu pertama');
  const whatsapp = answer(page).getByRole('link', { name: 'Kirim lewat WhatsApp' });
  expect(decodeURIComponent((await whatsapp.getAttribute('href'))!)).toContain(
    '/?halaman=hubungan&dari=naufal&dengan=alya',
  );
  const drawing = page.locator('.relation-drawing-scroll');
  expect(await drawing.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('links shared under the old English addresses still open the same view', async ({ page }) => {
  await admin(page);
  await page.goto('/?tool=relations&ref=naufal&with=alya');
  await expect(answer(page).getByRole('heading', { level: 2 })).toHaveText('Sepupu pertama');
  await expect(page).toHaveURL(/halaman=hubungan&dari=naufal&dengan=alya/);
  await page.goto('/?target=siti&mode=list');
  await expect(page.locator('.family-list')).toBeVisible();
});
