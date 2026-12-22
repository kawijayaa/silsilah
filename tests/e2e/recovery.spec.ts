import { expect, test } from '@playwright/test';
const origin = 'http://127.0.0.1:3100';
test.beforeEach(async ({ page, context }) => {
  await context.addCookies([{ name: 'silsilah_locale', value: 'id', url: origin }]);
  expect(
    (
      await page.request.post('/api/auth', {
        headers: { Origin: origin },
        data: { username: 'admin', password: 'admin12345' },
      })
    ).ok(),
  ).toBe(true);
});
test('saving an account preserves its member while the linked profile is unavailable', async ({
  page,
}) => {
  const username = `audit-${Date.now()}`;
  expect(
    (
      await page.request.post('/api/accounts', {
        headers: { Origin: origin },
        data: {
          action: 'create',
          username,
          password: 'audit-local-password',
          role: 'family',
          memberIds: ['siti'],
          active: true,
        },
      })
    ).ok(),
  ).toBe(true);
  await page.goto('/kelola/akun');
  await page.route('**/api/family?kind=profile&id=siti', (route) =>
    route.fulfill({
      status: 503,
      json: { error: 'Profil sementara tidak tersedia.' },
    }),
  );
  await page.getByRole('button', { name: `Edit akun ${username}`, exact: true }).click();
  await expect(page.locator('.selected-account-member')).toContainText('Siti Nurhaliza');
  await page.getByRole('combobox', { name: 'Peran', exact: true }).selectOption('admin');
  await page.getByRole('button', { name: 'Simpan akun', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const account = (await (await page.request.get('/api/accounts')).json()).accounts.find(
    (a: { username: string }) => a.username === username,
  );
  expect(account.member_id).toBe('siti');
  expect(account.role).toBe('admin');
});
test('failed account and request lists recover through their retry controls', async ({ page }) => {
  let fail = true;
  await page.route('**/api/accounts', (route) =>
    fail
      ? route.fulfill({ status: 503, json: { error: 'Akun sementara tidak tersedia.' } })
      : route.continue(),
  );
  await page.goto('/kelola/akun');
  await expect(page.locator('.accounts-card [role="alert"]')).toContainText(
    'Akun sementara tidak tersedia.',
  );
  fail = false;
  await page
    .locator('.accounts-card')
    .getByRole('button', { name: 'Coba lagi', exact: true })
    .click();
  await expect(page.locator('.accounts-card')).toContainText('admin');
  await expect(page.locator('.accounts-card [role="alert"]')).toHaveCount(0);
  fail = true;
  await page.route('**/api/profile-requests?compact=1', (route) =>
    fail
      ? route.fulfill({ status: 503, json: { error: 'Permintaan sementara tidak tersedia.' } })
      : route.continue(),
  );
  await page.goto('/permintaan');
  await expect(page.locator('.request-list')).toHaveCount(1);
  await expect(page.locator('.request-list [role="alert"]')).toContainText(
    'Permintaan sementara tidak tersedia.',
  );
  fail = false;
  await page
    .locator('.request-list')
    .getByRole('button', { name: 'Coba lagi', exact: true })
    .click();
  await expect(page.locator('.request-list [role="alert"]')).toHaveCount(0);
  await expect(page.locator('.request-list [role="status"]')).toHaveCount(0);
});
test('search removes obsolete results while fetching a new name and mobile navigation is inaccessible when closed', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.locator('.app-shell:visible .sidebar')).toHaveCount(1);
  await expect(page.locator('.app-shell:visible .sidebar')).toHaveAttribute('inert', '');
  await page.getByRole('button', { name: 'Buka navigasi', exact: true }).click();
  await expect(page.locator('.app-shell:visible .sidebar')).not.toHaveAttribute('inert');
  await page.getByRole('button', { name: 'Tutup navigasi', exact: true }).click();
  await expect(page.locator('.app-shell:visible .sidebar')).toHaveAttribute('inert', '');
  const search = page.getByRole('combobox', {
    name: 'Cari nama atau nama panggilan…',
    exact: true,
  });
  await search.fill('Siti');
  await expect(page.getByRole('option').filter({ hasText: 'Siti Nurhaliza' })).toBeVisible();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/api/family?kind=search&q=Adi', async (route) => {
    await gate;
    await route.continue();
  });
  await search.fill('Adi');
  await expect(page.locator('[role="listbox"] [role="option"]')).toHaveCount(0);
  release();
  await expect(
    page.getByRole('option').filter({ hasText: 'Aditya Pratama' }).first(),
  ).toBeVisible();
  await search.press('Escape');
  await expect(page.locator('[role="listbox"] [role="option"]')).toHaveCount(0);
  await search.press('Enter');
  await expect(page.locator('.profile-panel')).toHaveCount(0);
  await page.goto('/kelola/akun');
  await page.getByRole('button', { name: 'Tambah akun', exact: true }).click();
  await page.getByLabel('Nama pengguna', { exact: true }).fill('unfinished-audit');
  const picker = page
    .getByRole('dialog')
    .getByRole('combobox', { name: 'Cari nama atau nama panggilan…', exact: true });
  await picker.fill('Siti');
  await expect(page.getByRole('option').filter({ hasText: 'Siti Nurhaliza' })).toBeVisible();
  await picker.press('Escape');
  await expect(page.locator('[role="listbox"] [role="option"]')).toHaveCount(0);
  await expect(page.getByRole('dialog', { name: 'Tambah akun', exact: true })).toBeVisible();
  await expect(page.locator('.confirmation-modal')).toHaveCount(0);
});

