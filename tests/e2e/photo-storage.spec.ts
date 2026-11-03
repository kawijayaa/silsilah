import { expect, test } from '@playwright/test';

test('stored photo editor uses the same working image URL as member details', async ({
  page,
  context,
}) => {
  await context.addCookies([
    { name: 'silsilah_locale', value: 'id', url: 'http://127.0.0.1:3100' },
  ]);
  await page.request.post('/api/auth', {
    headers: { Origin: 'http://127.0.0.1:3100' },
    data: { username: 'admin', password: 'admin12345' },
  });
  const reference = `storage:profiles/${'a'.repeat(64)}.webp`;
  const sharp = (await import('sharp')).default;
  const image = await sharp({
    create: { width: 600, height: 600, channels: 3, background: '#008080' },
  })
    .webp()
    .toBuffer();
  await page.route('**/api/family?kind=profile*', async (route) => {
    const response = await route.fetch(),
      data = await response.json();
    await route.fulfill({
      response,
      json: { ...data, person: { ...data.person, photo: reference } },
    });
  });
  await page.route('**/api/photos?*', async (route) => {
    expect(new URL(route.request().url()).searchParams.get('size')).toBe('profile');
    await route.fulfill({ contentType: 'image/webp', body: image });
  });
  await page.goto('/');
  await page
    .getByRole('combobox', { name: 'Cari nama atau nama panggilan…', exact: true })
    .fill('Siti Nurhaliza');
  await page.getByRole('option').filter({ hasText: 'Siti Nurhaliza' }).first().click();
  const memberPhoto = page.locator('.profile-hero img');
  await expect(memberPhoto).toBeVisible();
  await expect
    .poll(() => memberPhoto.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBe(600);
  const source = await memberPhoto.getAttribute('src');
  await page.getByRole('button', { name: 'Edit profil', exact: true }).click();
  const preview = page.locator('.photo-editor img');
  await expect(preview).toHaveAttribute('src', source!);
  await expect.poll(() => preview.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(600);
});
