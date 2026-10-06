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
  await page.setViewportSize({ width: 1600, height: 1000 });
  await page.goto('/?target=adi');
  await expect(
    page.getByRole('button', { name: 'Buka profil Aditya Pratama', exact: true }),
  ).toBeVisible();
  await expect(page.locator('.react-flow__edge-parent').first()).toBeAttached();
  await expect(page.locator('.graph-status.error')).toHaveCount(0);
  await page.getByRole('button', { name: 'Perkecil silsilah', exact: true }).click();
  await page.getByRole('button', { name: 'Perkecil silsilah', exact: true }).click();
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
  const longName = 'Muhammad Arya Pradipta Kusumawardana Suryadinata Prawiranegara';
  await search.fill(longName);
  await page.getByRole('option').filter({ hasText: longName }).first().click();
  await page.getByRole('button', { name: 'Tutup profil', exact: true }).click();
  const longCard = page.getByRole('button', { name: `Buka profil ${longName}`, exact: true });
  await expect(longCard).toBeVisible();
  expect(
    await longCard.evaluate((card) => {
      const identity = card.querySelector('.member-identity')!.getBoundingClientRect();
      const footer = card.querySelector('.member-bottom')!.getBoundingClientRect();
      return identity.bottom <= footer.top;
    }),
  ).toBe(true);
  const unnamedRelation = graph.people.find((person: { generation: string }) =>
    person.generation.includes('→'),
  );
  expect(unnamedRelation).toBeDefined();
  await search.fill(unnamedRelation.name);
  await page.getByRole('option').filter({ hasText: unnamedRelation.name }).first().click();
  await expect(page.locator('.profile-details')).toBeVisible();
  await expect(page.locator('.generation-box')).toHaveCount(0);
  await page.getByRole('button', { name: 'Tutup profil', exact: true }).click();
  const unnamedCard = page.getByRole('button', {
    name: `Buka profil ${unnamedRelation.name}`,
    exact: true,
  });
  await expect(unnamedCard).toBeVisible();
  await expect(unnamedCard.locator('.level-badge')).toHaveCount(0);
  await expect(page.locator('.level-badge').filter({ hasText: '→' })).toHaveCount(0);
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

