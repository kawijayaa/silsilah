import { expect, test, type APIRequestContext, type Browser } from '@playwright/test';
const origin = 'http://127.0.0.1:3100';
const headers = { Origin: origin };
test.beforeEach(async ({ page, context }) => {
  await context.addCookies([{ name: 'silsilah_locale', value: 'id', url: origin }]);
  const login = await page.request.post('/api/sesi', {
    headers,
    data: { username: 'admin', password: 'admin12345' },
  });
  expect(login.ok()).toBe(true);
});
async function passwordlessAccount(request: APIRequestContext) {
  const created = await request.post('/api/akun', {
    headers,
    data: {
      action: 'create',
      username: `elder-${Date.now()}`,
      role: 'family',
      memberIds: ['siti'],
    },
  });
  expect(created.status()).toBe(201);
  return (await created.json()).account as { id: string; username: string };
}
async function invite(request: APIRequestContext, accountId: string) {
  const response = await request.post('/api/perangkat', {
    headers,
    data: { action: 'invite', accountId },
  });
  expect(response.ok()).toBe(true);
  return (await response.json()).token as string;
}
async function newContext(browser: Browser, url = origin) {
  const context = await browser.newContext();
  await context.addCookies([{ name: 'silsilah_locale', value: 'id', url }]);
  return context;
}

test('a device invite signs in once without a password and can be revoked on its own', async ({
  page,
  browser,
}) => {
  const account = await passwordlessAccount(page.request);
  // Passwordless accounts cannot be signed into with any password.
  const guess = await page.request.post('/api/sesi', {
    headers,
    data: { username: account.username, password: 'anything-at-all' },
  });
  expect(guess.status()).toBe(401);
  const token = await invite(page.request, account.id);
  const elder = await newContext(browser);
  const other = await newContext(browser);
  try {
    const phone = await elder.newPage();
    await phone.goto(`/masuk/undangan#${token}`);
    await expect(phone.getByRole('heading', { name: 'Selamat datang' })).toBeVisible();
    // The token is dropped from the address bar and history straight away.
    expect(new URL(phone.url()).hash).toBe('');
    await phone.getByRole('button', { name: 'Masuk sebagai Siti Nurhaliza' }).click();
    // This browser has no screen lock, so the fingerprint offer is skipped.
    await expect(phone).toHaveURL(`${origin}/`);
    expect((await phone.request.get('/api/keluarga?jenis=info')).ok()).toBe(true);

    const reuse = await other.newPage();
    await reuse.goto(`/masuk/undangan#${token}`);
    await expect(
      reuse.getByRole('heading', { name: 'Undangan tidak dapat digunakan' }),
    ).toBeVisible();

    const overview = await (await page.request.get(`/api/perangkat?akun=${account.id}`)).json();
    expect(overview.devices).toHaveLength(1);
    expect(overview.invite).toBeNull();
    // Family sessions cannot manage devices.
    expect((await phone.request.get(`/api/perangkat?akun=${account.id}`)).status()).toBe(403);
    expect(
      (
        await phone.request.post('/api/perangkat', {
          headers,
          data: { action: 'invite', accountId: account.id },
        })
      ).status(),
    ).toBe(403);

    const revoked = await page.request.post('/api/perangkat', {
      headers,
      data: { action: 'revoke', accountId: account.id, id: overview.devices[0].id },
    });
    expect(revoked.ok()).toBe(true);
    expect((await phone.request.get('/api/keluarga?jenis=info')).status()).toBe(401);
    await phone.goto('/');
    await expect(phone).toHaveURL(/\/masuk$/);
  } finally {
    await elder.close();
    await other.close();
  }
});

