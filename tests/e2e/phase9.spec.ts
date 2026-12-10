import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { readFileSync } from 'node:fs';

const firstEventSlug = (
  JSON.parse(readFileSync('data/ankara/events/current.json', 'utf8')) as { slug: string }[]
)[0]?.slug;

const firstMovieSlug = (
  JSON.parse(readFileSync('data/ankara/movies/current.json', 'utf8')) as Array<{ slug: string }>
)[0]?.slug;

const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
);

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
    mockTmdbImages: async () => {
      await page.route('https://image.tmdb.org/**', (route) =>
        route.fulfill({ status: 200, contentType: 'image/png', body: TINY_PNG }),
      );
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

test('PWA manifest, Service Worker offline fallback, sitemap, RSS/Atom, JSON-LD, OG PNGs & WCAG 2.2 AA', async ({
  page,
  context,
  request,
}) => {
  const guards = attachPageGuards(page);
  await guards.initCspListener();
  await guards.mockTmdbImages();

  // 1. Validate Web App Manifest & all referenced icons
  const manifestRes = await request.get('/manifest.webmanifest');
  expect(manifestRes.status()).toBe(200);
  const manifest = (await manifestRes.json()) as {
    name: string;
    short_name: string;
    display: string;
    start_url: string;
    icons: Array<{ src: string; purpose?: string; type: string }>;
  };
  expect(manifest.short_name).toBe('Ubigo');
  expect(manifest.display).toBe('standalone');
  expect(manifest.start_url).toBe('/ankara/');
  expect(manifest.icons.some((i) => i.purpose === 'maskable' && i.type === 'image/png')).toBe(true);
  expect(manifest.icons.some((i) => i.purpose === 'maskable' && i.type === 'image/svg+xml')).toBe(
    true,
  );

  for (const icon of manifest.icons) {
    const iconRes = await request.get(icon.src);
    expect(iconRes.status()).toBe(200);
    expect((await iconRes.body()).byteLength).toBeGreaterThan(100);
  }
  const appleIconRes = await request.get('/icons/apple-touch-icon.png');
  expect(appleIconRes.status()).toBe(200);

  // 2. Validate robots.txt, sitemap-index.xml, sitemap.xml, rss.xml, atom.xml
  const robotsRes = await request.get('/robots.txt');
  expect(robotsRes.status()).toBe(200);
  const robotsTxt = await robotsRes.text();
  expect(robotsTxt).toContain('User-agent: *');
  expect(robotsTxt).toContain('sitemap-index.xml');

  const smIndexRes = await request.get('/sitemap-index.xml');
  expect(smIndexRes.status()).toBe(200);
  expect(await smIndexRes.text()).toContain('sitemap.xml');

  const sitemapRes = await request.get('/sitemap.xml');
  expect(sitemapRes.status()).toBe(200);
  const sitemapXml = await sitemapRes.text();
  expect(sitemapXml).toContain('/ankara/kesfet/</loc>');
  expect(sitemapXml).toContain('/ankara/mekan/anitkabir/</loc>');
  expect(sitemapXml).not.toContain('/ankara/cevrimdisi/');

  const rssRes = await request.get('/rss.xml');
  expect(rssRes.status()).toBe(200);
  const rssXml = await rssRes.text();
  expect(rssXml).toContain('<rss version="2.0"');
  expect(rssXml).toContain('[Etkinlik');

  const atomRes = await request.get('/atom.xml');
  expect(atomRes.status()).toBe(200);
  const atomXml = await atomRes.text();
  expect(atomXml).toContain('<feed xmlns="http://www.w3.org/2005/Atom"');
  expect(atomXml).toContain('<entry>');

  // 3. Validate JSON-LD, canonical & build-time OG PNGs across entity types
  const seoChecks = [
    { url: '/ankara/', expectedType: 'WebSite' },
    { url: '/ankara/mekan/ayranci-tas-firin-pide-lahmacun/', expectedType: 'Restaurant' },
    { url: `/ankara/etkinlik/${firstEventSlug}/`, expectedType: 'Event' },
    { url: '/ankara/rota/anitkabir-cumhuriyet-rotasi/', expectedType: 'TouristTrip' },
    { url: `/ankara/sinema/${firstMovieSlug}/`, expectedType: 'Movie' },
  ];

  for (const item of seoChecks) {
    await page.goto(item.url, { waitUntil: 'networkidle' });
    const ogTitle = await page.locator('meta[property="og:title"]').getAttribute('content');
    const ogDesc = await page.locator('meta[property="og:description"]').getAttribute('content');
    const ogImage = await page.locator('meta[property="og:image"]').getAttribute('content');
    const canonical = await page.locator('link[rel="canonical"]').getAttribute('href');

    expect(ogTitle).toBeTruthy();
    expect(ogDesc).toBeTruthy();
    expect(ogImage).toMatch(/^https?:\/\/.+\/og\/.+\.png$/);
    expect(canonical).toContain(item.url);

    const ogPath = new URL(ogImage ?? '').pathname;
    const ogRes = await request.get(ogPath);
    expect(ogRes.status()).toBe(200);
    expect(ogRes.headers()['content-type']).toContain('image/png');
    const ogBytes = await ogRes.body();
    expect(ogBytes.subarray(0, 4).toString('hex')).toBe('89504e47');

    const jsonLdRaw = await page.locator('script[type="application/ld+json"]').textContent();
    expect(jsonLdRaw).toBeTruthy();
    // Detay sayfaları dizi basar: önce kayıt, sonra sayfa yolu (BreadcrumbList)
    const [parsedLd] = [JSON.parse(jsonLdRaw ?? '{}')].flat() as Array<{ '@type'?: string }>;
    expect(parsedLd?.['@type']).toBe(item.expectedType);
  }

  // 4. Verify Service Worker registration, activation & offline fallback
  await page.goto('/ankara/', { waitUntil: 'networkidle' });
  const swReady = await page.evaluate(async () => {
    if (!('serviceWorker' in navigator)) return false;
    const reg = await navigator.serviceWorker.ready;
    return Boolean(reg.active);
  });
  expect(swReady).toBe(true);

  await page.reload({ waitUntil: 'networkidle' });
  const hasController = await page.evaluate(() => Boolean(navigator.serviceWorker.controller));
  expect(hasController).toBe(true);

  await guards.assertClean();

  // Go offline: cached /ankara/ must work, uncached route must render custom offline fallback
  await context.setOffline(true);
  await page.goto('/ankara/', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { name: 'Yaklaşan etkinlikler' })).toBeVisible();

  await page.goto('/ankara/mekan/cici-piknik-kizilay/', { waitUntil: 'domcontentloaded' });
  await expect(
    page.getByRole('heading', { level: 1, name: /İnternet bağlantısı şu an yok/i }),
  ).toBeVisible();
  await assertWcagBothThemes(page);
  await guards.assertClean();

  await context.setOffline(false);

  // Verify standalone offline page route directly
  await page.goto('/ankara/cevrimdisi/', { waitUntil: 'networkidle' });
  await expect(
    page.getByRole('heading', { level: 1, name: /İnternet bağlantısı şu an yok/i }),
  ).toBeVisible();
  await assertWcagBothThemes(page);
  await guards.assertClean();
});

