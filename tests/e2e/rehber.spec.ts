import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const PAGES = [
  '/ankara/rehber/',
  '/ankara/rehber/date-mekanlari/',
  '/ankara/rehber/ankara-konserleri/',
];

for (const path of PAGES) {
  test(`${path}: taşma yok, WCAG temiz, arama etiketleri yerinde`, async ({ page }) => {
    for (const width of [375, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(path, { waitUntil: 'networkidle' });
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, `${width}px`).toBeLessThanOrEqual(0);
    }
    await expect(page.locator('h1')).toHaveCount(1);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      'href',
      new RegExp(`${path}$`),
    );
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'index, follow');
    const axe = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(axe.violations).toEqual([]);
  });
}

test('rehber: arama, konu çipi ve sayfalama çalışır', async ({ page }) => {
  await page.goto('/ankara/rehber/', { waitUntil: 'networkidle' });
  const cards = page.locator('main li:visible a');
  await expect(cards).toHaveCount(9);
  await page.getByRole('button', { name: 'Sayfa 2' }).click();
  await expect(page).toHaveURL(/s=2/);
  await page.getByRole('searchbox', { name: 'Rehberde ara' }).fill('ankara gece hayatı meyhane');
  await expect(cards.first()).toContainText('gece hayatı');
  await page.getByRole('searchbox', { name: 'Rehberde ara' }).fill('');
  await page.getByRole('button', { name: 'Semtler' }).click();
  await expect(page).toHaveURL(/konu=semt/);
  await cards.first().click();
  await expect(page.locator('main article:visible').first()).toBeVisible();
});
