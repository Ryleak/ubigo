import { expect, test, type Page } from '@playwright/test';

function attachPageGuards(page: Page) {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => pageErrors.push(err.message));

  return {
    initCspListener: async () => {
      await page.addInitScript(() => {
        window.addEventListener('securitypolicyviolation', (e) => {
          const list = (window as unknown as { __cspViolations?: string[] }).__cspViolations ?? [];
          list.push(`${e.violatedDirective}: ${e.blockedURI}`);
          (window as unknown as { __cspViolations?: string[] }).__cspViolations = list;
        });
      });
    },
    assertClean: async () => {
      const cspViolations = await page.evaluate(
        () => (window as unknown as { __cspViolations?: string[] }).__cspViolations ?? [],
      );
      expect(cspViolations).toEqual([]);
      expect(consoleErrors).toEqual([]);
      expect(pageErrors).toEqual([]);

      const hasOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      expect(hasOverflow).toBe(false);
    },
  };
}

const FORM = 'https://docs.google.com/forms/d/e/';

test('Öneri kanalı Google Form: sayfa içi bağlantılar forma gider, alt bilgide öneri yok, katkı sayfası yayında değil', async ({
  page,
  request,
}) => {
  const guards = attachPageGuards(page);
  await guards.initCspListener();

  await page.goto('/ankara/', { waitUntil: 'networkidle' });
  await expect(page.locator('a[href*="github.com/"][href*="/issues"]')).toHaveCount(0);
  await expect(page.locator('footer').getByRole('link', { name: /Öner|Bildir|Katkı/ })).toHaveCount(
    0,
  );

  // Ana sayfa sonunda ve menüde forma giden bağlantı
  const homeCta = page.locator('section[aria-labelledby="oneri-baslik"]').getByRole('link');
  await expect(homeCta).toHaveAttribute('href', new RegExp(`^${FORM}.+/viewform$`));
  const menu = page.locator('[data-nav-more] summary');
  if (await menu.isVisible()) await menu.click();
  await expect(
    page
      .locator('header')
      .getByRole('link', { name: /^Öneri/ })
      .locator('visible=true'),
  ).toBeVisible();

  await page.goto('/ankara/rotalar/', { waitUntil: 'networkidle' });
  const suggest = page.getByRole('link', { name: /Rota öner/ });
  await expect(suggest).toHaveAttribute('href', new RegExp(`^${FORM}.+/viewform$`));
  await expect(suggest).toHaveAttribute('target', '_blank');

  // Hata bildirimi: tür seçili ve ilgili sayfa yazılı açılır
  await page.goto('/ankara/mekan/anitkabir/', { waitUntil: 'networkidle' });
  const report = page.getByRole('link', { name: /Bilgi yanlış mı/ });
  const href = (await report.getAttribute('href')) ?? '';
  expect(href.startsWith(FORM)).toBe(true);
  expect(href).not.toContain('UBIGO_SAYFA');
  expect(decodeURIComponent(href)).toContain('/ankara/mekan/anitkabir/');
  await guards.assertClean();

  const katki = await request.get('/ankara/katki/');
  expect(katki.status()).toBe(404);

  const sitemap = await (await request.get('/sitemap.xml')).text();
  expect(sitemap).not.toContain('/katki/');
});
