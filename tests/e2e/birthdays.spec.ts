import { expect, test } from '@playwright/test';

const origin = 'http://127.0.0.1:3100';

test('birthdays are listed from today on, can be filtered, and open the profile', async ({
  page,
}) => {
  await page.request.post('/api/sesi', {
    headers: { Origin: origin },
    data: { username: 'admin', password: 'admin12345' },
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Ulang tahun', exact: true }).click();
  await expect(page).toHaveURL(/\/ulang-tahun$/);
  const list = page.getByRole('region', { name: 'Ulang tahun', exact: true });
  const rows = list.locator('.birthday-row');
  await expect(rows.first()).toBeVisible();
  const dates = await list
    .locator('time')
    .evaluateAll((items) => items.map((item) => item.getAttribute('datetime')!));
  expect(dates.length).toBeGreaterThan(5);
  expect(dates).toEqual([...dates].sort());

  await list.getByRole('searchbox', { name: 'Saring daftar' }).fill('Naufal');
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText(/Berusia \d+ tahun/);
  await rows.click();
  const profile = page.getByRole('complementary', { name: 'Profil anggota', exact: true });
  await expect(profile).toContainText('Naufal Aditya');
  // The tree is another page here, so this has to go there.
  await profile.getByRole('button', { name: /^Lihat dari/ }).click();
  await expect(page).toHaveURL(/dari=naufal/);
  await expect(page.locator('.member-card.reference')).toContainText('Naufal');
});

test('birthdays fit a small phone in both languages', async ({ page, context }) => {
  await page.request.post('/api/sesi', {
    headers: { Origin: origin },
    data: { username: 'admin', password: 'admin12345' },
  });
  await page.setViewportSize({ width: 320, height: 640 });
  for (const locale of ['id', 'en']) {
    await context.addCookies([{ name: 'silsilah_locale', value: locale, url: origin }]);
    await page.goto('/ulang-tahun');
    await expect(page.locator('.birthday-row').first()).toBeVisible();
    const cut = await page
      .locator('.birthdays, .birthdays *:not(option)')
      .evaluateAll(
        (items) =>
          items.filter(
            (item) =>
              item.getBoundingClientRect().right > innerWidth + 1 ||
              (item.clientWidth > 0 &&
                getComputedStyle(item).overflowX !== 'visible' &&
                !(item instanceof HTMLInputElement) &&
                item.scrollWidth > item.clientWidth + 1),
          ).length,
      );
    expect(cut).toBe(0);
  }
});
