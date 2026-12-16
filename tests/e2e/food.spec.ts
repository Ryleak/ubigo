import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function assertAccessible(page: import('@playwright/test').Page) {
  await page.waitForTimeout(250);
  const { violations } = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  // Harita işaretçilerinin yeri coğrafyaya bağlıdır (WCAG 2.5.8 istisnası).
  expect(
    violations.filter(
      (v) => v.id !== 'target-size' || v.nodes.some((n) => !n.html.includes('data-map-')),
    ),
  ).toEqual([]);
}

test.beforeEach(async ({ page }) => {
  await page.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({
      json: { version: 8, sources: {}, layers: [] },
      headers: { 'access-control-allow-origin': '*' },
    }),
  );
  await page.addInitScript(() => {
    const list: string[] = [];
    (window as unknown as { __csp: string[] }).__csp = list;
    window.addEventListener('securitypolicyviolation', (e) => list.push(e.violatedDirective));
  });
});

test('yemek sayfası: tür, konum ve haritadan seçim', async ({ page, context }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));

  await page.goto('/ankara/', { waitUntil: 'networkidle' });
  await page
    .getByRole('navigation', { name: 'Arama kısayolları' })
    .getByRole('link', { name: 'Yemek' })
    .click();
  await expect(page).toHaveURL(/\/ankara\/yemek\/$/);
  await page.waitForLoadState('networkidle');
  const count = page.getByRole('status').locator('strong');
  const total = Number(await count.textContent());
  expect(total).toBeGreaterThan(50);

  // Yemek türleri birlikte seçilir ve adreste kalır
  const kebap = page.getByRole('button', { name: /^Kebap/ });
  await kebap.click();
  await expect.poll(async () => Number(await count.textContent())).toBeLessThan(total);
  const onlyKebap = Number(await count.textContent());
  await page.getByRole('button', { name: /^Burger/ }).click();
  await expect.poll(async () => Number(await count.textContent())).toBeGreaterThan(onlyKebap);
  await expect(page).toHaveURL(/mutfak=kebap%2Cburger/);
  await page.reload({ waitUntil: 'networkidle' });
  await expect(kebap).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Filtreleri temizle' }).click();
  await assertAccessible(page);

  // Yakınımdakiler: en yakından uzağa, konum adrese yazılmaz
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 39.9208, longitude: 32.8541 });
  await page.getByRole('button', { name: 'Yakınımdakiler' }).click();
  await expect(page.getByRole('status')).toContainText('en yakından uzağa');
  expect(page.url()).not.toContain('39.9');

  // Haritadan seçme; boş noktaya dokunabilmek için iğnesi az olan liste açılır
  await page.getByRole('button', { name: 'Önerilenler', exact: true }).click();
  await page.getByRole('button', { name: 'Harita', exact: true }).click();
  const map = page.getByRole('region', { name: 'Etkileşimli Ankara mekan haritası' });
  await expect(map.locator('[data-map-pin]').first()).toBeVisible();
  await expect(page.getByRole('status')).toContainText('haritada görünen alanda');
  await map.locator('[data-map-pin]').first().dispatchEvent('click');
  await expect(map.getByRole('link', { name: 'Mekan Detayı' })).toBeVisible();
  await assertAccessible(page);
  await map.getByRole('button', { name: 'Seçili yeri kapat' }).click();

  const box = await map.locator('canvas').boundingBox();
  if (!box) throw new Error('harita görünmüyor');
  // Dokunulan yerde mekan varsa kartı açılır; boş yer bulunana dek sol kenar boyunca denenir.
  const status = page.getByRole('status');
  for (let part = 0.3; part < 0.9; part += 0.1) {
    await page.mouse.click(box.x + 12, box.y + box.height * part);
    await page.waitForTimeout(300);
    if ((await status.textContent())?.includes('Haritadaki nokta')) break;
    const close = map.getByRole('button', { name: 'Seçili yeri kapat' });
    if (await close.isVisible()) await close.click();
  }
  await expect(status).toContainText('Haritadaki nokta');

  await page.getByRole('button', { name: /^(Açık|Koyu) tema$/ }).click();
  await assertAccessible(page);

  expect(errors).toEqual([]);
  expect(await page.evaluate(() => (window as unknown as { __csp: string[] }).__csp)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(
    false,
  );
});

