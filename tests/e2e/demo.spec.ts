import { expect, test } from '@playwright/test';
import type { GraphResult } from '../../src/lib/types';

test('large partnership groups route around cards and keep reference siblings in birthday order', async ({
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
  await page.route(
    (url) => url.pathname === '/api/family' && !url.searchParams.has('kind'),
    async (route) => {
      const response = await route.fetch();
      const graph: GraphResult = await response.json();
      const template = graph.people.find((person) => person.id === 'siti')!;
      const dates: Record<string, string> = {
        parent: '1940',
        older: '1960',
        siti: '1970',
        younger: '1980',
        spouse0: '1955',
        spouse1: '1965',
        spouse2: '1975',
        spouse3: '1985',
        child: '2000',
        ancestor: '1900',
        middle: '1930',
        descendant: '1960',
      };
      graph.people = Object.entries(dates).map(([id, dob]) => ({
        ...template,
        id,
        dob,
        name: id === 'siti' ? template.name : id,
        nickname: '',
        generation: '',
        level: null,
        levels: [],
        hasPhoto: false,
      }));
      graph.parents = ['older', 'siti', 'younger'].map((child) => ({
        id: `parent-${child}`,
        parent: 'parent',
        child,
        type: 'biological',
      }));
      graph.parents.push({ id: 'child', parent: 'siti', child: 'child', type: 'adoptive' });
      graph.parents.push(
        { id: 'care', parent: 'older', child: 'siti', type: 'guardian' },
        { id: 'ancestor-middle', parent: 'ancestor', child: 'middle', type: 'biological' },
        { id: 'middle-descendant', parent: 'middle', child: 'descendant', type: 'biological' },
      );
      graph.partners = [0, 1, 2, 3].map((index) => ({
        id: `partner-${index}`,
        a: 'siti',
        b: `spouse${index}`,
        former: index < 3,
      }));
      graph.partners.push({ id: 'cycle-partner', a: 'descendant', b: 'ancestor', former: true });
      graph.shown = graph.count = graph.people.length;
      await route.fulfill({ response, json: graph });
    },
  );
  await page.setViewportSize({ width: 1800, height: 1000 });
  await page.goto('/?target=siti&mode=all');
  await expect(page.locator('.member-card.reference')).toContainText('Siti');
  await expect(page.locator('.graph-loading')).toHaveCount(0);
  await page.getByRole('button', { name: 'Sesuaikan tampilan', exact: true }).click();
  await expect(page.locator('.react-flow__node')).toHaveCount(12);
  const cards = await page.locator('.react-flow__node').evaluateAll((nodes) =>
    nodes.map((node) => {
      const matrix = new DOMMatrix(getComputedStyle(node).transform);
      return { id: node.getAttribute('data-id')!, x: matrix.m41, y: matrix.m42 };
    }),
  );
  const reference = cards.find((card) => card.id === 'siti')!;
  expect(cards.find((card) => card.id === 'older')!.x).toBeLessThan(reference.x);
  expect(cards.find((card) => card.id === 'younger')!.x).toBeGreaterThan(reference.x);
  // A rounded corner stays inside the straight corner it replaces, so check that.
  const paths = (
    await page
      .locator('.react-flow__edge-partner .react-flow__edge-path')
      .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('d')!))
  ).map((path) => path.replace(/Q (\S+ \S+) (\S+ \S+)/g, 'L $1 L $2'));
  expect(paths).toHaveLength(6);
  expect(paths.filter((path) => path.includes('V'))).toHaveLength(3);
  expect(paths.every((path) => /^[MLHV\d.e+\s-]+$/.test(path))).toBe(true);
  // Every rendered segment must avoid the interior of every card, including
  // the intermediate partners that previously hid long straight connections.
  for (const path of paths) {
    const commands = [...path.matchAll(/([MLHV])\s*([\d.e+-]+)(?:\s+([\d.e+-]+))?/g)];
    let point = { x: 0, y: 0 };
    for (const [, command, first, second] of commands) {
      const next =
        command === 'H'
          ? { x: Number(first), y: point.y }
          : command === 'V'
            ? { x: point.x, y: Number(first) }
            : { x: Number(first), y: Number(second) };
      if (command !== 'M')
        for (const card of cards) {
          if (point.y === next.y) {
            const crosses =
              point.y > card.y + 0.1 &&
              point.y < card.y + 171.9 &&
              Math.max(point.x, next.x) > card.x + 0.1 &&
              Math.min(point.x, next.x) < card.x + 171.9;
            expect(crosses, `${path} crosses ${card.id}`).toBe(false);
          } else if (point.x === next.x) {
            const crosses =
              point.x > card.x + 0.1 &&
              point.x < card.x + 171.9 &&
              Math.max(point.y, next.y) > card.y + 0.1 &&
              Math.min(point.y, next.y) < card.y + 171.9;
            expect(crosses, `${path} crosses ${card.id}`).toBe(false);
          }
        }
      point = next;
    }
  }
  await page.screenshot({ path: 'test-results/complex-reference-layout.png', fullPage: true });
  const edgePath = (id: string) =>
    page.locator(`.react-flow__edge[data-id="${id}"] .react-flow__edge-path`);
  const screenStroke = (id: string) =>
    edgePath(id).evaluate((node) => {
      const viewport = node.closest('.react-flow')!.querySelector('.react-flow__viewport')!;
      const zoom = new DOMMatrix(getComputedStyle(viewport).transform).a;
      const style = getComputedStyle(node);
      return {
        width: Number((parseFloat(style.strokeWidth) * zoom).toFixed(3)),
        dashes:
          style.strokeDasharray === 'none'
            ? []
            : style.strokeDasharray
                .split(',')
                .map((value) => Number((parseFloat(value) * zoom).toFixed(3))),
      };
    });
  const color = await edgePath('parent-siti').evaluate((node) => getComputedStyle(node).stroke);
  await expect.poll(() => screenStroke('parent-siti')).toEqual({ width: 2, dashes: [] });
  await expect(edgePath('parent-older')).toHaveCSS('stroke', color);
  await expect(edgePath('parent-younger')).toHaveCSS('stroke', color);
  // Every line has one colour; dashes and labels tell the kinds apart.
  await expect(edgePath('care')).toHaveCSS('stroke', color);
  await expect.poll(() => screenStroke('child')).toEqual({ width: 2, dashes: [5, 4] });
  await expect.poll(() => screenStroke('care')).toEqual({ width: 2, dashes: [2, 4] });
  const version = await page.locator('.graph-area').getAttribute('data-layout-version');
  await page.getByRole('button', { name: 'Pengaturan', exact: true }).click();
  await page.getByLabel('Tampilan', { exact: true }).selectOption('dark');
  await expect(edgePath('parent-siti')).not.toHaveCSS('stroke', color);
  const darkColor = await edgePath('parent-siti').evaluate((node) => getComputedStyle(node).stroke);
  await expect(edgePath('parent-older')).toHaveCSS('stroke', darkColor);
  await page.keyboard.press('Escape');
  await expect(page.locator('.graph-area')).toHaveAttribute('data-layout-version', version!);
  await page.getByRole('button', { name: 'Buka profil Siti Nurhaliza', exact: true }).click();
  await expect(page.locator('.profile-panel')).toBeVisible();
  // The selected person's family stands out by width as well as colour.
  await expect(edgePath('parent-siti')).not.toHaveCSS('stroke', darkColor);
  await expect.poll(() => screenStroke('parent-siti')).toEqual({ width: 3.5, dashes: [] });
  await expect(edgePath('middle-descendant')).toHaveCSS('stroke', darkColor);
  await expect.poll(() => screenStroke('middle-descendant')).toEqual({ width: 2, dashes: [] });
  await expect(page.locator('.graph-area')).toHaveAttribute('data-layout-version', version!);
  await page.getByRole('button', { name: 'Tutup profil', exact: true }).click();
  await expect(edgePath('parent-siti')).toHaveCSS('stroke', darkColor);
  await page.getByRole('button', { name: 'Sesuaikan tampilan', exact: true }).click();
  await page.screenshot({ path: 'test-results/complex-reference-colors-dark.png', fullPage: true });
});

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
  await page.goto('/?target=adi&mode=all');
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
  const layoutVersion = Number(
    await page.locator('.graph-area').getAttribute('data-layout-version'),
  );
  await search.fill('Aditya Pratama');
  await page.getByRole('option').filter({ hasText: 'Aditya Pratama' }).first().click();
  await page.getByRole('button', { name: 'Jadikan acuan', exact: true }).click();
  await expect
    .poll(async () => Number(await page.locator('.graph-area').getAttribute('data-layout-version')))
    .toBeGreaterThan(layoutVersion);
  await expect(page.locator('.member-card.reference')).toContainText('Aditya Pratama');
  await expect(page.locator('.graph-loading')).toHaveCount(0);
  const referenceVersion = await page.locator('.graph-area').getAttribute('data-layout-version');
  await page.getByRole('button', { name: 'Opsi silsilah', exact: true }).click();
  await page.getByLabel('Hanya garis keluarga ini', { exact: true }).check();
  await page.keyboard.press('Escape');
  await expect(page.locator('.graph-area')).toHaveAttribute(
    'data-layout-version',
    referenceVersion!,
  );
  await page.screenshot({ path: 'test-results/reference-layout.png', fullPage: true });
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

