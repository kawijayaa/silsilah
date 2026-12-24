import { expect, test, type Page } from '@playwright/test';

const origin = 'http://127.0.0.1:3100';
async function signIn(page: Page) {
  await page.context().addCookies([{ name: 'silsilah_locale', value: 'id', url: origin }]);
  await page.request.post('/api/sesi', {
    headers: { Origin: origin },
    data: { username: 'admin', password: 'admin12345' },
  });
}
const zoomOf = (page: Page) =>
  page
    .locator('.react-flow__viewport')
    .evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).a);

for (const reducedMotion of ['no-preference', 'reduce'] as const)
  test(`opening a card settles the tree and leaves no animation behind (${reducedMotion})`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion });
    await signIn(page);
    await page.goto('/?dari=adi&fokus=adi');
    const more = page.getByRole('button', { name: 'Tampilkan orang tua Siti', exact: true });
    await expect(more).toBeVisible();
    await page.evaluate(() => {
      const seen = ((window as unknown as { seen: string[] }).seen = [] as string[]);
      document.addEventListener('animationstart', (event) => {
        if (event.elapsedTime === 0 && (event.target as Element).matches('.react-flow__node'))
          seen.push(event.animationName);
      });
    });
    await more.click();
    await expect(page.getByRole('button', { name: 'Tutup orang tua Siti' })).toBeVisible();
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { seen: string[] }).seen))
      .toContain('appear');
    await expect(page.locator('.settling, .card-new, .card-moved')).toHaveCount(0);
    for (const card of await page.locator('.react-flow__node').all())
      expect(await card.evaluate((el) => getComputedStyle(el).opacity)).toBe('1');
  });

test('quick presses of the zoom buttons add up', async ({ page }) => {
  await signIn(page);
  await page.goto('/?dari=adi&fokus=adi');
  await expect(page.locator('.member-card.reference')).toBeVisible();
  // Let the opening view finish moving.
  let last = 0;
  await expect
    .poll(async () => {
      const zoom = await zoomOf(page);
      const still = zoom === last;
      last = zoom;
      return still;
    })
    .toBe(true);
  const before = await zoomOf(page);
  await page.getByRole('button', { name: 'Perkecil silsilah', exact: true }).evaluate((button) => {
    for (let i = 0; i < 3; i++) (button as HTMLButtonElement).click();
  });
  await expect.poll(() => zoomOf(page)).toBeCloseTo(before / 1.2 ** 3, 3);
});

test('the phone drawer slides out before it is hidden', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  await page.goto('/');
  await expect(page.locator('.member-card').first()).toBeVisible();
  const drawer = page.locator('.sidebar');
  await page.locator('.mobile-menu').click();
  await expect.poll(async () => (await drawer.boundingBox())!.x).toBe(0);
  const properties = await drawer.evaluate(async (el) => {
    const seen: string[] = [];
    el.addEventListener('transitionrun', (event) =>
      seen.push((event as TransitionEvent).propertyName),
    );
    document.querySelector<HTMLButtonElement>('.sidebar-overlay')!.click();
    await new Promise((resolve) => setTimeout(resolve, 400));
    return seen;
  });
  expect(properties).toEqual(expect.arrayContaining(['transform', 'visibility']));
  await expect(drawer).toBeHidden();
});
