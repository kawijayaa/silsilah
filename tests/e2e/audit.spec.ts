import { expect, test, type Page, type TestInfo } from '@playwright/test';
const origin = 'http://127.0.0.1:3100';
async function snapshot(page: Page, info: TestInfo, name: string) {
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
    .toBe(true);
  await page.screenshot({
    path: info.outputPath(`${name}.png`),
    fullPage: true,
    animations: 'disabled',
  });
  const metrics = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLButtonElement>('button')]
      .filter(
        (button) => button.getBoundingClientRect().width && button.getBoundingClientRect().height,
      )
      .map((button) => {
        const rect = button.getBoundingClientRect(),
          style = getComputedStyle(button);
        return {
          label: button.getAttribute('aria-label') || button.textContent?.trim() || button.title,
          width: rect.width,
          height: rect.height,
          border: style.borderColor,
          variant: button.dataset.variant,
        };
      }),
  );
  await info.attach(`${name}-controls`, {
    body: JSON.stringify(metrics, null, 2),
    contentType: 'application/json',
  });
}
for (const theme of ['light', 'dark'])
  for (const mobile of [false, true]) {
    test(`audit ${theme} ${mobile ? 'mobile' : 'desktop'} pages and dialogs`, async ({
      page,
      context,
    }, info) => {
      await context.addCookies([
        { name: 'silsilah_locale', value: 'id', url: origin },
        { name: 'silsilah_theme', value: theme, url: origin },
      ]);
      await page.setViewportSize(
        mobile ? { width: 390, height: 844 } : { width: 1600, height: 1000 },
      );
      await page.goto('/masuk');
      await expect(page.getByRole('heading', { name: 'Masuk', exact: true })).toBeVisible();
      await snapshot(page, info, 'login');
      await page.goto('/masuk/admin');
      await expect(page).toHaveURL(/\/masuk$/);
      await page.request.post('/api/auth', {
        headers: { Origin: origin },
        data: { username: 'keluarga', password: 'keluarga123' },
      });
      await page.goto('/masuk/siapa');
      await expect(page.getByRole('heading', { name: 'Siapa Anda dalam keluarga?' })).toBeVisible();
      await snapshot(page, info, 'identify');
      await page.request.patch('/api/auth', {
        headers: { Origin: origin },
        data: { personId: 'siti' },
      });
      const profile = await (await page.request.get('/api/family?kind=profile&id=siti')).json();
      let pending = (await (await page.request.get('/api/profile-requests')).json()).requests.find(
        (r: { status: string }) => r.status === 'pending',
      );
      if (!pending) {
        expect(
          (
            await page.request.post('/api/profile-requests', {
              headers: { Origin: origin },
              data: {
                action: 'submit',
                id: 'siti',
                person: { ...profile.person, occupation: 'Pengajar fiktif — audit UI' },
              },
            })
          ).ok(),
        ).toBe(true);
        pending = (await (await page.request.get('/api/profile-requests')).json()).requests.find(
          (r: { status: string }) => r.status === 'pending',
        );
      }
      await page.goto('/?target=siti');
      await expect(
        page.getByRole('button', { name: 'Buka profil Siti Nurhaliza', exact: true }),
      ).toBeVisible();
      await expect(page.locator('.graph-loading')).toHaveCount(0);
      await snapshot(page, info, 'graph');
      await page.waitForTimeout(300);
      const version = await page.locator('.graph-area').getAttribute('data-layout-version');
      const viewport = await page.locator('.react-flow__viewport').getAttribute('style');
      const positions = await page
        .locator('.react-flow__node')
        .evaluateAll((nodes) =>
          nodes.map((node) => [
            node.getAttribute('data-id'),
            (node as HTMLElement).style.transform,
          ]),
        );
      const toggleStarted = performance.now();
      await page.getByRole('button', { name: 'Opsi silsilah', exact: true }).click();
      await page.getByLabel('Hanya garis keluarga ini', { exact: true }).check();
      await expect(page.getByLabel('Hanya garis keluarga ini', { exact: true })).toBeChecked();
      await info.attach('connection-toggle-ms', {
        body: String(Math.round(performance.now() - toggleStarted)),
        contentType: 'text/plain',
      });
      await expect(page.locator('.graph-loading')).toHaveCount(0);
      await expect(page.locator('.graph-area')).toHaveAttribute('data-layout-version', version!);
      await expect(page.locator('.react-flow__viewport')).toHaveAttribute('style', viewport!);
      expect(
        await page
          .locator('.react-flow__node')
          .evaluateAll((nodes) =>
            nodes.map((node) => [
              node.getAttribute('data-id'),
              (node as HTMLElement).style.transform,
            ]),
          ),
      ).toEqual(positions);
      await page.getByRole('button', { name: 'Buka profil Siti Nurhaliza', exact: true }).click();
      await expect(page.locator('.profile-details')).toContainText('Riwayat pendidikan');
      await snapshot(page, info, 'family-profile');
      await page.getByRole('button', { name: 'Ajukan perubahan profil', exact: true }).click();
      await snapshot(page, info, 'family-request-form');
      await page
        .locator('[role="dialog"]')
        .getByRole('button', { name: 'Tutup', exact: true })
        .click();
      await page.getByRole('button', { name: 'Tutup profil', exact: true }).click();
      if (mobile) await page.getByRole('button', { name: 'Buka navigasi', exact: true }).click();
      await page.getByRole('button', { name: 'Cari hubungan', exact: true }).click();
      await snapshot(page, info, 'relations');
      await page.getByRole('button', { name: 'Cari kerabat', exact: true }).click();
      await expect(page.locator('.relative-finder [role="status"]')).toContainText(
        'anggota ditemukan',
      );
      await expect
        .poll(() =>
          page
            .locator('.workspace-panel:visible')
            .evaluate((panel) => panel.scrollWidth <= panel.clientWidth + 1),
        )
        .toBe(true);
      const referenceAvatar = await page
        .locator('.relative-finder .chosen-person .avatar')
        .boundingBox();
      expect(referenceAvatar).not.toBeNull();
      expect(referenceAvatar!.width).toBeCloseTo(referenceAvatar!.height, 0);
      await snapshot(page, info, 'discovery');
      await page.request.post('/api/auth', {
        headers: { Origin: origin },
        data: { username: 'admin', password: 'admin12345' },
      });
      await page.goto('/kelola');
      await expect(page.locator('.overview-pending')).toBeVisible();
      await snapshot(page, info, 'manage');
      await page.goto('/kelola/akun');
      await expect(page.getByRole('button', { name: 'Tambah akun', exact: true })).toBeVisible();
      await snapshot(page, info, 'manage-accounts');
      await page.getByRole('button', { name: 'Tambah akun', exact: true }).click();
      await snapshot(page, info, 'account-editor');
      await page.getByRole('button', { name: 'Tutup', exact: true }).click();
      await page.goto('/kelola/cabang');
      await page.getByRole('button', { name: 'Tambah cabang', exact: true }).click();
      await snapshot(page, info, 'branch-editor');
      await page.getByRole('button', { name: 'Tutup', exact: true }).click();
      await page.goto('/permintaan');
      await expect(page.locator('.app-shell:visible .request-list')).toHaveCount(1);
      await expect(page.locator('.app-shell:visible .request-list')).toContainText(
        'Siti Nurhaliza',
      );
      if (mobile)
        expect(
          (await page.locator('.request-list .profile-request td').first().boundingBox())!.width,
        ).toBeGreaterThan(150);
      await snapshot(page, info, 'requests');
      await page.goto(`/permintaan/${pending.id}`);
      await expect(page.locator('.app-shell:visible .profile-requests')).toHaveCount(1);
      await expect(page.locator('.app-shell:visible .profile-requests')).toContainText(
        'Yang diminta',
      );
      await snapshot(page, info, 'request-detail');
      await page.getByRole('button', { name: 'Tolak', exact: true }).click();
      await expect(page.getByLabel('Alasan penolakan', { exact: true })).toBeVisible();
      await snapshot(page, info, 'request-rejection');
      await page.goto('/?target=siti');
      await page.getByRole('button', { name: 'Buka profil Siti Nurhaliza', exact: true }).click();
      await page.getByRole('button', { name: 'Edit profil', exact: true }).click();
      await snapshot(page, info, 'member-editor');
      await page.getByRole('button', { name: 'Pilih tanggal lahir', exact: true }).click();
      await snapshot(page, info, 'date-picker');
      await page.keyboard.press('Escape');
      await page.getByRole('button', { name: 'Potong foto', exact: true }).click();
      await expect(page.locator('.image-cropper img')).toBeVisible();
      expect(
        await page
          .locator('[data-slot="dialog-overlay"]')
          .last()
          .evaluate((el) => Number(getComputedStyle(el).zIndex)),
      ).toBeGreaterThanOrEqual(
        await page
          .locator('.editor-form')
          .evaluate((el) => Number(getComputedStyle(el.closest('[role="dialog"]')!).zIndex)),
      );
      await snapshot(page, info, 'cropper');
      await page
        .locator('[role="dialog"]')
        .last()
        .getByRole('button', { name: 'Tutup', exact: true })
        .click();
      await page.getByLabel('Pekerjaan', { exact: true }).fill('Perubahan fiktif');
      await page.keyboard.press('Escape');
      await expect(page.locator('.confirmation-modal')).toBeVisible();
      await snapshot(page, info, 'confirmation');
      await page
        .locator('.confirmation-modal')
        .getByRole('button', { name: 'Batal', exact: true })
        .click();
      await page.getByRole('button', { name: 'Tutup', exact: true }).click();
      await page
        .locator('.confirmation-modal')
        .getByRole('button', { name: 'Buang', exact: true })
        .click();
      await page.getByRole('button', { name: 'Tutup profil', exact: true }).click();
      if (mobile) await page.getByRole('button', { name: 'Buka navigasi', exact: true }).click();
      await page.getByRole('button', { name: 'Pengaturan', exact: true }).click();
      await snapshot(page, info, 'settings');
      await page.goto('/missing-ui-audit');
      await expect(
        page.getByRole('heading', { name: 'Halaman tidak ditemukan', exact: true }),
      ).toBeVisible();
      await snapshot(page, info, 'not-found');
    });
  }