test('Low-end device (4x CPU throttling) interactivity & budget check on Explore & Plan Yap', async ({
  page,
}) => {
  const guards = attachPageGuards(page);
  await guards.initCspListener();

  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });

  try {
    // Explore filtering under 4x CPU throttling
    await page.goto('/ankara/kesfet/', { waitUntil: 'networkidle' });
    await page.waitForFunction(() => document.querySelectorAll('astro-island[ssr]').length === 0);
    const searchStart = Date.now();
    await page.locator('#mekan-ara').fill('pide');
    await expect(page.getByText('Ayrancı Taş Fırın Pide & Lahmacun')).toBeVisible();
    expect(Date.now() - searchStart).toBeLessThan(1500);
    await guards.assertClean();

    // Plan Yap 5-step generation under 4x CPU throttling
    await page.goto('/ankara/plan/', { waitUntil: 'networkidle' });
    await page.waitForFunction(() => document.querySelectorAll('astro-island[ssr]').length === 0);
    await page.getByRole('button', { name: /Date \/ İlk Buluşma/i }).click();
    await page.getByRole('button', { name: 'Bu Akşam', exact: true }).click();
    await page.getByRole('button', { name: /₺₺.*Orta/i }).click();
    await page.locator('#plan-semt-select').selectOption('kizilay');
    await page
      .getByRole('button', { name: /^Etkinlik/i })
      .first()
      .click();
    const planStart = Date.now();
    await page.getByRole('button', { name: 'Planı Oluştur' }).click();
    await expect(page.locator('ol[aria-label="Zaman çizelgeli plan durakları"] > li')).toHaveCount(
      3,
    );
    expect(Date.now() - planStart).toBeLessThan(2000);
    await guards.assertClean();
  } finally {
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  }
});