test('sayfa tüm yerlerle açılır, Önerilenler elle seçilenleri gösterir', async ({ page }) => {
  await page.goto('/ankara/yemek/?semt=kizilay', { waitUntil: 'networkidle' });
  const count = page.getByRole('status').locator('strong');
  const all = page.getByRole('button', { name: 'Tüm yerler' });
  await expect(all).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('status')).not.toContainText('yükleniyor');
  const total = Number(await count.textContent());
  const first = page.locator('main ul h3, main ul h2').first();
  const firstName = await first.textContent();
  await page.getByRole('button', { name: 'Önerilenler', exact: true }).click();
  await expect.poll(async () => Number(await count.textContent())).toBeLessThan(total);
  // Tüm yerlerde de önerilenler üstte durur
  await expect(first).toHaveText(firstName ?? '');
  await expect(page.getByText('Elle seçtiğimiz, adı ve adresi')).toBeVisible();
  await expect(page).toHaveURL(/semt=kizilay.*liste=onerilen/);
  await page.reload({ waitUntil: 'networkidle' });
  await expect(all).toHaveAttribute('aria-pressed', 'false');
});

test('etkinlikte birden çok tür birlikte seçilir', async ({ page }) => {
  await page.goto('/ankara/etkinlik/', { waitUntil: 'networkidle' });
  const rail = page.getByRole('group', { name: 'Etkinlik türü' });
  const chips = rail.getByRole('button');
  const count = page.getByRole('status').locator('strong');
  await chips.nth(1).click();
  const one = Number(await count.textContent());
  await chips.nth(2).click();
  await expect.poll(async () => Number(await count.textContent())).toBeGreaterThan(one);
  await expect(page).toHaveURL(/tur=[a-z-]+%2C[a-z-]+/);
  await rail.getByRole('button', { name: 'Tüm türler' }).click();
  await expect(page).not.toHaveURL(/tur=/);
});

test('"en iyi" listesi yemek sayfasından açılır, telefonda taşmaz', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/ankara/yemek/', { waitUntil: 'networkidle' });
  const lists = page.getByRole('navigation', { name: 'Ankara’nın en iyileri' });
  await lists.getByRole('link', { name: 'Burger' }).click();
  await expect(page).toHaveURL(/\/rehber\/en-iyi-burgerciler\/$/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('burgerci');
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);
});

test('kahve sekmesi: kahveciler, kahve türleri ve kendi "en iyi" listeleri', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/ankara/yemek/?semt=tunali-kavaklidere', { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Kahve', exact: true }).click();
  const status = page.getByRole('status');
  await expect(status).toContainText('kahveci ve kafe');
  // Semt seçimi sekme değişince korunur
  await expect(page).toHaveURL(/tur=kahve&semt=tunali-kavaklidere/);
  const count = status.locator('strong');
  const all = Number(await count.textContent());
  expect(all).toBeGreaterThan(5);
  await page.getByRole('button', { name: /^Nitelikli kahve/ }).click();
  await expect.poll(async () => Number(await count.textContent())).toBeLessThan(all);
  await expect(page).toHaveURL(/mutfak=nitelikli/);
  await page.reload({ waitUntil: 'networkidle' });
  await expect(page.getByRole('button', { name: /^Nitelikli kahve/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await assertAccessible(page);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);
  const lists = page.getByRole('navigation', { name: 'Ankara’nın en iyileri' });
  await expect(lists.getByRole('link', { name: 'Burger' })).toHaveCount(0);
  await lists.getByRole('link', { name: 'Kahveci' }).click();
  await expect(page).toHaveURL(/\/rehber\/en-iyi-kahveciler\/$/);
  await page
    .getByRole('link', { name: /Bu türdeki bütün yerler/ })
    .first()
    .click();
  await expect(page).toHaveURL(/tur=kahve&mutfak=nitelikli/);
});
