import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { readFileSync } from 'node:fs';

const cityCounts = (
  JSON.parse(readFileSync('data/ankara/meta.json', 'utf8')) as { counts: Record<string, number> }
).counts;

const ankaraDaytrips = JSON.parse(
  readFileSync(new URL('../../data/ankara/curated/daytrips.json', import.meta.url), 'utf8'),
) as Record<string, unknown>[];

const routes = JSON.parse(readFileSync('data/ankara/routes/ankara-routes.json', 'utf8')) as {
  theme: string;
}[];
const routeCount = routes.length;
const museumRouteCount = routes.filter((r) => r.theme === 'muze').length;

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

test('Routes directory, multi-stop Maps links, 12-stop split, QR SVG, share & print view', async ({
  page,
}) => {
  const guards = attachPageGuards(page);
  await guards.initCspListener();

  // Verify no external QR API calls happen anywhere
  const externalRequests: string[] = [];
  page.on('request', (req) => {
    const url = req.url();
    if (
      !url.startsWith('http://127.0.0.1') &&
      !url.startsWith('data:') &&
      !url.startsWith('blob:')
    ) {
      externalRequests.push(url);
    }
  });

  // 1. Navigate to /ankara/rotalar/
  await page.goto('/ankara/rotalar/', { waitUntil: 'networkidle' });
  await expect(page.getByRole('heading', { level: 1, name: 'Hazır rotalar' })).toBeVisible();
  await expect(page.getByRole('status')).toContainText(`${routeCount} rota`);

  // Verify every route card has valid Google Maps directions link(s)
  const mapsLinks = page.locator('a[href^="https://www.google.com/maps/dir/?"]');
  const linkCount = await mapsLinks.count();
  expect(linkCount).toBeGreaterThanOrEqual(10); // 8 single-leg + 2 legs for 12-stop route
  for (let i = 0; i < linkCount; i += 1) {
    const href = await mapsLinks.nth(i).getAttribute('href');
    expect(href).toBeTruthy();
    const parsed = new URL(href ?? '');
    expect(parsed.searchParams.get('api')).toBe('1');
    expect(parsed.searchParams.get('origin')).toMatch(/^\d+\.\d+,\d+\.\d+$/);
    expect(parsed.searchParams.get('destination')).toMatch(/^\d+\.\d+,\d+\.\d+$/);
    expect(['walking', 'driving', 'transit']).toContain(parsed.searchParams.get('travelmode'));
  }

  // Test filtering on /ankara/rotalar/
  await page.getByRole('button', { name: /Müze \(/i }).click();
  await expect(page.getByRole('status')).toContainText(`${museumRouteCount} rota`);
  await page.getByRole('button', { name: 'Temizle' }).click();
  await expect(page.getByRole('status')).toContainText(`${routeCount} rota`);

  await assertWcagBothThemes(page);
  await guards.assertClean();

  // 2. Open the 12-stop route detail page: /ankara/rota/ankara-tam-gun-klasikleri/
  await page.getByRole('link', { name: 'Tam Gün Büyük Ankara Turu (12 Durak)' }).click();
  await page.waitForURL(/\/ankara\/rota\/ankara-tam-gun-klasikleri\//);
  await page.waitForLoadState('networkidle');

  await expect(
    page.getByRole('heading', { level: 1, name: 'Tam Gün Büyük Ankara Turu (12 Durak)' }),
  ).toBeVisible();
  await expect(page.locator('article > header').getByText('İlk Kez Gelenler')).toBeVisible();

  // Verify multi-leg split Bölüm 1 & Bölüm 2 with overlapping junction stop
  const leg1Link = page.getByRole('link', { name: /Bölüm 1 \(Durak 1–10\)/i });
  const leg2Link = page.getByRole('link', { name: /Bölüm 2 \(Durak 10–12\)/i });
  await expect(leg1Link).toBeVisible();
  await expect(leg2Link).toBeVisible();

  const leg1Url = new URL((await leg1Link.getAttribute('href')) ?? '');
  const leg2Url = new URL((await leg2Link.getAttribute('href')) ?? '');
  expect(leg1Url.searchParams.get('destination')).toBe(leg2Url.searchParams.get('origin'));
  expect(leg1Url.searchParams.get('waypoints')?.split('|')).toHaveLength(8);
  expect(leg2Url.searchParams.get('waypoints')?.split('|')).toHaveLength(1);

  // Verify 12 ordered stops & internal link to Anıtkabir
  await expect(page.locator('section[aria-labelledby="duraklar-baslik"] ol > li')).toHaveCount(12);
  await expect(page.getByRole('link', { name: 'Mekan Detayı' }).first()).toHaveAttribute(
    'href',
    /\/ankara\/mekan\/anitkabir\//,
  );

  // Share / copy link feedback
  await page.getByRole('button', { name: /Paylaş \/ Linki Kopyala/i }).click();
  await expect(page.getByRole('status')).toContainText(/Bağlantı|Paylaşıldı/);

  // Toggle pure local SVG QR Code
  const qrPanel = page.locator('#route-qr-panel');
  await expect(qrPanel).toBeHidden();
  await page.getByRole('button', { name: 'QR Kod', exact: true }).click();
  await expect(qrPanel).toBeVisible();
  const qrSvg = qrPanel.locator('svg[role="img"]');
  await expect(qrSvg).toBeVisible();
  await expect(qrSvg.locator('path')).toHaveAttribute('d', /^M\d+/);
  expect(externalRequests).toEqual([]);

  // Check WCAG & CSP with QR open in both light and dark modes
  await assertWcagBothThemes(page);

  // Verify @media print view keeps QR visible and hides .no-print navigation
  await page.getByRole('button', { name: 'QR Kodu Gizle' }).click();
  await expect(qrPanel).toBeHidden();
  await page.emulateMedia({ media: 'print' });
  await expect(qrPanel).toBeVisible();
  await expect(page.locator('header.no-print')).toBeHidden();
  await page.emulateMedia({ media: 'screen' });

  await guards.assertClean();

  // 3. Check <=10 stop route has single Google Maps button
  await page.goto('/ankara/rota/ankara-muze-rotasi/', { waitUntil: 'networkidle' });
  await expect(page.getByRole('link', { name: /Google Maps’te Rotayı Aç/i })).toBeVisible();
  await guards.assertClean();
});

test('Gezilecek Yerler, Günübirlik & Gizli Cevherler pages, filters, links, CSP & WCAG 2.2 AA', async ({
  page,
}) => {
  const guards = attachPageGuards(page);
  await guards.initCspListener();

  // 1. /ankara/gezilecek/
  await page.goto('/ankara/gezilecek/', { waitUntil: 'networkidle' });
  await expect(page.getByRole('heading', { level: 1, name: 'Gezilecek yerler' })).toBeVisible();
  await page.getByRole('button', { name: /Müze & Arkeoloji/i }).click();
  await expect(page.getByRole('heading', { name: 'Anadolu Medeniyetleri Müzesi' })).toBeVisible();
  await page.getByRole('button', { name: 'Ücretsiz', exact: true }).click();
  await expect(page.getByRole('status')).toBeVisible();

  await assertWcagBothThemes(page);
  await guards.assertClean();

  // 2. /ankara/gunubirlik/
  await page.goto('/ankara/gunubirlik/', { waitUntil: 'networkidle' });
  await expect(page.getByRole('heading', { level: 1, name: 'Günübirlik' })).toBeVisible();
  await expect(page.getByRole('status')).toContainText(`${ankaraDaytrips.length} kaçamak`);

  // Kamp kipi: yalnız kamp bilgisi olan kayıtlar, türe göre daraltılabilir
  const campCount = ankaraDaytrips.filter((t) => 'camp' in t).length;
  await page.getByRole('button', { name: /^Kamp \(/ }).click();
  await expect(page.getByRole('status')).toContainText(`${campCount} kamp yeri`);
  await page.getByRole('button', { name: /^Karavan \(/ }).click();
  await expect(
    page.getByRole('heading', { name: 'BAKAP (Ata Çiftliği) Karavan ve Çadır Kamp Alanı' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Tüm kaçamaklar' }).click();

  // Filter by Kış + ≤ 60 km
  const moreFilters = page.getByRole('button', { name: 'Filtreler', exact: true });
  if (await moreFilters.isVisible()) await moreFilters.click();
  await page.getByLabel('Mevsim', { exact: true }).selectOption('kis');
  await page.getByLabel('Mesafe', { exact: true }).selectOption('60');
  await expect(
    page.getByRole('heading', { name: 'Elmadağ Kayak Merkezi & Kargasekmez' }),
  ).toBeVisible();
  await expect(page.getByText('Ne yenir', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('Ne yapılır', { exact: true }).first()).toBeVisible();
  await expect(page.getByRole('link', { name: /Google’da Gör/i }).first()).toHaveAttribute(
    'href',
    /^https:\/\/www\.google\.com\/maps\//,
  );

  await assertWcagBothThemes(page);
  await guards.assertClean();

  // 3. /ankara/gizli-cevherler/
  await page.goto('/ankara/gizli-cevherler/', { waitUntil: 'networkidle' });
  await expect(page.getByRole('heading', { level: 1, name: 'Gizli cevherler' })).toBeVisible();
  await expect(page.getByRole('status').first()).toContainText(`${cityCounts.hiddenGems} kayıt`);

  await page.getByRole('button', { name: /Kahve & Çalışma/i }).click();
  await expect(page.getByRole('status')).toContainText(/\d+ kayıt/);

  await assertWcagBothThemes(page);
  await guards.assertClean();
});