test('a passkey added after an invite signs the device back in', async ({ page, browser }) => {
  // WebAuthn needs a domain name, not an IP address.
  const local = 'http://localhost:3100';
  const account = await passwordlessAccount(page.request);
  const token = await invite(page.request, account.id);
  const elder = await newContext(browser, local);
  try {
    const phone = await elder.newPage();
    const cdp = await elder.newCDPSession(phone);
    await cdp.send('WebAuthn.enable');
    await cdp.send('WebAuthn.addVirtualAuthenticator', {
      options: {
        protocol: 'ctap2',
        transport: 'internal',
        hasResidentKey: true,
        hasUserVerification: true,
        isUserVerified: true,
        automaticPresenceSimulation: true,
      },
    });
    await phone.goto(`${local}/masuk/undangan#${token}`);
    await phone.getByRole('button', { name: 'Masuk sebagai Siti Nurhaliza' }).click();
    await phone.getByRole('button', { name: 'Ya, gunakan sidik jari' }).click();
    await expect(phone).toHaveURL(`${local}/`);
    const overview = await (await page.request.get(`/api/perangkat?akun=${account.id}`)).json();
    expect(overview.passkeys).toHaveLength(1);
    expect(overview.devices[0].method).toBe('passkey');

    await phone.goto('about:blank');
    await elder.clearCookies();
    await elder.addCookies([{ name: 'silsilah_locale', value: 'id', url: local }]);
    await phone.goto(`${local}/masuk`);
    await phone.getByRole('button', { name: 'Masuk dengan sidik jari atau wajah' }).click();
    await expect(phone).toHaveURL(`${local}/`);
    expect((await phone.request.get(`${local}/api/keluarga?jenis=info`)).ok()).toBe(true);

    // Removing the passkey and the device leaves no way back in without a new invite.
    // Leave the app first: its own 401 redirect would race the navigation below.
    await phone.goto('about:blank');
    await page.request.post('/api/perangkat', {
      headers,
      data: { action: 'delete-passkey', accountId: account.id, id: overview.passkeys[0].id },
    });
    await page.request.post('/api/perangkat', {
      headers,
      data: { action: 'revoke-all', accountId: account.id },
    });
    expect((await phone.request.get(`${local}/api/keluarga?jenis=info`)).status()).toBe(401);
    await phone.goto(`${local}/masuk`);
    await phone.getByRole('button', { name: 'Masuk dengan sidik jari atau wajah' }).click();
    await expect(phone.getByRole('alert')).toBeVisible();
    await expect(phone).toHaveURL(`${local}/masuk`);
  } finally {
    await elder.close();
  }
});

test('password re-checks confirm only the signed-in account and are rate limited like logins', async ({
  browser,
}) => {
  const shared = await newContext(browser);
  try {
    await shared.request.post(`${origin}/api/sesi`, {
      headers,
      data: { username: 'keluarga', password: 'keluarga123' },
    });
    const wrong = await shared.request.post(`${origin}/api/sesi/konfirmasi`, {
      headers,
      data: { password: 'admin12345' },
    });
    expect(wrong.status()).toBe(401);
    const right = await shared.request.post(`${origin}/api/sesi/konfirmasi`, {
      headers,
      data: { password: 'keluarga123' },
    });
    expect(right.ok()).toBe(true);
    const anonymous = await (
      await newContext(browser)
    ).request.post(`${origin}/api/sesi/konfirmasi`, {
      headers,
      data: { password: 'keluarga123' },
    });
    expect(anonymous.status()).toBe(401);
  } finally {
    await shared.close();
  }
});

test('an admin account adds its own passkey and signs in with it to a short admin session', async ({
  page,
  browser,
}) => {
  const local = 'http://localhost:3100';
  const username = `keeper-${Date.now()}`;
  const created = await page.request.post('/api/akun', {
    headers,
    data: { action: 'create', username, password: 'keeper-password', role: 'admin' },
  });
  expect(created.status()).toBe(201);
  const { account } = await created.json();
  const laptop = await newContext(browser, local);
  try {
    const tab = await laptop.newPage();
    const cdp = await laptop.newCDPSession(tab);
    await cdp.send('WebAuthn.enable');
    await cdp.send('WebAuthn.addVirtualAuthenticator', {
      options: {
        protocol: 'ctap2',
        transport: 'internal',
        hasResidentKey: true,
        hasUserVerification: true,
        isUserVerified: true,
        automaticPresenceSimulation: true,
      },
    });
    expect(
      (
        await tab.request.post(`${local}/api/sesi`, {
          headers: { Origin: local },
          data: { username, password: 'keeper-password' },
        })
      ).ok(),
    ).toBe(true);
    await tab.goto(`${local}/kelola/akun`);
    await tab.getByRole('button', { name: `Sidik jari ${username}`, exact: true }).click();
    const dialog = tab.getByRole('dialog', { name: `Sidik jari ${username}`, exact: true });
    await expect(dialog.getByText('Undangan perangkat')).toHaveCount(0);
    await dialog.getByRole('button', { name: 'Tambah sidik jari di perangkat ini' }).click();
    await expect(dialog.getByRole('status')).toHaveText('Sidik jari ditambahkan.');
    await expect(dialog.locator('.account-row')).toHaveCount(1);

    // Editing the admin account keeps its passkey.
    const edited = await page.request.post('/api/akun', {
      headers,
      data: { action: 'update', id: account.id, version: account.version, role: 'admin' },
    });
    expect(edited.ok()).toBe(true);

    await tab.goto('about:blank');
    await laptop.clearCookies();
    await laptop.addCookies([{ name: 'silsilah_locale', value: 'id', url: local }]);
    await tab.goto(`${local}/masuk`);
    await tab.getByRole('button', { name: 'Masuk dengan sidik jari atau wajah' }).click();
    await expect(tab).toHaveURL(`${local}/`);
    expect((await (await tab.request.get(`${local}/api/keluarga?jenis=info`)).json()).role).toBe(
      'admin',
    );
    await expect(tab.locator('.account-name strong')).toHaveText(username);
    const cookie = (await laptop.cookies(local)).find((c) => c.name === 'silsilah_session')!;
    expect(cookie.expires).toBe(-1);
    const overview = await (await page.request.get(`/api/perangkat?akun=${account.id}`)).json();
    expect(overview.passkeys).toHaveLength(1);
    expect(overview.devices).toHaveLength(0);

    // Changing the role drops passkeys that were set up for the admin role.
    const demoted = await page.request.post('/api/akun', {
      headers,
      data: {
        action: 'update',
        id: account.id,
        version: (await edited.json()).account.version,
        role: 'family',
        memberIds: ['siti'],
      },
    });
    expect(demoted.ok()).toBe(true);
    expect(
      (await (await page.request.get(`/api/perangkat?akun=${account.id}`)).json()).passkeys,
    ).toHaveLength(0);
  } finally {
    await laptop.close();
    const current = (await (await page.request.get('/api/akun')).json()).accounts.find(
      (user: { id: string }) => user.id === account.id,
    );
    if (current)
      await page.request.delete('/api/akun', {
        headers,
        data: { id: current.id, version: current.version },
      });
  }
});

