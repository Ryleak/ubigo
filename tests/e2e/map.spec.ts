import { expect, test, type Page } from '@playwright/test';

const PAGES = [
  { name: 'yemek', path: '/ankara/yemek/?gorunum=harita' },
  { name: 'keşfet', path: '/ankara/kesfet/?gorunum=harita' },
  { name: 'etkinlik', path: '/ankara/etkinlik/?gorunum=harita' },
  { name: 'aktivite', path: '/ankara/aktivite/?gorunum=harita' },
  { name: 'gezilecek', path: '/ankara/gezilecek/?gorunum=harita' },
  { name: 'gizli cevherler', path: '/ankara/gizli-cevherler/?gorunum=harita' },
  { name: 'günübirlik', path: '/ankara/gunubirlik/?gorunum=harita' },
  { name: 'rehber', path: '/ankara/rehber/en-iyi-burgerciler/?gorunum=harita' },
  { name: 'rota', path: '/ankara/rota/ankara-tam-gun-klasikleri/' },
];

test.beforeEach(async ({ page }) => {
  await page.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({
      json: { version: 8, sources: {}, layers: [] },
      headers: { 'access-control-allow-origin': '*' },
    }),
  );
});

/** Simge, ad, harita düğmesi ve kart kutularından birbirine binenler ile kenardan taşanlar. */
async function collisions(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const frame = document.querySelector('.maplibregl-map')?.getBoundingClientRect();
    if (!frame) return ['harita yok'];
    const boxes = [
      ...document.querySelectorAll(
        '[data-map-pin] > span:not(.hidden), .maplibregl-ctrl, [data-map-card]',
      ),
    ].map((el) => ({
      name: el.textContent?.trim() || el.className.toString().slice(0, 40),
      isLabel: el.classList.contains('map-label'),
      r: el.getBoundingClientRect(),
    }));
    const found: string[] = [];
    for (const [i, a] of boxes.entries()) {
      if (a.isLabel && (a.r.left < frame.left - 1 || a.r.right > frame.right + 1)) {
        found.push(`taşıyor: ${a.name}`);
      }
      for (const b of boxes.slice(i + 1)) {
        const x = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
        const y = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
        if (x > 1 && y > 1) found.push(`${a.name} × ${b.name}`);
      }
    }
    return found;
  });
}

const labels = (page: Page) => page.locator('[data-map-pin] .map-label').count();

async function zoom(page: Page, name: 'Yakınlaştır' | 'Uzaklaştır') {
  // Olay doğrudan verilir: dar ekranda sabit alt menü düğmenin üstüne gelebilir.
  await page.getByRole('button', { name, exact: true }).dispatchEvent('click');
  await page.waitForTimeout(700);
}

// Her genişlik yalnız kendi cihaz profilinde koşar; ikisini çaprazlamak CI süresini ikiye katlıyordu.
for (const viewport of [
  { width: 375, height: 812, project: 'mobile-chromium' },
  { width: 1280, height: 900, project: 'desktop-chromium' },
]) {
  for (const { name, path } of PAGES) {
    test(`${name} haritası ${viewport.width} px: hiçbir şey üst üste binmez, uzakta yazı kalmaz`, async ({
      page,
    }, testInfo) => {
      test.skip(testInfo.project.name !== viewport.project, 'bu genişlik öteki profilde koşuyor');
      test.slow();
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await page.goto(path, { waitUntil: 'networkidle' });
      const region = page.getByRole('region', { name: 'Etkileşimli Ankara mekan haritası' });
      if (name === 'rota') {
        await page.getByRole('button', { name: 'Durakları haritada gör' }).click();
      }
      await region.scrollIntoViewIfNeeded();
      await expect(page.locator('[data-map-pin]').first()).toBeVisible();
      await page.waitForTimeout(500);

      expect(await labels(page)).toBeGreaterThan(0);
      expect(await collisions(page)).toEqual([]);

      for (let i = 0; i < 4; i += 1) {
        await zoom(page, 'Yakınlaştır');
        expect(await collisions(page)).toEqual([]);
      }
      for (let i = 0; i < 8; i += 1) {
        await zoom(page, 'Uzaklaştır');
        expect(await collisions(page)).toEqual([]);
      }
      // Uzakta yalnız noktalar kalır
      expect(await page.locator('[data-map-pin]').count()).toBe(0);

      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
      ).toBeLessThanOrEqual(0);
    });
  }
}

test('yakınlaştıkça adlar tıklamadan açılır, seçilen yerin kartı adların üstüne binmez', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/ankara/yemek/?gorunum=harita', { waitUntil: 'networkidle' });
  await expect(page.locator('[data-map-pin]').first()).toBeVisible();
  for (let i = 0; i < 5; i += 1) await zoom(page, 'Uzaklaştır');
  expect(await labels(page)).toBe(0);
  for (let i = 0; i < 5; i += 1) await zoom(page, 'Yakınlaştır');
  expect(await labels(page)).toBeGreaterThan(0);

  await page.locator('[data-map-pin]').first().dispatchEvent('click');
  await expect(page.getByRole('link', { name: 'Mekan Detayı' })).toBeVisible();
  await expect(page.getByRole('link', { name: /Google’da Aç/ })).toHaveAttribute(
    'href',
    /^https:\/\/www\.google\.com\/maps\/search\//,
  );
  await page.waitForTimeout(900);
  expect(await collisions(page)).toEqual([]);
});

test('etkinlik kartı o yerdeki etkinliklere götürür', async ({ page }) => {
  await page.goto('/ankara/etkinlik/', { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Harita', exact: true }).click();
  await expect(page).toHaveURL(/gorunum=harita/);
  await page.locator('[data-map-pin]').first().dispatchEvent('click');
  const link = page.locator('[data-map-card] li a').first();
  await expect(link).toHaveAttribute('href', /\/ankara\/etkinlik\/[^/]+\/$/);
});
