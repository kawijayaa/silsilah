import { expect, test } from '@playwright/test';
const origin = 'http://127.0.0.1:3100';
const headers = { Origin: origin };
test.beforeEach(async ({ page, context }) => {
  await context.addCookies([{ name: 'silsilah_locale', value: 'id', url: origin }]);
  expect(
    (
      await page.request.post('/api/auth', {
        headers,
        data: { username: 'admin', password: 'admin12345' },
      })
    ).ok(),
  ).toBe(true);
});

test('single-assignment login skips the chooser, enforces identity and edits, and deletion revokes access', async ({
  page,
  browser,
}) => {
  const username = `single-${Date.now()}`;
  const created = await page.request.post('/api/accounts', {
    headers,
    data: {
      action: 'create',
      username,
      password: 'assigned-password',
      role: 'family',
      memberIds: ['siti'],
    },
  });
  expect(created.status()).toBe(201);
  const { account } = await created.json();
  const context = await browser.newContext();
  await context.addCookies([{ name: 'silsilah_locale', value: 'id', url: origin }]);
  const family = await context.newPage();
  try {
    await family.goto('/masuk');
    await family.getByLabel('Nama pengguna', { exact: true }).fill(username);
    await family.getByLabel('Kata sandi', { exact: true }).fill('assigned-password');
    await family.getByRole('button', { name: 'Masuk', exact: true }).click();
    await expect(family).toHaveURL(origin + '/');
    await expect(family.locator('.graph-area')).toHaveAttribute('data-target', 'siti');
    await family.goto('/masuk/siapa');
    await expect(family).toHaveURL(origin + '/');
    const graph = await (await family.request.get(origin + '/api/family')).json();
    expect(graph.people.some((person: { id: string }) => person.id === 'adi')).toBe(true);
    const identities = await (
      await family.request.get(origin + '/api/family?kind=search&scope=identity&q=')
    ).json();
    expect(identities.people.map((person: { id: string }) => person.id)).toEqual(['siti']);
    expect(
      (
        await family.request.patch(origin + '/api/auth', { headers, data: { personId: 'adi' } })
      ).status(),
    ).toBe(403);
    expect(
      (
        await family.request.post(origin + '/api/profile-requests', {
          headers,
          data: { action: 'submit', id: 'adi', person: {} },
        })
      ).status(),
    ).toBe(403);
    const search = family.locator('.workspace-search').getByRole('combobox');
    await search.fill('Aditya Pratama');
    await family.getByRole('option').filter({ hasText: 'Aditya Pratama' }).first().click();
    await expect(
      family.getByRole('button', { name: 'Ajukan perubahan profil', exact: true }),
    ).toHaveCount(0);
    expect(
      (
        await family.request.delete(origin + '/api/accounts', {
          headers,
          data: { id: account.id, version: account.version },
        })
      ).status(),
    ).toBe(403);
    await page.goto('/kelola');
    await page.getByRole('button', { name: `Hapus akun ${username}`, exact: true }).click();
    await page
      .locator('.confirmation-modal')
      .getByRole('button', { name: 'Batal', exact: true })
      .click();
    expect(
      (await (await page.request.get('/api/accounts')).json()).accounts.some(
        (user: { id: string }) => user.id === account.id,
      ),
    ).toBe(true);
    await page.getByRole('button', { name: `Hapus akun ${username}`, exact: true }).click();
    await page
      .locator('.confirmation-modal')
      .getByRole('button', { name: 'Lanjutkan', exact: true })
      .click();
    await expect(
      page.getByRole('button', { name: `Hapus akun ${username}`, exact: true }),
    ).toHaveCount(0);
    expect((await family.request.get(origin + '/api/auth')).status()).toBe(401);
    expect(
      (
        await family.request.post(origin + '/api/auth', {
          headers,
          data: { username, password: 'assigned-password' },
        })
      ).status(),
    ).toBe(401);
  } finally {
    await context.close();
  }
});