test('family users discover cousins and similar ages; connections stay on the toolbar', async ({
  page,
  context,
}) => {
  await context.addCookies([
    { name: 'silsilah_locale', value: 'id', url: 'http://127.0.0.1:3100' },
  ]);
  await page.request.post('/api/auth', {
    headers: { Origin: 'http://127.0.0.1:3100' },
    data: { username: 'keluarga', password: 'keluarga123' },
  });
  await page.request.patch('/api/auth', {
    headers: { Origin: 'http://127.0.0.1:3100' },
    data: { personId: 'naufal' },
  });
  await page.setViewportSize({ width: 1600, height: 1000 });
  await page.goto('/?target=naufal');
  await expect(page.locator('.family-tracer')).toHaveCount(0);
  const card = page.getByRole('button', { name: 'Buka profil Naufal Aditya', exact: true });
  await expect(card.locator('.member-age')).toContainText('tahun');
  const toggle = page
    .locator('.tree-toolbar')
    .getByRole('button', { name: 'Hanya garis keluarga ini', exact: true });
  await expect(toggle).toBeVisible();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  const allConnections = await page.locator('.react-flow__edge').count();
  await toggle.click();
  await expect.poll(() => page.locator('.react-flow__edge').count()).toBeLessThan(allConnections);
  await page
    .locator('.tree-toolbar')
    .getByRole('button', { name: 'Tampilkan semua garis', exact: true })
    .click();
  await expect.poll(() => page.locator('.react-flow__edge').count()).toBe(allConnections);
  await page.getByRole('button', { name: 'Cari hubungan', exact: true }).click();
  await page.getByRole('button', { name: 'Cari kerabat', exact: true }).click();
  const finder = page.locator('.relative-finder');
  await expect(finder.locator('.chosen-person')).toContainText('Naufal Aditya');
  await expect(finder.locator('.relative-results')).toContainText('Alya Wiratama');
  await expect(finder.locator('.relative-results')).not.toContainText('Aisha Aditya');
  await page.getByLabel('Cari kerabat', { exact: true }).selectOption('age');
  await expect(page.getByLabel('Selisih usia maksimal')).toHaveValue('5');
  await expect(finder.locator('.relative-results')).toContainText('tahun');
  const firstName = await finder.locator('.relative-result-profile strong').first().textContent();
  await finder.getByRole('button', { name: 'Berikutnya', exact: true }).click();
  await expect(finder.locator('.relative-result-profile strong').first()).not.toHaveText(
    firstName!,
  );
  await page.getByLabel('Selisih usia maksimal').selectOption('1');
  await expect(finder.locator('.relative-results')).not.toContainText('Aisha Aditya');
  const list = finder.locator('.relative-results li');
  await expect(list.first()).toBeVisible();
  await list
    .first()
    .getByRole('button', { name: /^Buka profil / })
    .click();
  await expect(
    page.getByRole('complementary', { name: 'Profil anggota', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Tutup profil', exact: true }).click();
  await page.screenshot({ path: 'test-results/relative-search.png', fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await list.first().getByRole('button', { name: 'Lihat di silsilah', exact: true }).click();
  await expect(finder).toHaveCount(0);
  await expect(page.locator('.graph-loading')).toHaveCount(0);
});

test('discovery validates private queries and supports English age labels', async ({
  page,
  context,
}) => {
  const unauthenticated = await page.request.get('/api/family?kind=relatives&ref=siti&filter=age');
  expect(unauthenticated.status()).toBe(401);
  await context.addCookies([
    { name: 'silsilah_locale', value: 'en', url: 'http://127.0.0.1:3100' },
    { name: 'silsilah_theme', value: 'dark', url: 'http://127.0.0.1:3100' },
  ]);
  await page.request.post('/api/auth', {
    headers: { Origin: 'http://127.0.0.1:3100' },
    data: { username: 'admin', password: 'admin12345' },
  });
  expect(
    (await page.request.get('/api/family?kind=relatives&ref=siti&filter=invalid')).status(),
  ).toBe(400);
  expect(
    (await page.request.get('/api/family?kind=relatives&ref=siti&filter=age&years=-1')).status(),
  ).toBe(400);
  expect((await page.request.get('/api/family?kind=relatives&ref=hasan&filter=age')).status()).toBe(
    400,
  );
  await page.goto('/?target=siti');
  await expect(
    page
      .getByRole('button', { name: 'Open profile of Siti Nurhaliza', exact: true })
      .locator('.member-age'),
  ).toContainText('years');
  await page.getByRole('button', { name: 'Find relationship', exact: true }).click();
  await page.getByRole('button', { name: 'Find relatives', exact: true }).click();
  await page.getByLabel('Find relatives', { exact: true }).selectOption('age');
  await expect(page.locator('.relative-results')).toContainText('years');
  await page
    .getByRole('combobox', { name: 'Find a reference member…', exact: true })
    .fill('Hasan Wiratama');
  await page.getByRole('option').filter({ hasText: 'Hasan Wiratama' }).first().click();
  await expect(page.locator('.relative-finder [role="alert"]')).toContainText(
    'Choose a living member',
  );
  await page
    .getByRole('combobox', { name: 'Search name or nickname…', exact: true })
    .fill('Hasan Wiratama');
  await page.getByRole('option').filter({ hasText: 'Hasan Wiratama' }).first().click();
  await page.getByRole('button', { name: 'Close profile', exact: true }).click();
  await expect(
    page
      .getByRole('button', { name: 'Open profile of Hasan Wiratama', exact: true })
      .locator('.member-age'),
  ).toContainText('Age at death');
  await expect(page.locator('html')).toHaveClass(/dark/);
});