test('a locked-out relative gets back in with a printed code or a trusted helper', async ({
  page,
  browser,
}) => {
  const elder = await passwordlessAccount(page.request);
  const created = await page.request.post('/api/akun', {
    headers,
    data: {
      action: 'create',
      username: `helper-${Date.now()}`,
      password: 'helper-password',
      role: 'family',
      memberIds: ['adi'],
    },
  });
  const helper = (await created.json()).account as { id: string; username: string };
  const phone = await newContext(browser);
  const helperPhone = await newContext(browser);
  const newPhone = await newContext(browser);
  try {
    await page.goto('/kelola/akun');
    await page.getByRole('button', { name: `Perangkat ${elder.username}`, exact: true }).click();
    const dialog = page.getByRole('dialog', { name: `Perangkat ${elder.username}`, exact: true });
    await dialog.getByRole('checkbox', { name: 'Aditya Pratama', exact: true }).check();
    await dialog.getByRole('button', { name: 'Simpan pembantu' }).click();
    await expect(dialog.getByText('Pembantu disimpan.')).toBeVisible();
    await dialog.getByRole('button', { name: 'Buat kode pemulihan' }).click();
    const code = (await dialog.locator('.recovery-digits').textContent())!;

    const first = await phone.newPage();
    await first.goto('/masuk');
    await first.getByText('Tidak bisa masuk?').click();
    await first.getByRole('link', { name: 'Masuk dengan kode pemulihan' }).click();
    await first.getByLabel('Kode pemulihan').fill('AAAA-AAAA-AAAA-AAAA');
    await first.getByRole('button', { name: 'Lanjut' }).click();
    await expect(first.getByRole('alert').first()).toBeVisible();
    await first.getByLabel('Kode pemulihan').fill(code.toLowerCase());
    await first.getByRole('button', { name: 'Lanjut' }).click();
    await first.getByRole('button', { name: 'Masuk sebagai Siti Nurhaliza' }).click();
    await expect(first).toHaveURL(`${origin}/`);

    const assistant = await helperPhone.newPage();
    await assistant.goto('/masuk');
    await assistant.getByLabel('Nama pengguna', { exact: true }).fill(helper.username);
    await assistant.getByLabel('Kata sandi', { exact: true }).fill('helper-password');
    await assistant.getByRole('button', { name: 'Masuk', exact: true }).click();
    await expect(assistant).toHaveURL(`${origin}/`);
    await assistant.goto('/akun');
    await assistant.getByRole('button', { name: 'Bantu Siti Nurhaliza' }).click();
    const link = await assistant.getByLabel('Tautan undangan').inputValue();
    const second = await newPhone.newPage();
    await second.goto(link);
    await second.getByRole('button', { name: 'Masuk sebagai Siti Nurhaliza' }).click();
    await expect(second).toHaveURL(`${origin}/`);

    // The first phone hears about the second and can sign it out.
    await first.goto('/');
    await expect(first.locator('.access-notice')).toContainText(helper.username);
    await first.getByRole('link', { name: 'Tidak, periksa' }).click();
    await first
      .getByRole('button', { name: /^Keluarkan / })
      .first()
      .click();
    await first
      .getByRole('alertdialog')
      .getByRole('button', { name: 'Keluarkan', exact: true })
      .click();
    await expect(first.getByText('Perangkat dikeluarkan.')).toBeVisible();
    expect((await second.request.get('/api/keluarga?jenis=info')).status()).toBe(401);
  } finally {
    await phone.close();
    await helperPhone.close();
    await newPhone.close();
    for (const { id } of [elder, helper])
      await page.request.delete('/api/akun', {
        headers,
        data: { id, version: 1 },
      });
  }
});
