import { expect, test, type Page } from '@playwright/test';

async function checkTextContrast(page: Page) {
  const failures = await page.evaluate(() => {
    const parse = (value: string) => {
      const values = (value.match(/[\d.]+/g) || []).map(Number);
      const rgb = value.startsWith('color(srgb')
        ? values.slice(0, 3).map((n) => n * 255)
        : values.slice(0, 3);
      return [...rgb, values[3] ?? 1];
    };
    const over = (foreground: number[], background: number[]) =>
      foreground
        .slice(0, 3)
        .map((value, channel) => value * foreground[3] + background[channel] * (1 - foreground[3]));
    const luminance = (rgb: number[]) =>
      rgb
        .map((value) => {
          const channel = value / 255;
          return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
        })
        .reduce((sum, value, channel) => sum + value * [0.2126, 0.7152, 0.0722][channel], 0);
    const result: { text: string; selector: string; ratio: number }[] = [];
    const surface = (element: HTMLElement) => {
      const ancestry: HTMLElement[] = [];
      for (let parent: HTMLElement | null = element; parent; parent = parent.parentElement)
        ancestry.push(parent);
      let background = [255, 255, 255],
        opacity = 1;
      for (const parent of ancestry.reverse()) {
        const style = getComputedStyle(parent);
        if (style.visibility === 'hidden') return { background, opacity: 0 };
        background = over(parse(style.backgroundColor), background);
        opacity *= Number(style.opacity);
      }
      return { background, opacity };
    };
    const check = (element: HTMLElement, color: string, minimum: number, label: string) => {
      const { background, opacity } = surface(element);
      if (!opacity) return;
      const foreground = parse(color);
      foreground[3] *= opacity;
      const values = [luminance(over(foreground, background)), luminance(background)].sort(
        (a, b) => b - a,
      );
      const ratio = (values[0] + 0.05) / (values[1] + 0.05);
      if (ratio < minimum)
        result.push({ text: label, selector: `${element.tagName}.${element.className}`, ratio });
    };
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const text = walker.currentNode;
      const element = text.parentElement;
      if (
        !text.textContent?.trim() ||
        !(element instanceof HTMLElement) ||
        element.closest('[aria-hidden="true"], [inert], [disabled], [aria-disabled="true"], svg')
      )
        continue;
      const range = document.createRange();
      range.selectNode(text);
      const rect = range.getBoundingClientRect();
      if (!rect.width || !rect.height || rect.bottom < 0 || rect.top > innerHeight) continue;
      check(element, getComputedStyle(element).color, 4.5, text.textContent.trim().slice(0, 70));
    }
    for (const element of document.querySelectorAll<HTMLElement>(
      'input, textarea, select, [data-slot="checkbox"]',
    )) {
      if (
        !element.getClientRects().length ||
        element.closest('[disabled], [aria-disabled="true"], [aria-hidden="true"], [inert]')
      )
        continue;
      const style = getComputedStyle(element);
      check(element, style.color, 4.5, 'control text');
      if (element.hasAttribute('placeholder'))
        check(element, getComputedStyle(element, '::placeholder').color, 4.5, 'placeholder');
      // A checked box is recognised by its fill, not its border.
      if (element.dataset.state === 'checked') {
        check(element.parentElement!, style.backgroundColor, 3, 'checked box');
        continue;
      }
      let frame: HTMLElement | null = element;
      for (let depth = 0; frame && depth < 4; depth++, frame = frame.parentElement) {
        if (parseFloat(getComputedStyle(frame).borderTopWidth) > 0) {
          check(frame, getComputedStyle(frame).borderTopColor, 3, 'control border');
          break;
        }
      }
      if (parseFloat(style.outlineWidth) > 0 && style.outlineStyle !== 'none')
        check(element, style.outlineColor, 3, 'focus outline');
    }
    return result;
  });
  expect(failures).toEqual([]);
}