test('multiple assignments restrict the chooser and permit requests for any assigned member; self and env deletion are blocked', async ({
  page,
  browser,
}) => {
  const username = `multiple-${Date.now()}`;
  await page.goto('/kelola');
  await page.getByRole('button', { name: 'Tambah akun', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Tambah akun', exact: true });
  await dialog.getByLabel('Nama pengguna', { exact: true }).fill(username);
  await dialog.getByLabel('Kata sandi', { exact: true }).fill('assigned-password');
  for (const name of ['Siti Nurhaliza', 'Naufal Aditya']) {
    await dialog
      .getByRole('combobox', { name: 'Cari nama atau nama panggilan…', exact: true })
      .fill(name);
    await dialog.getByRole('option').filter({ hasText: name }).first().click();
  }
  await expect(dialog.locator('.selected-account-member')).toHaveCount(2);
  await dialog.getByRole('button', { name: 'Simpan akun', exact: true }).click();
  await expect(page.locator('.accounts-card')).toContainText(username);
  const account = (await (await page.request.get('/api/accounts')).json()).accounts.find(
    (user: { username: string }) => user.username === username,
  );
  expect(account.member_ids).toEqual(['siti', 'naufal']);
  const context = await browser.newContext();
  await context.addCookies([{ name: 'silsilah_locale', value: 'id', url: origin }]);
  const family = await context.newPage();
  try {
    const login = await family.request.post(origin + '/api/auth', {
      headers,
      data: { username, password: 'assigned-password' },
    });
    expect((await login.json()).skipIdentity).toBe(false);
    await family.goto('/masuk/siapa');
    await expect(family.getByRole('heading', { name: 'Siapa Anda dalam keluarga?' })).toBeVisible();
    const identities = await (
      await family.request.get(origin + '/api/family?kind=search&scope=identity&q=')
    ).json();
    expect(new Set(identities.people.map((person: { id: string }) => person.id))).toEqual(
      new Set(['siti', 'naufal']),
    );
    expect(
      (
        await family.request.patch(origin + '/api/auth', { headers, data: { personId: 'siti' } })
      ).ok(),
    ).toBe(true);
    await family.goto('/?target=naufal');
    await family.getByRole('button', { name: 'Buka profil Naufal Aditya', exact: true }).click();
    await expect(
      family.getByRole('button', { name: 'Ajukan perubahan profil', exact: true }),
    ).toBeVisible();
    const profile = (
      await (await family.request.get(origin + '/api/family?kind=profile&id=naufal')).json()
    ).person;
    // No changes returns a domain validation error, rather than authorization denial.
    expect(
      (
        await family.request.post(origin + '/api/profile-requests', {
          headers,
          data: { action: 'submit', id: 'naufal', person: profile },
        })
      ).status(),
    ).toBe(400);
    expect(
      (
        await family.request.patch(origin + '/api/auth', { headers, data: { personId: 'adi' } })
      ).status(),
    ).toBe(403);
    const changed = await page.request.post('/api/accounts', {
      headers,
      data: {
        action: 'update',
        id: account.id,
        version: account.version,
        role: 'family',
        memberIds: ['naufal'],
      },
    });
    expect(changed.ok()).toBe(true);
    expect((await family.request.get(origin + '/api/auth')).status()).toBe(401);
    expect(
      (
        await page.request.delete('/api/accounts', {
          headers,
          data: { id: 'env-admin', version: 0 },
        })
      ).status(),
    ).toBe(403);
    const adminCreated = await page.request.post('/api/accounts', {
      headers,
      data: {
        action: 'create',
        username: `admin-${Date.now()}`,
        password: 'assigned-password',
        role: 'admin',
      },
    });
    const admin = (await adminCreated.json()).account;
    await family.request.post(origin + '/api/auth', {
      headers,
      data: { username: admin.username, password: 'assigned-password' },
    });
    expect(
      (
        await family.request.delete(origin + '/api/accounts', {
          headers,
          data: { id: admin.id, version: admin.version },
        })
      ).status(),
    ).toBe(400);
  } finally {
    await context.close();
  }
});
