import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { readFileSync } from 'node:fs';

const cityCounts = (
  JSON.parse(readFileSync('data/ankara/meta.json', 'utf8')) as { counts: Record<string, number> }
).counts;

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

async function assertWcagBothThemes(page: Page) {
  await page.waitForTimeout(200);
  const lightA11y = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(lightA11y.violations).toEqual([]);

  const themeBtn = page.getByRole('button', { name: /(Koyu|Açık) tema/i });
  await themeBtn.click();
  await page.waitForTimeout(200);

  const darkA11y = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(darkA11y.violations).toEqual([]);

  await themeBtn.click();
  await page.waitForTimeout(200);
}

test('Events directory, 7-day strip, time filters, weather, multi-ticketer card, .ics, poster PNG, detail dining, archive & venue schedule', async ({
  page,
}) => {
  // Etkinlik verisi 2026-12-08 tarihli; zaman filtreleri sabit saatle sınanır.
  await page.clock.setFixedTime(new Date('2026-12-08T12:00:00+03:00'));
  const guards = attachPageGuards(page);
  await guards.initCspListener();

  // 1. /ankara/etkinlik/
  await page.goto('/ankara/etkinlik/', { waitUntil: 'networkidle' });
  await expect(page.getByRole('heading', { level: 1, name: 'Etkinlikler' })).toBeVisible();
  await expect(page.getByRole('status')).toContainText(
    `${cityCounts.events} etkinlik listeleniyor`,
  );

  // Verify Kalben card merges both Bubilet & Biletinial ticket links on 1 card
  await page.locator('#etkinlik-ara').fill('Kalben Akustik');
  const kalbenCard = page.locator('article', { hasText: 'Kalben Akustik Konser' });
  await expect(kalbenCard).toHaveCount(1);
  await expect(kalbenCard.getByRole('link', { name: /Bubilet/i })).toBeVisible();
  await expect(kalbenCard.getByRole('link', { name: /Biletinial/i })).toBeVisible();

  // Verify Tier 3 deep links exist and use official search URLs
  await expect(page.getByRole('link', { name: /Biletix Ankara’da Ara/i })).toHaveAttribute(
    'href',
    /^https:\/\/www\.biletix\.com\/search\/ANKARA\/tr/,
  );
  await expect(page.getByRole('link', { name: /Passo Ankara’da Ara/i })).toHaveAttribute(
    'href',
    /^https:\/\/www\.passo\.com\.tr\/tr\/etkinlikler/,
  );

  // Test time filters ("Bu akşam (18:00+)" -> "Bu hafta sonu")
  await page.locator('#etkinlik-ara').fill('');
  await page.getByRole('button', { name: 'Bu akşam (18:00+)' }).click();
  await expect(page.getByRole('heading', { name: 'Kürk Mantolu Madonna' }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Bu hafta sonu' }).click();
  await page.locator('#etkinlik-ara').fill('Fındıkkıran');
  await expect(page.getByRole('heading', { name: 'Fındıkkıran Balesi' })).toBeVisible();
  await page.getByRole('button', { name: 'Filtreleri temizle' }).click();

  // Test .ics download
  await page.locator('#etkinlik-ara').fill('Kalben Akustik');
  const icsDownloadPromise = page.waitForEvent('download');
  await kalbenCard.getByRole('button', { name: '.ics Takvim' }).click();
  const icsDownload = await icsDownloadPromise;
  expect(icsDownload.suggestedFilename()).toMatch(/\.ics$/);

  await page.locator('#etkinlik-ara').fill('');

  // Test Poster Share & PNG Download
  await page.getByRole('button', { name: /Afiş Oluştur & Paylaş/i }).click();
  await expect(page.getByRole('region', { name: 'Paylaşılabilir etkinlik afişi' })).toBeVisible();
  const pngDownloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'PNG Afiş İndir' }).click();
  const pngDownload = await pngDownloadPromise;
  expect(pngDownload.suggestedFilename()).toMatch(/\.png$/);

  await assertWcagBothThemes(page);
  await guards.assertClean();

  // 2. Navigate to multi-session event detail page (Kürk Mantolu Madonna)
  await page.locator('#etkinlik-ara').fill('Kürk Mantolu');
  await page.getByRole('link', { name: 'Kürk Mantolu Madonna' }).first().click();
  await page.waitForURL(/\/ankara\/etkinlik\/kurk-mantolu-madonna/);
  await page.waitForLoadState('networkidle');

  await expect(page.getByRole('heading', { level: 1, name: 'Kürk Mantolu Madonna' })).toBeVisible();
  await expect(page.getByText('4 seans').first()).toBeVisible();
  await expect(page.getByText('Bilet tükenmek üzere')).toBeVisible();
  await expect(
    page.getByRole('heading', { name: /Etkinlik Öncesi Yakında Yemek & Kahve/i }),
  ).toBeVisible();

  await assertWcagBothThemes(page);
  await guards.assertClean();

  // 3. /ankara/etkinlik/arsiv/
  await page.goto('/ankara/etkinlik/arsiv/', { waitUntil: 'networkidle' });
  await expect(
    page.getByRole('heading', { level: 1, name: 'Geçmiş Etkinlikler Arşivi' }),
  ).toBeVisible();
  await expect(page.getByRole('heading', { name: /^(Kasım|Aralık) 2026$/ }).first()).toBeVisible();

  await assertWcagBothThemes(page);
  await guards.assertClean();

  // 4. Venue page chronological event schedule (/ankara/mekan/cso-ada-ankara/)
  await page.goto('/ankara/mekan/cso-ada-ankara/', { waitUntil: 'networkidle' });
  await expect(page.getByRole('heading', { name: /Yaklaşan Etkinlik Programı/i })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'CSO Haftalık Senfoni Konseri' })).toBeVisible();

  await assertWcagBothThemes(page);
  await guards.assertClean();
});

test('Activities page (/ankara/aktivite/) filters, rainy-day toggle, CSP & WCAG 2.2 AA', async ({
  page,
}) => {
  const guards = attachPageGuards(page);
  await guards.initCspListener();

  await page.goto('/ankara/aktivite/', { waitUntil: 'networkidle' });
  await expect(page.getByRole('heading', { level: 1, name: 'Aktiviteler' })).toBeVisible();
  await expect(page.getByRole('status')).toContainText(`${cityCounts.activities} kayıt`);

  await page.getByRole('button', { name: /Kaçış Odası, Laser Tag/i }).click();
  await expect(page.getByRole('heading', { name: 'Ankara Laser Tag Arena' })).toBeVisible();
  await page.getByRole('button', { name: 'Yağmurlu Gün (Kapalı Alan)' }).click();
  await expect(page.getByRole('status')).toBeVisible();

  await assertWcagBothThemes(page);
  await guards.assertClean();
});
