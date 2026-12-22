import { expect, test } from '@playwright/test';
test.beforeEach(async ({ context }) => {
  await context.addCookies([
    { name: 'silsilah_locale', value: 'id', url: 'http://127.0.0.1:3100' },
  ]);
});
const origin = 'http://127.0.0.1:3100';
test('graph cards fit long names, minimap renders, partners are straight, and dragging opens relations', async ({
  page,
}) => {
  expect(
    (
      await page.request.post('/api/sesi', {
        headers: { Origin: origin },
        data: { username: 'admin', password: 'admin12345' },
      })
    ).ok(),
  ).toBe(true);
  await page.goto('/');
  const siti = page.locator('.react-flow__node[data-id="siti"]');
  const adi = page.locator('.react-flow__node[data-id="adi"]');
  await expect(siti).toBeVisible();
  await expect(adi).toBeVisible();
  await page.getByRole('button', { name: 'Opsi silsilah', exact: true }).click();
  await page.getByLabel('Peta kecil', { exact: true }).check();
  await expect(page.locator('.react-flow__minimap rect').first()).toBeVisible();
  await page.keyboard.press('Escape');
  const marital = page.locator('.react-flow__edge').filter({ has: page.locator('[d]') });
  const paths = await marital
    .locator('.react-flow__edge-path')
    .evaluateAll((elements) =>
      elements.map((e) => ({ d: e.getAttribute('d'), style: e.getAttribute('style') })),
    );
  expect(
    paths.some(
      (p) => p.style?.includes('stroke-dasharray') && p.d?.includes('L') && !/[CQ]/.test(p.d),
    ),
  ).toBe(true);
  const source = await siti.boundingBox();
  const target = await adi.boundingBox();
  await page.mouse.move(source!.x + 110, source!.y + 35);
  await expect(siti.locator('.member-card')).toHaveCSS('cursor', 'pointer');
  await page.mouse.down();
  await page.mouse.move(target!.x + 110, target!.y + 35, { steps: 15 });
  await expect(page.locator('.relation-connector line')).toBeVisible();
  await expect(siti.locator('.member-card')).toHaveCSS('cursor', 'crosshair');
  const duringDrag = await siti.boundingBox();
  expect(duringDrag!.x).toBeCloseTo(source!.x, 0);
  expect(duringDrag!.y).toBeCloseTo(source!.y, 0);
  await page.mouse.up();
  await expect(page.locator('[role="dialog"] .link-preview')).toContainText('Aditya Pratama');
  await expect(page.getByLabel('Jenis hubungan', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Simpan hubungan', exact: true })).toBeDisabled();
  await page.getByLabel('Jenis hubungan', { exact: true }).selectOption('parent');
  await expect(page.locator('.link-sentence')).toHaveText(
    'Siti Nurhaliza adalah orang tua dari Aditya Pratama.',
  );
  await page.screenshot({ path: '/tmp/silsilah-relationship-dialog.png' });
  await page.locator('[role="dialog"]').getByRole('button', { name: 'Tutup', exact: true }).click();
  await page
    .locator('.confirmation-modal')
    .getByRole('button', { name: 'Buang', exact: true })
    .click();
  await expect(page.locator('.confirmation-modal')).toHaveCount(0);
  const profile = await (await page.request.get('/api/keluarga?jenis=profil&id=siti')).json();
  const name = 'Abdurrahman '.repeat(10).trim();
  const result = await page.request.post('/api/anggota', {
    headers: { Origin: origin },
    data: {
      action: 'save',
      person: {
        ...profile.person,
        name,
        nickname: 'Nama panggilan panjang '.repeat(3).trim(),
        nicknames: ['Alias Unik Panjang', 'Nama Pilihan'],
        email: 'relative@example.com',
        phone: '+628123456789',
        socialLinks: [{ label: 'Instagram', url: 'https://instagram.com/relative' }],
        education: [],
      },
    },
  });
  expect(result.ok()).toBe(true);
  const created = await result.json();
  await page.reload();
  await page
    .getByRole('combobox', { name: 'Cari nama atau nama panggilan…', exact: true })
    .fill('Alias Unik Panjang');
  await page.getByRole('option').filter({ hasText: name }).first().click();
  await expect(page.locator('.profile-panel')).toContainText('Perempuan');
  await expect(page.locator('.profile-panel a[href="mailto:relative@example.com"]')).toBeVisible();
  await page.getByRole('button', { name: 'Tampilkan di silsilah', exact: true }).click();
  const card = page.locator(`.react-flow__node[data-id="${created.id}"] .member-card`);
  await expect(card).toBeVisible();
  const fits = await card.evaluate((node) => {
    const text = node.querySelector('.member-identity')!.getBoundingClientRect();
    const footer = node.querySelector('.member-bottom')!.getBoundingClientRect();
    return text.bottom <= footer.top;
  });
  expect(fits).toBe(true);
  await page.screenshot({ path: test.info().outputPath('long-name-graph.png') });
});
test('settings leave the header uncluttered and the relationship panel in place', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1600, height: 1000 });
  await page.request.post('/api/sesi', {
    headers: { Origin: origin },
    data: { username: 'admin', password: 'admin12345' },
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Cari hubungan', exact: true }).click();
  const question = page.getByRole('heading', { name: 'Siapa yang ingin Anda ketahui?' });
  await expect(question).toBeVisible();
  await expect(page.locator('.workspace-header .preference-controls')).toHaveCount(0);
  await page.getByRole('button', { name: 'Pengaturan', exact: true }).click();
  await expect(page.locator('.settings-popover')).toBeVisible();
  await expect(page.getByLabel('Bahasa', { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.settings-popover')).toHaveCount(0);
  await expect(question).toBeVisible();
});

test('main sidebar starts open and can be hidden without resetting the graph', async ({ page }) => {
  await page.request.post('/api/sesi', {
    headers: { Origin: origin },
    data: { username: 'admin', password: 'admin12345' },
  });
  await page.goto('/');
  await expect(page.locator('.app-shell:visible .sidebar')).toHaveCount(1);
  await expect(page.locator('.app-shell:visible .sidebar')).toBeVisible();
  const graph = page.locator('.react-flow');
  await expect(graph).toBeVisible();
  await graph.evaluate((node) => node.setAttribute('data-preserved', 'yes'));
  await page.getByRole('button', { name: 'Sembunyikan navigasi', exact: true }).click();
  await expect(page.locator('.app-shell:visible .sidebar')).toBeHidden();
  await expect(graph).toHaveAttribute('data-preserved', 'yes');
  await page.getByRole('button', { name: 'Tampilkan navigasi', exact: true }).click();
  await expect(page.locator('.app-shell:visible .sidebar')).toBeVisible();
  await page.reload();
  await expect(page.locator('.app-shell:visible .sidebar')).toHaveCount(1);
  await expect(page.locator('.app-shell:visible .sidebar')).toBeVisible();
});
test('graph loading is prominent and fit entire tree includes virtualized members', async ({
  page,
}) => {
  await page.request.post('/api/sesi', {
    headers: { Origin: origin },
    data: { username: 'admin', password: 'admin12345' },
  });
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(
    (url) => url.pathname === '/api/keluarga' && !url.searchParams.has('jenis'),
    async (route) => {
      await gate;
      await route.continue();
    },
  );
  await page.goto('/?tampilan=semua');
  await expect(page.locator('.app-shell:visible .graph-loading-card')).toBeVisible();
  await expect(page.locator('.app-shell:visible .graph-loading-card')).toContainText(
    'Memuat silsilah…',
  );
  await expect(
    page.getByRole('combobox', { name: 'Cari nama atau nama panggilan…', exact: true }),
  ).toBeEnabled();
  await page.screenshot({ path: test.info().outputPath('graph-loading.png'), caret: 'initial' });
  release();
  await expect(page.locator('.graph-loading')).toHaveCount(0);
  await expect(page.locator('.react-flow__node').first()).toBeVisible();
  const data = await (await page.request.get('/api/keluarga')).json();
  const visibleBefore = await page.locator('.react-flow__node').count();
  expect(visibleBefore).toBeLessThan(data.shown);
  await page.getByRole('button', { name: 'Sesuaikan tampilan', exact: true }).click();
  // Someone who married within the family has a second, marked card.
  await expect(page.locator('.member-card:not(.repeated)')).toHaveCount(data.shown);
  await expect(
    page.getByRole('button', { name: 'Buka profil Siti Nurhaliza', exact: true }),
  ).toBeInViewport();
  await page.getByRole('button', { name: /^Kembali ke / }).click();
  await expect(page.locator('.react-flow__viewport')).toHaveCSS('transform', /matrix\(1, 0, 0, 1,/);
});
test('invalid education is rejected by the API and profiles retain all requested fields', async ({
  page,
}) => {
  const headers = { Origin: origin };
  await page.request.post('/api/sesi', {
    headers,
    data: { username: 'admin', password: 'admin12345' },
  });
  const original = await (await page.request.get('/api/keluarga?jenis=profil&id=siti')).json();
  const education = [
    {
      institution: 'Sekolah Uji',
      qualification: 'IPA',
      level: 'SMA',
      startYear: '1990',
      endYear: '1994',
      years: '',
    },
    {
      institution: 'Universitas Uji',
      qualification: 'Teknik',
      level: 'S1',
      startYear: '2000',
      endYear: '2004',
      years: '',
    },
    {
      institution: 'Magister Uji',
      qualification: 'Teknik',
      level: 'S2',
      startYear: '2010',
      endYear: '2012',
      years: '',
    },
  ];
  for (const invalid of [{ startYear: '19' }, { startYear: '1994', endYear: '1990' }]) {
    const denied = await page.request.post('/api/anggota', {
      headers,
      data: {
        action: 'save',
        person: { ...original.person, education: [{ ...education[0], ...invalid }] },
      },
    });
    expect(denied.status()).toBe(400);
  }
  const name = `Profil Lengkap ${Date.now()}`;
  const alias = `Alias ${Date.now()}`;
  const result = await page.request.post('/api/anggota', {
    headers,
    data: {
      action: 'save',
      person: {
        ...original.person,
        name,
        nickname: 'Pilihan',
        nicknames: [alias, 'Pilihan'],
        gender: 'female',
        email: 'profile@example.com',
        phone: '+628123456789',
        socialLinks: [{ label: 'Instagram', url: 'https://instagram.com/profile' }],
        education,
      },
    },
  });
  expect(result.ok()).toBe(true);
  const member = await result.json();
  const stored = await (
    await page.request.get(`/api/keluarga?jenis=profil&id=${member.id}`)
  ).json();
  expect(stored.person.education.map((record: { level: string }) => record.level)).toEqual([
    'S2',
    'S1',
    'SMA',
  ]);
  await page.goto('/');
  await page
    .getByRole('combobox', { name: 'Cari nama atau nama panggilan…', exact: true })
    .fill(alias);
  await page.getByRole('option').filter({ hasText: name }).click();
  const panel = page.locator('.profile-panel');
  await expect(panel).toContainText('Perempuan');
  await expect(panel).toContainText('Pilihan');
  await expect(panel.locator('a[href="mailto:profile@example.com"]')).toBeVisible();
  await expect(panel.locator('a[href="https://wa.me/628123456789"]')).toBeVisible();
  await expect(panel.getByRole('link', { name: 'Instagram', exact: true })).toHaveAttribute(
    'href',
    'https://instagram.com/profile',
  );
  await expect(
    panel.locator('.profile-field').filter({ hasText: 'Riwayat pendidikan' }).locator('p strong'),
  ).toHaveText(['Magister Uji', 'Universitas Uji', 'Sekolah Uji']);
  await page.getByRole('button', { name: 'Edit profil', exact: true }).click();
  await expect(page.getByLabel('Tahun mulai', { exact: true }).first()).toHaveValue('2010');
  await expect(page.getByLabel('Tahun akhir', { exact: true }).first()).toHaveValue('2012');
  await expect(page.getByLabel('Jenjang pendidikan', { exact: true }).first()).toHaveValue('S2');
});

test('outside clicks protect unfinished relationships while X closes directly', async ({
  page,
}) => {
  await page.request.post('/api/sesi', {
    headers: { Origin: origin },
    data: { username: 'admin', password: 'admin12345' },
  });
  await page.goto('/');
  await page
    .getByRole('combobox', { name: 'Cari nama atau nama panggilan…', exact: true })
    .fill('Siti Nurhaliza');
  await page.getByRole('option').filter({ hasText: 'Siti Nurhaliza' }).first().click();
  await page.getByRole('button', { name: 'Edit hubungan', exact: true }).click();
  await page.getByLabel('Jenis hubungan', { exact: true }).selectOption('guardian');
  await page.locator('.modal').click({ position: { x: 10, y: 10 } });
  await expect(page.locator('.confirmation-modal')).toHaveCount(0);
  await page.mouse.click(5, 5);
  await expect(page.locator('.confirmation-modal')).toBeVisible();
  await page
    .locator('.confirmation-modal')
    .getByRole('button', { name: 'Batal', exact: true })
    .click();
  await expect(page.getByLabel('Jenis hubungan', { exact: true })).toHaveValue('guardian');
  await page.locator('[role="dialog"]').getByRole('button', { name: 'Tutup', exact: true }).click();
  await page
    .locator('.confirmation-modal')
    .getByRole('button', { name: 'Buang', exact: true })
    .click();
  await expect(page.locator('.confirmation-modal')).toHaveCount(0);
  await expect(page.locator('.link-form')).toHaveCount(0);
});

test('mobile tree menu starts collapsed with a summary, reopens without losing filters, and is remembered', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.request.post('/api/sesi', {
    headers: { Origin: origin },
    data: { username: 'admin', password: 'admin12345' },
  });
  await page.goto('/');
  const toolbar = page.locator('.app-shell:visible #graph-menu-bar');
  const show = page.getByRole('button', { name: /^Tampilkan menu silsilah/ });
  const hide = page.getByRole('button', { name: /^Sembunyikan menu silsilah/ });
  const graph = page.locator('.react-flow');
  await expect(graph).toBeVisible();
  // Phones give the tree the screen first; the toggle summarises the view.
  await expect(toolbar).toBeHidden();
  await expect(show).toHaveAttribute('aria-expanded', 'false');
  await expect(show).toContainText('Keluarga saya');
  await expect(show).toContainText('Dilihat dari:');
  const collapsedHeight = (await graph.boundingBox())!.height;
  await show.click();
  await expect(toolbar).toBeVisible();
  // The main views stay in reach while the menu is folded away.
  await expect(page.getByRole('button', { name: 'Seluruh keluarga', exact: true })).toBeVisible();
  const otherViews = page
    .locator('.app-shell:visible')
    .getByLabel('Tampilan lainnya', { exact: true });
  await otherViews.selectOption('ancestors');
  await expect(page.locator('.graph-loading')).toHaveCount(0);
  await graph.evaluate((node) => node.setAttribute('data-preserved', 'mobile-toolbar'));
  await expect.poll(async () => (await graph.boundingBox())!.height).toBeLessThan(collapsedHeight);
  await hide.click();
  await expect(toolbar).toBeHidden();
  await expect(graph).toHaveAttribute('data-preserved', 'mobile-toolbar');
  await show.click();
  await expect(otherViews).toHaveValue('ancestors');
  // An opened menu stays open after reload on this device.
  await page.reload();
  await expect(toolbar).toBeVisible();
  await hide.click();
  await page.setViewportSize({ width: 1600, height: 1000 });
  await expect(toolbar).toBeVisible();
  await expect(page.locator('.mobile-toolbar-control')).toBeHidden();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(toolbar).toBeHidden();
  await page.reload();
  await expect(show).toBeVisible();
  await expect(toolbar).toBeHidden();
});

test('mobile navigation scrim covers the screen and closes the drawer on any outside tap', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.request.post('/api/sesi', {
    headers: { Origin: origin },
    data: { username: 'admin', password: 'admin12345' },
  });
  await page.goto('/');
  await expect(page.locator('.member-card').first()).toBeVisible();
  await page.locator('.mobile-menu').click();
  const scrim = page.locator('.sidebar-overlay');
  // The scrim once inherited a button's 48px height and only covered the top strip.
  expect(await scrim.boundingBox()).toEqual({ x: 0, y: 0, width: 390, height: 844 });
  expect(await scrim.evaluate((el) => getComputedStyle(el).backgroundColor)).not.toBe(
    'rgba(0, 0, 0, 0)',
  );
  await page.mouse.click(360, 780);
  await expect(scrim).toHaveCount(0);
  await expect(page.locator('.sidebar.mobile-open')).toHaveCount(0);
});

test('member cards keep extreme names, nicknames and labels inside the card on small screens', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.request.post('/api/sesi', {
    headers: { Origin: origin },
    data: { username: 'admin', password: 'admin12345' },
  });
  // The 120-character name limit, one unbroken word, and long secondary text together.
  const names = [
    'Raden Ajeng Siti Nurhaliza Kusumawardhani Prawiranegara Wicaksana Suryadinata binti Hasan Wiratama Hadiningrat Purbonegoro',
    'Muhammadalfarizifirdausramadhanputrawiratamakusumawardhaniprawiranegarawicaksanasuryadinata',
    'WWWWWWWWWW '.repeat(11).trim(),
  ];
  let variant = 0;
  await page.route(
    (url) => url.pathname === '/api/keluarga' && !url.searchParams.has('jenis'),
    async (route) => {
      const response = await route.fetch();
      const graph = await response.json();
      const siti = graph.people.find((person: { id: string }) => person.id === 'siti');
      graph.people = [
        {
          ...siti,
          name: names[variant],
          nickname: 'Nama panggilan yang sangat panjang untuk diuji tampilannya',
          dob: '1958',
          deceased: true,
          dod: '2020',
          generation: 'Sepupu kedua dari pihak ibu, berbeda 2 generasi (melalui adopsi)',
        },
      ];
      graph.parents = [];
      graph.partners = [];
      await route.fulfill({ response, json: graph });
    },
  );
  const overflow = () =>
    page.locator('.member-card').evaluate((card) => {
      const bounds = card.getBoundingClientRect();
      return [...card.querySelectorAll<HTMLElement>('*')]
        .filter((element) => !element.closest('.react-flow__handle'))
        .map((element) => element.getBoundingClientRect())
        .filter((box) => box.width && box.height)
        .some(
          (box) =>
            box.right > bounds.right + 0.5 ||
            box.bottom > bounds.bottom + 0.5 ||
            box.left < bounds.left - 0.5,
        );
    });
  for (variant = 0; variant < names.length; variant++) {
    await page.goto('/');
    await expect(page.locator('.member-card')).toBeVisible();
    expect(await overflow(), names[variant]).toBe(false);
    for (let i = 0; i < 5; i++)
      await page.getByRole('button', { name: 'Perkecil silsilah', exact: true }).click();
    await expect(page.locator('.graph-area.zoomed-out')).toBeVisible();
    expect(await overflow(), `${names[variant]} (zoomed out)`).toBe(false);
  }
});

test('the tree opens on close family, grows from a card without losing it, and folds back', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.request.post('/api/sesi', {
    headers: { Origin: origin },
    data: { username: 'admin', password: 'admin12345' },
  });
  await page.goto('/?dari=adi&fokus=adi');
  const view = (name: string) => page.getByRole('button', { name, exact: true });
  await expect(view('Keluarga saya')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.member-card.reference')).toBeVisible();
  const node = (id: string) => page.locator(`.react-flow__node[data-id="${id}"]`);
  const inside = async (id: string) => {
    const [card, area] = [
      await node(id).boundingBox(),
      await page.locator('.graph-area').boundingBox(),
    ];
    return (
      !!card &&
      card.x >= area!.x &&
      card.x + card.width <= area!.x + area!.width &&
      card.y >= area!.y &&
      card.y + card.height <= area!.y + area!.height
    );
  };
  // Two cards fit side by side at full size on a phone.
  await expect.poll(async () => (await inside('adi')) && (await inside('siti'))).toBe(true);
  expect((await node('adi').boundingBox())!.width).toBeCloseTo(172, 0);
  const more = page.getByRole('button', { name: 'Tampilkan orang tua Siti', exact: true });
  expect((await more.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  const status = page.locator('.tree-info [role="status"]');
  const before = await status.textContent();
  await more.click();
  await expect(page).toHaveURL(/buka=atas%3Asiti/);
  await expect(status).not.toHaveText(before!);
  await expect.poll(() => inside('siti')).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('button', { name: 'Ringkas lagi', exact: true }).click();
  await expect(status).toHaveText(before!);
  await expect(page).not.toHaveURL(/buka=/);
  await view('Seluruh keluarga').click();
  await expect(page).toHaveURL(/tampilan=semua/);
  await view('Daftar').click();
  await expect(page).toHaveURL(/tampilan=daftar/);
  await expect(page.locator('.react-flow')).toHaveCount(0);

  // The list shows everyone at once: closest family first, nothing to unfold.
  const list = page.locator('.family-list');
  await expect(list.locator('h3').first()).toContainText('Keluarga inti');
  await expect(list.locator('.family-list-row').first()).toHaveClass(/reference/);
  const rows = await list.locator('.family-list-row').count();
  await list.getByRole('button', { name: 'Nama A–Z' }).click();
  await expect(list.locator('.family-list-row')).toHaveCount(rows);
  const filter = list.getByRole('searchbox', { name: 'Saring daftar' });
  await filter.fill('zzzz');
  await expect(list.getByRole('status')).toContainText('Tidak ada yang cocok');
  await filter.fill('');
  await list.locator('.family-list-row').first().click();
  await expect(page.locator('.profile-panel')).toBeVisible();
});

test('view tabs and list orders fit small phones in both languages', async ({ page, context }) => {
  await page.request.post('/api/sesi', {
    headers: { Origin: origin },
    data: { username: 'admin', password: 'admin12345' },
  });
  await page.setViewportSize({ width: 320, height: 640 });
  for (const locale of ['id', 'en']) {
    await context.addCookies([{ name: 'silsilah_locale', value: locale, url: origin }]);
    // Descendants is the longest name the last tab can take.
    await page.goto('/?tampilan=keturunan');
    const tabs = page.locator('.tree-views .segmented');
    await expect(tabs.locator('.view-short').last()).toHaveText(/Keturunan|Descendants/);
    await page.evaluate(() => document.fonts.ready);
    expect(await tabs.evaluate((bar) => bar.scrollWidth <= bar.clientWidth)).toBe(true);
    const labels = await tabs.locator('.view-short').evaluateAll((items) =>
      items.map((item) => ({
        height: item.getBoundingClientRect().height,
        line: parseFloat(getComputedStyle(item).lineHeight),
      })),
    );
    expect(labels).toHaveLength(5);
    for (const { height, line } of labels) expect(height).toBeLessThan(line * 1.5);
    await page.goto('/?tampilan=daftar');
    const order = page.locator('.family-list-tools .segmented');
    await expect(order).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    expect(await order.evaluate((bar) => bar.scrollWidth <= bar.clientWidth)).toBe(true);
  }
});

test('years and age fit on the card for every kind of date, in both languages', async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.request.post('/api/sesi', {
    headers: { Origin: origin },
    data: { username: 'admin', password: 'admin12345' },
  });
  const dates = [
    { dob: '1965-03-01', dod: '2023-06-01', deceased: true, gender: 'male' },
    { dob: '1890', dobApprox: true, dod: '2000', deceased: true, gender: 'female' },
    { dob: '', dod: '2000', deceased: true, gender: 'female' },
    { dob: '', dod: '', deceased: true, gender: 'female' },
    { dob: '', dod: '', deceased: false, gender: 'male' },
    { dob: '1920', dobApprox: true, dod: '', deceased: false, gender: 'male' },
  ];
  let current = dates[0];
  await page.route(
    (url) => url.pathname === '/api/keluarga' && !url.searchParams.has('jenis'),
    async (route) => {
      const response = await route.fetch();
      const graph = await response.json();
      const siti = graph.people.find((person: { id: string }) => person.id === 'siti');
      graph.people = [{ ...siti, dobApprox: false, ...current }];
      graph.parents = [];
      graph.partners = [];
      await route.fulfill({ response, json: graph });
    },
  );
  const bottom = page.locator('.member-bottom');
  for (const [locale, first] of [
    ['id', 'Alm. · 58 tahun'],
    ['en', 'Deceased at 58'],
  ]) {
    await context.addCookies([{ name: 'silsilah_locale', value: locale, url: origin }]);
    for (current of dates) {
      await page.goto('/');
      await expect(bottom).toBeVisible();
      if (current === dates[0]) await expect(bottom).toHaveText(`1965 – 2023${first}`);
      await page.evaluate(() => document.fonts.ready);
      expect(
        await bottom.evaluate((el) => el.scrollWidth <= el.clientWidth),
        `${locale} ${await bottom.textContent()}`,
      ).toBe(true);
    }
  }
});