test('family users discover cousins and similar ages; connections can be filtered from the tree options', async ({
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
  await page.goto('/?target=naufal&mode=all');
  await expect(page.locator('.family-tracer')).toHaveCount(0);
  const card = page.getByRole('button', { name: 'Buka profil Naufal Aditya', exact: true });
  await expect(card.locator('.member-age')).toContainText('tahun');
  await page.getByRole('button', { name: 'Opsi silsilah', exact: true }).click();
  const toggle = page.getByLabel('Hanya garis keluarga ini', { exact: true });
  await expect(toggle).not.toBeChecked();
  const allConnections = await page.locator('.react-flow__edge').count();
  await toggle.check();
  await expect.poll(() => page.locator('.react-flow__edge').count()).toBeLessThan(allConnections);
  await toggle.uncheck();
  await expect.poll(() => page.locator('.react-flow__edge').count()).toBe(allConnections);
  await page.keyboard.press('Escape');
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

test('cached member photos are revealed instead of staying transparent', async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await context.addCookies([
    { name: 'silsilah_locale', value: 'id', url: 'http://127.0.0.1:3100' },
  ]);
  await page.request.post('/api/auth', {
    headers: { Origin: 'http://127.0.0.1:3100' },
    data: { username: 'admin', password: 'admin12345' },
  });
  // The tree warms the photo cache; the relationship tool then mounts the same
  // images, which can finish loading before React attaches onLoad.
  for (let attempt = 0; attempt < 3; attempt++) {
    await page.goto('/');
    await page.waitForSelector('.member-card');
    await page.goto('/?tool=relations');
    await expect(page.locator('.relationship-tool .avatar img').first()).toBeAttached();
    await expect(page.locator('.relationship-tool .avatar img:not(.loaded)')).toHaveCount(0);
  }
});