test('an unavailable archive list offers retry instead of falsely claiming to be empty', async ({
  page,
}) => {
  let fail = true;
  await page.route('**/api/family?kind=archived', (route) =>
    fail
      ? route.fulfill({ status: 503, json: { error: 'Arsip sementara tidak tersedia.' } })
      : route.continue(),
  );
  await page.goto('/kelola/arsip');
  const card = page.locator('.manage-body');
  await expect(card.getByRole('alert')).toContainText('Arsip sementara tidak tersedia.');
  await expect(card.getByText('Belum ada anggota yang diarsipkan.', { exact: true })).toHaveCount(
    0,
  );
  fail = false;
  await card.getByRole('button', { name: 'Coba lagi', exact: true }).click();
  await expect(card.getByRole('alert')).toHaveCount(0);
  await expect(card.getByText('Belum ada anggota yang diarsipkan.', { exact: true })).toBeVisible();
});

test('invalid date typing alone is protected by discard confirmation', async ({ page }) => {
  await page.goto('/');
  const search = page.getByRole('combobox', {
    name: 'Cari nama atau nama panggilan…',
    exact: true,
  });
  await search.fill('Siti');
  await page.getByRole('option').filter({ hasText: 'Siti Nurhaliza' }).click();
  await page.getByRole('button', { name: 'Edit profil', exact: true }).click();
  await page.getByLabel('Tanggal lahir', { exact: true }).fill('31/02/2000');
  await page.keyboard.press('Escape');
  await expect(page.locator('.confirmation-modal')).toBeVisible();
  await page
    .locator('.confirmation-modal')
    .getByRole('button', { name: 'Batal', exact: true })
    .click();
  await expect(page.getByLabel('Tanggal lahir', { exact: true })).toHaveValue('31/02/2000');
  await page.getByRole('dialog').getByRole('button', { name: 'Tutup', exact: true }).click();
  await page
    .locator('.confirmation-modal')
    .getByRole('button', { name: 'Buang', exact: true })
    .click();
  await expect(page.locator('.editor-form')).toHaveCount(0);
  await expect(page.locator('.confirmation-modal')).toHaveCount(0);
});

test('accounts linked to archived members can be disabled and explicitly unlinked', async ({
  page,
}) => {
  const headers = { Origin: origin };
  const original = (await (await page.request.get('/api/family?kind=profile&id=siti')).json())
    .person;
  const created = await page.request.post('/api/people', {
    headers,
    data: {
      action: 'save',
      person: {
        ...original,
        name: 'Archived account audit member',
        nickname: '',
        nicknames: [],
        branchIds: [],
        photo: '',
        education: [],
      },
    },
  });
  expect(created.ok()).toBe(true);
  const { id } = await created.json();
  const username = `archived-audit-${Date.now()}`;
  expect(
    (
      await page.request.post('/api/accounts', {
        headers,
        data: {
          action: 'create',
          username,
          password: 'audit-local-password',
          role: 'family',
          memberIds: [id],
          active: true,
        },
      })
    ).ok(),
  ).toBe(true);
  expect(
    (await page.request.post('/api/people', { headers, data: { action: 'archive', id } })).ok(),
  ).toBe(true);
  await page.goto('/kelola/akun');
  await page.getByRole('button', { name: `Edit akun ${username}`, exact: true }).click();
  await expect(page.locator('.selected-account-member')).toContainText(
    'Archived account audit member',
  );
  await page.getByRole('checkbox', { name: 'Aktif', exact: true }).uncheck();
  await page.getByRole('button', { name: 'Simpan akun', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const loadAccount = async () =>
    (await (await page.request.get('/api/accounts')).json()).accounts.find(
      (a: { username: string }) => a.username === username,
    );
  expect((await loadAccount()).active).toBe(false);
  expect((await loadAccount()).member_id).toBe(id);
  await page.getByRole('button', { name: `Edit akun ${username}`, exact: true }).click();
  await expect(page.locator('.selected-account-member')).toContainText(
    'Archived account audit member',
  );
  await page
    .locator('.selected-account-member')
    .getByRole('button', { name: 'Hapus', exact: true })
    .click();
  await expect(page.locator('.selected-account-member')).toHaveCount(0);
  await page.getByRole('button', { name: 'Simpan akun', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect((await loadAccount()).member_id).toBeNull();
});