for (const theme of ['light', 'dark', 'system'] as const) {
  test(`${theme} theme keeps text, controls and keyboard focus clear across main views`, async ({
    page,
    context,
  }) => {
    await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
    await context.addCookies([
      { name: 'silsilah_locale', value: 'id', url: 'http://127.0.0.1:3100' },
      { name: 'silsilah_theme', value: theme, url: 'http://127.0.0.1:3100' },
    ]);
    await page.goto('/masuk');
    await expect(page.getByLabel('Nama pengguna', { exact: true })).toBeVisible();
    await checkTextContrast(page);
    await page.getByLabel('Nama pengguna', { exact: true }).focus();
    await expect(page.getByLabel('Nama pengguna', { exact: true })).toHaveCSS(
      'outline-width',
      '3px',
    );
    await page.screenshot({
      path: test.info().outputPath(`login-${theme}.png`),
      animations: 'disabled',
    });
    const login = await page.request.post('/api/sesi', {
      headers: { Origin: 'http://127.0.0.1:3100' },
      data: { username: 'admin', password: 'admin12345' },
    });
    expect(login.ok()).toBe(true);
    await page.goto('/');
    await expect(page.locator('.graph-loading')).toHaveCount(0);
    await expect(page.locator('.member-card.reference')).toBeVisible();
    await checkTextContrast(page);
    await page.screenshot({
      path: test.info().outputPath(`graph-${theme}.png`),
      animations: 'disabled',
    });
    await page.getByRole('button', { name: 'Pengaturan', exact: true }).click();
    await expect(page.locator('.settings-popover')).toBeVisible();
    await checkTextContrast(page);
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Buka profil Siti Nurhaliza', exact: true }).click();
    await expect(page.locator('.profile-panel')).toBeVisible();
    await checkTextContrast(page);
    await page.screenshot({
      path: test.info().outputPath(`profile-${theme}.png`),
      animations: 'disabled',
    });
    await page.getByRole('button', { name: 'Tutup profil', exact: true }).click();
    await page.getByRole('button', { name: 'Kelola keluarga', exact: true }).click();
    await expect(page.locator('.overview-pending:visible')).toBeVisible();
    await checkTextContrast(page);
    await page.getByRole('link', { name: 'Akun', exact: true }).click();
    await expect(page.locator('.accounts-card:visible')).toBeVisible();
    await checkTextContrast(page);
    await page.getByRole('button', { name: 'Tambah akun', exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'Tambah akun', exact: true })).toBeVisible();
    await checkTextContrast(page);
    await page
      .getByRole('dialog', { name: 'Tambah akun', exact: true })
      .getByRole('button', { name: 'Tutup', exact: true })
      .click();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await expect(page.locator('.member-card.reference')).toBeVisible();
    await checkTextContrast(page);
    await page.screenshot({
      path: test.info().outputPath(`graph-mobile-${theme}.png`),
      animations: 'disabled',
    });
    await page.getByRole('button', { name: 'Buka profil Siti Nurhaliza', exact: true }).click();
    await expect(page.locator('.profile-panel')).toBeVisible();
    await checkTextContrast(page);
    await page.screenshot({
      path: test.info().outputPath(`profile-mobile-${theme}.png`),
      animations: 'disabled',
    });
  });
}

test('text beneath a deceased member stands out and stays readable in both themes', async ({
  page,
  context,
}) => {
  const origin = 'http://127.0.0.1:3100';
  await context.addCookies([{ name: 'silsilah_locale', value: 'id', url: origin }]);
  await page.request.post('/api/sesi', {
    headers: { Origin: origin },
    data: { username: 'admin', password: 'admin12345' },
  });
  const graph = await (await page.request.get('/api/keluarga?tampilan=semua')).json();
  const deceased = graph.people.find((person: { deceased: boolean }) => person.deceased);
  const living = graph.people.find((person: { deceased: boolean }) => !person.deceased);
  const measure = (selector: string) =>
    page.evaluate((target) => {
      const luminance = (color: string) => {
        const [r, g, b] = color
          .match(/[\d.]+/g)!
          .slice(0, 3)
          .map((v) => {
            const n = Number(v) / 255;
            return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4;
          });
        return r * 0.2126 + g * 0.7152 + b * 0.0722;
      };
      const text = (node: Element) =>
        getComputedStyle(node.querySelector('.member-bottom > span')!).color;
      const card = document.querySelector(target)!;
      const other = document.querySelector('.member-card:not(.deceased):not(.reference)');
      const foreground = luminance(text(card)),
        background = luminance(getComputedStyle(card).backgroundColor);
      return {
        contrast:
          (Math.max(foreground, background) + 0.05) / (Math.min(foreground, background) + 0.05),
        differs: !other || text(card) !== text(other),
      };
    }, selector);
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    for (const reference of [living.id, deceased.id]) {
      await page.goto(`/?acuan=${reference}&fokus=${deceased.id}`);
      const selector =
        reference === deceased.id ? '.member-card.deceased.reference' : '.member-card.deceased';
      await expect(page.locator(selector).first()).toBeVisible();
      const result = await measure(selector);
      expect(result.differs).toBe(true);
      expect(result.contrast, `${scheme} ${reference}`).toBeGreaterThanOrEqual(4.5);
    }
  }
});
