import { readdirSync, readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

const ARCHIVE_DIR = 'data/ankara/events/archive';
const archiveCount = readdirSync(ARCHIVE_DIR).reduce(
  (n, f) => n + (JSON.parse(readFileSync(`${ARCHIVE_DIR}/${f}`, 'utf8')) as unknown[]).length,
  0,
);

const PAGES = [
  { url: '/ankara/etkinlik/', nav: 'Etkinlik sayfaları' },
  { url: '/ankara/sinema/', nav: 'Film sayfaları' },
  { url: '/ankara/gunubirlik/', nav: 'Günübirlik sayfaları' },
  { url: '/ankara/rotalar/', nav: 'Rota sayfaları' },
  { url: '/ankara/gizli-cevherler/', nav: 'Sayfalar' },
  { url: '/ankara/gezilecek/', nav: 'Sayfalar' },
  { url: '/ankara/aktivite/', nav: 'Sayfalar' },
  { url: '/ankara/etkinlik/arsiv/', nav: 'Arşiv sayfaları' },
];

for (const { url, nav } of PAGES) {
  test(`${url} sayfalanır, sayfa adreste saklanır, yatay taşma olmaz`, async ({ page }) => {
    test.skip(url.endsWith('/arsiv/') && archiveCount <= 12, 'Arşiv tek sayfa');
    await page.goto(url, { waitUntil: 'networkidle' });
    const pager = page.getByRole('navigation', { name: nav, exact: true });
    const first = await page.locator('main article').first().innerText();
    await pager.getByRole('button', { name: 'Sayfa 2', exact: true }).click();
    await expect(page).toHaveURL(/[?&]s=2(&|$)/);
    await expect(page.locator('main article').first()).not.toHaveText(first);

    await page.reload({ waitUntil: 'networkidle' });
    await expect(pager.locator('[aria-current="page"]')).toHaveText('2');
    for (let i = 0; i < 6; i += 1) {
      const next = pager.getByRole('button', { name: 'Sonraki sayfa' });
      if (await next.isDisabled()) break;
      await next.click();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
      const pagerOverflow = await pager.evaluate((el) => el.scrollWidth - el.clientWidth);
      expect(pagerOverflow).toBeLessThanOrEqual(0);
    }
  });
}

test('filtre değişince ilk sayfaya dönülür', async ({ page }) => {
  await page.goto('/ankara/rotalar/?s=2', { waitUntil: 'networkidle' });
  await page.locator('#rota-ara').fill('a');
  await expect(page).not.toHaveURL(/[?&]s=/);
});

test('günübirlik #bağlantısı ilk sayfada olmayan karta götürür', async ({ page }) => {
  await page.goto('/ankara/gunubirlik/?s=3', { waitUntil: 'networkidle' });
  const slug = await page.locator('main article[id]').first().getAttribute('id');
  await page.goto('about:blank');
  await page.goto(`/ankara/gunubirlik/#${slug}`, { waitUntil: 'networkidle' });
  await expect(page.locator(`article[id="${slug}"]`)).toBeInViewport();
});

const SECTION_PAGES = [
  {
    url: '/ankara/sinema/',
    nav: 'Salon sayfaları',
    item: 'section[aria-labelledby="salonlar-baslik"] li',
  },
  {
    url: '/ankara/gizli-cevherler/',
    nav: 'Günübirlik sayfaları',
    item: 'section[aria-labelledby="gizli-gunubirlik-baslik"] h3',
  },
  {
    url: '/ankara/mekan/cso-ada-ankara/',
    nav: 'Etkinlik sayfaları',
    item: 'section[aria-labelledby="etkinlik-programi-baslik"] li',
  },
];

for (const { url, nav, item } of SECTION_PAGES) {
  test(`${url} alt bölümü (${nav}) adrese dokunmadan sayfalanır`, async ({ page }) => {
    await page.goto(url, { waitUntil: 'networkidle' });
    const first = await page.locator(item).first().innerText();
    const pager = page.getByRole('navigation', { name: nav, exact: true });
    await pager.getByRole('button', { name: 'Sayfa 2', exact: true }).click();
    await expect(page.locator(item).first()).not.toHaveText(first);
    await expect(page).not.toHaveURL(/[?&]s=/);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
}
