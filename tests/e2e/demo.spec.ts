import { expect, test } from '@playwright/test';

test('fictional extended family exercises ancestry routing, profiles, photos and branches', async ({
  page,
  context,
}) => {
  await context.addCookies([
    { name: 'silsilah_locale', value: 'id', url: 'http://127.0.0.1:3100' },
  ]);
  const login = await page.request.post('/api/auth', {
    headers: { Origin: 'http://127.0.0.1:3100' },
    data: { username: 'admin', password: 'admin12345' },
  });
  expect(login.ok()).toBe(true);
  expect((await context.cookies()).some((cookie) => cookie.name === 'silsilah_demo_session')).toBe(
    true,
  );
  const metadata = await (await page.request.get('/api/family?kind=meta')).json();
  expect(metadata.storage).toBe('Penyimpanan lokal');
  expect(metadata.count).toBeGreaterThan(300);
  expect(metadata.branches).toHaveLength(9);
  const graph = await (await page.request.get('/api/family?focus=adi&ref=siti&mode=all')).json();
  expect(graph.shown).toBe(metadata.count);
  expect(graph.parents.filter((edge: { child: string }) => edge.child === 'adi')).toHaveLength(2);
  await page.goto('/?target=adi');
  await expect(
    page.getByRole('button', { name: 'Buka profil Aditya Pratama', exact: true }),
  ).toBeVisible();
  await expect(page.locator('.react-flow__edge-parent').first()).toBeAttached();
  await expect(page.locator('.graph-status.error')).toHaveCount(0);
  await page.screenshot({ path: 'test-results/synthetic-ancestry.png', fullPage: true });
  const search = page.getByRole('combobox', {
    name: 'Cari nama atau nama panggilan…',
    exact: true,
  });
  await search.fill('Siti Nurhaliza');
  await page.getByRole('option').filter({ hasText: 'Siti Nurhaliza' }).first().click();
  await expect
    .poll(() =>
      page.locator('.profile-hero img').evaluate((image: HTMLImageElement) => image.naturalWidth),
    )
    .toBe(600);
  await expect(page.locator('.profile-details')).toContainText('Usia');
  await page.getByRole('button', { name: 'Tutup profil', exact: true }).click();
  const before = graph.shown;
  await page.getByLabel('Cabang keluarga', { exact: true }).selectOption('demo-branch-0');
  await expect
    .poll(async () => {
      const filtered = await (
        await page.request.get('/api/family?focus=adi&ref=siti&mode=all&branch=demo-branch-0')
      ).json();
      return filtered.shown;
    })
    .toBeLessThan(before);
  await expect(page.locator('.react-flow__edge-parent').first()).toBeAttached();
});
