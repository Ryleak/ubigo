import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

function attachPageGuards(page: import('@playwright/test').Page) {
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

// WCAG 2.5.8 "essential" istisnası: harita işaretçilerinin yeri coğrafyaya bağlıdır.
function withoutMapPinOverlap<V extends { id: string; nodes: ReadonlyArray<{ html: string }> }>(
  violations: V[],
): V[] {
  return violations.filter(
    (v) => v.id !== 'target-size' || v.nodes.some((n) => !n.html.includes('data-map-pin')),
  );
}

async function assertWcagBothThemes(page: import('@playwright/test').Page) {
  await page.waitForTimeout(250);
  const lightA11y = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(withoutMapPinOverlap(lightA11y.violations)).toEqual([]);

  const themeBtn = page.getByRole('button', { name: /tema/i });
  await themeBtn.click();
  await page.waitForTimeout(250);

  const darkA11y = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(withoutMapPinOverlap(darkA11y.violations)).toEqual([]);

  // Switch back to light so subsequent interactions stay deterministic
  await themeBtn.click();
  await page.waitForTimeout(250);
}

test('Ayrancı + pizza flow, filters, lazy map, detail page, favorites JSON import/export, CSP & WCAG 2.2 AA', async ({
  page,
  context,
}) => {
  const guards = attachPageGuards(page);
  await guards.initCspListener();

  // Harita karoları testte dış ağa çıkmadan boş bir stille karşılanır
  await page.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({
      json: { version: 8, sources: {}, layers: [] },
      headers: { 'access-control-allow-origin': '*' },
    }),
  );

  // Track lazy-loaded map requests
  const mapRequests: string[] = [];
  page.on('request', (req) => {
    if (req.url().includes('PlacesMap')) {
      mapRequests.push(req.url());
    }
  });

  // 1. Entry from /ankara/ -> click Ayrancı neighborhood chip
  await page.goto('/ankara/', { waitUntil: 'networkidle' });
  await page.getByLabel('Semt:').selectOption('ayranci');
  await page.getByRole('button', { name: 'Ara', exact: true }).click();
  await page.waitForURL(/\/ankara\/kesfet\/\?semt=ayranci/);
  await page.waitForLoadState('networkidle');

  // Verify initial map script was NOT eagerly downloaded on list view
  expect(mapRequests).toEqual([]);

  // 2. Type "pizza" (normalized Turkish search) -> immediate match
  const searchInput = page.locator('#mekan-ara');
  await searchInput.fill('pizza');
  await expect(page.getByText('Stüdyo Pizza')).toBeVisible();

  // Verify active removable filter chips appear and work
  const ayranciChip = page.getByRole('button', { name: /Semt: Ayrancı filtresini kaldır/i });
  await expect(ayranciChip).toBeVisible();
  await expect(
    page.getByRole('button', { name: /Arama: "pizza" filtresini kaldır/i }),
  ).toBeVisible();

  // Test ASCII query against Turkish diacritics ("studyo pizza")
  await searchInput.fill('studyo pizza');
  await expect(page.getByText('Stüdyo Pizza')).toBeVisible();

  // Clear filters and test GPS geolocation + BottomSheet + Random picker
  await page.getByRole('button', { name: 'Filtreleri temizle' }).click();
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 39.8978, longitude: 32.8548 });
  await page.getByRole('button', { name: 'Konumum (GPS)' }).click();
  await expect(page.getByRole('button', { name: 'GPS konumunu temizle' })).toBeVisible();

  // Open BottomSheet filters, select ₺₺ and Ekonomik, close
  await page.getByRole('button', { name: /Filtreler/i }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: '₺₺', exact: true }).click();
  await dialog.getByRole('button', { name: 'Ekonomik', exact: true }).click();
  await dialog.getByRole('button', { name: /Sonucu Gör/i }).click();
  await expect(dialog).toBeHidden();

  // Test "Şimdi açık" toggle & removable active chip
  const openNowBtn = page.getByRole('button', { name: 'Şimdi açık', exact: true });
  await openNowBtn.click();
  const openNowChip = page.getByRole('button', { name: 'Şimdi açık filtresini kaldır' });
  await expect(openNowChip).toBeVisible();
  await openNowChip.click();
  await expect(openNowChip).toBeHidden();

  // "Benim yerime seç" random picker
  await page.getByRole('button', { name: 'Bana seç' }).click();
  await expect(page.getByRole('region', { name: 'Senin için seçilen mekan' })).toBeVisible();

  // WCAG + CSP on /ankara/kesfet/ (list mode)
  await assertWcagBothThemes(page);

  // 3. Lazy-load Harita view only when clicked
  await page.getByRole('button', { name: 'Harita', exact: true }).click();
  const mapRegion = page.getByRole('region', { name: 'Etkileşimli Ankara mekan haritası' });
  await expect(mapRegion).toBeVisible();
  expect(mapRequests.length).toBeGreaterThan(0);

  // Interact with a map pin
  const pins = mapRegion.locator('[data-map-pin="true"]');
  expect(await pins.count()).toBeGreaterThan(0);
  await pins.first().click();
  await expect(mapRegion.getByRole('link', { name: 'Mekan Detayı' })).toBeVisible();

  // Check WCAG & zero overflow on Map view too
  await assertWcagBothThemes(page);
  await guards.assertClean();

  // 4. Navigate to place detail page: /ankara/mekan/studyo-pizza-ayranci/
  await page.goto('/ankara/mekan/studyo-pizza-ayranci/', { waitUntil: 'networkidle' });
  await expect(page.getByRole('heading', { level: 1, name: 'Stüdyo Pizza' })).toBeVisible();
  await expect(page.getByRole('link', { name: /Google Haritalar Yol Tarifi/i })).toHaveAttribute(
    'href',
    /^https:\/\/www\.google\.com\/maps\/dir\/\?/,
  );
  await expect(page.getByRole('link', { name: /Apple Harita/i })).toHaveAttribute(
    'href',
    /^https:\/\/maps\.apple\.com\/\?/,
  );
  await expect(page.getByRole('link', { name: /Yandex Harita/i })).toHaveAttribute(
    'href',
    /^https:\/\/yandex\.com\.tr\/maps\/\?/,
  );
  await expect(page.getByRole('link', { name: /Google puanı ve yorumlar/i })).toHaveAttribute(
    'href',
    /^https:\/\/www\.google\.com\/maps\/search\/.*(?:St%C3%BCdyo|query=St%C3%BCdyo)/,
  );

  // Share / Copy link feedback
  await page.getByRole('button', { name: /Paylaş \/ Linki Kopyala/i }).click();
  await expect(page.getByRole('status')).toContainText(/Bağlantı|Paylaşıldı/);

  // Favorite toggle
  const favBtn = page.getByRole('button', { name: /Favorilere Ekle/i });
  await favBtn.click();
  await expect(page.getByRole('button', { name: /Favorilerde Kayıtlı/i })).toBeVisible();

  await assertWcagBothThemes(page);
  await guards.assertClean();

  // 5. Navigate to /ankara/favoriler/ and test JSON export + safe import
  await page.getByRole('link', { name: /Favorilerime Git/i }).click();
  await page.waitForURL(/\/ankara\/favoriler\//);
  await page.waitForLoadState('networkidle');

  await expect(page.getByText('Stüdyo Pizza')).toBeVisible();

  // Export JSON download check
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'JSON Dışa Aktar' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('ubigo-ankara-favoriler.json');

  // Import malicious / invalid JSON -> gracefully rejected
  const fileInput = page.locator('input[type="file"]');
  await fileInput.setInputFiles({
    name: 'bad.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ slugs: ['<script>alert(1)</script>'] })),
  });
  await expect(page.getByRole('alert')).toContainText('uyuşmuyor');

  // Import valid JSON -> merges anitkabir cleanly
  await fileInput.setInputFiles({
    name: 'good.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ version: 1, slugs: ['anitkabir'] })),
  });
  await expect(page.getByRole('heading', { name: 'Anıtkabir' })).toBeVisible();

  await assertWcagBothThemes(page);
  await guards.assertClean();
});
