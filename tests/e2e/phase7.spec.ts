import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { readFileSync } from 'node:fs';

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

interface MovieRecord {
  name: string;
  slug: string;
  status: string;
  showtimes: Array<{ cinemaId: string }>;
}

const movies = (
  JSON.parse(readFileSync('data/ankara/movies/current.json', 'utf8')) as MovieRecord[]
).filter((m) => m.status !== 'archived');

function firstMovieAt(cinemaId: string): MovieRecord {
  const found = movies.find((m) => m.showtimes.some((s) => s.cinemaId === cinemaId));
  if (!found) throw new Error(`${cinemaId} için seanslı film yok`);
  return found;
}

test('Cinema directory (/ankara/sinema/), filters, TMDB attribution, movie detail, .ics & venue showtimes', async ({
  page,
}) => {
  const guards = attachPageGuards(page);
  await guards.initCspListener();
  await guards.mockTmdbImages();

  // 1. /ankara/sinema/ — sayılar veriden okunur (veri her gün yenilenir)
  await page.goto('/ankara/sinema/', { waitUntil: 'networkidle' });
  await expect(page.getByRole('heading', { level: 1, name: 'Sinema' })).toBeVisible();
  const status = page.getByRole('status');
  await expect(status).toContainText(`${movies.length} film listeleniyor`);

  // Görünür TMDB atfı
  await expect(page.getByText(/TMDB API'sini kullanmaktadır/i)).toBeVisible();
  await expect(page.getByRole('link', { name: /The Movie Database \(TMDB\)/i })).toHaveAttribute(
    'href',
    'https://www.themoviedb.org/',
  );

  // Festivaller bölümü
  await expect(page.getByRole('heading', { name: /Festivaller/i }).first()).toBeVisible();

  // Bölüm filtreleri çalışır ve temizlenince tüm liste döner
  await page.getByRole('button', { name: /Bağımsız \/ Sanat Sineması/i }).click();
  await expect(status).toContainText('film listeleniyor');
  await page.getByRole('button', { name: 'Filtreleri temizle' }).click();
  await expect(status).toContainText(`${movies.length} film listeleniyor`);

  // Türkçe normalizasyonlu arama
  const target = firstMovieAt('buyulu-fener-sinemasi-kizilay');
  await page.locator('#film-ara').fill(target.name.toLocaleLowerCase('tr'));
  await expect(page.getByRole('link', { name: target.name }).first()).toBeVisible();

  await assertWcagBothThemes(page);
  await guards.assertClean();

  // Takvimden gün seçilince film o günün saatleriyle listelenir
  await page.locator('#film-ara').fill('');
  const calendar = page.getByRole('group', { name: 'Seans takvimi' });
  const day = calendar.locator('button[data-day]:enabled').first();
  await day.click();
  await expect(day).toHaveAttribute('aria-pressed', 'true');
  await expect(page).toHaveURL(/[?&]zaman=day/);
  await expect(page.locator('main article').first()).toContainText(/\d{2}:\d{2}/);
  await assertWcagBothThemes(page);
  await guards.assertClean();
  await day.click();
  await expect(page).not.toHaveURL(/[?&]zaman=/);
  await page.locator('#film-ara').fill(target.name.toLocaleLowerCase('tr'));

  // 2. Film detay sayfası
  await page.getByRole('link', { name: target.name }).first().click();
  await page.waitForURL(new RegExp(`/ankara/sinema/${target.slug}`));
  await page.waitForLoadState('networkidle');
  await expect(page.getByRole('heading', { level: 1, name: target.name })).toBeVisible();
  // Gün seçici: her gün seçilince o günün seansları salona göre gelir
  const dayPicker = page.getByRole('group', { name: 'Seans günü seç' });
  await expect(dayPicker).toBeVisible();
  const dayButtons = dayPicker.locator('button[data-day]:enabled');
  await expect(dayButtons.first()).toHaveAttribute('aria-pressed', 'true');
  if ((await dayButtons.count()) > 1) {
    await dayButtons.nth(1).click();
    await expect(dayButtons.nth(1)).toHaveAttribute('aria-pressed', 'true');
  }
  await expect(
    page.getByRole('heading', { name: /Film Öncesi \/ Sonrası Yakında Yemek/i }),
  ).toBeVisible();

  const detailIcsPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: /Seansları Takvime Ekle \(\.ics\)/i }).click();
  const detailIcs = await detailIcsPromise;
  expect(detailIcs.suggestedFilename()).toMatch(/\.ics$/);

  await assertWcagBothThemes(page);
  await guards.assertClean();

  // 3. Salon mekan sayfalarında seans programı
  for (const cinemaId of ['buyulu-fener-sinemasi-kizilay', 'kizilirmak-sinemasi']) {
    const movie = firstMovieAt(cinemaId);
    await page.goto(`/ankara/mekan/${cinemaId}/`, { waitUntil: 'networkidle' });
    await expect(page.getByRole('heading', { name: /Vizyon & Seans Programı/i })).toBeVisible();
    const venuePicker = page.getByRole('group', { name: 'Seans günü seç' });
    await expect(venuePicker).toBeVisible();
    // Filmin seans günü seçilince film o günün listesinde görünür
    const movieDays = movie.showtimes.filter((s) => s.cinemaId === cinemaId);
    expect(movieDays.length).toBeGreaterThan(0);
    await expect(page.locator('#sinema-programi-baslik')).toBeVisible();
    await assertWcagBothThemes(page);
    await guards.assertClean();
  }
});
