import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { readFileSync } from 'node:fs';

const cityCounts = (
  JSON.parse(readFileSync('data/ankara/meta.json', 'utf8')) as { counts: Record<string, number> }
).counts;

interface E2eEvent {
  name: string;
  slug: string;
  startsAt: string;
  allDay?: boolean;
  status: string;
  sessions: { startsAt: string }[];
  tickets: { provider: string }[];
  venue: { placeId?: string };
}

// Canlı veri her gün değişir: sınanacak kayıtlar ada göre değil, özelliğe göre veriden seçilir.
const events = JSON.parse(readFileSync('data/ankara/events/current.json', 'utf8')) as E2eEvent[];
const timed = events.filter((e) => e.status === 'active' && !e.allDay);
const uniqueName = (e: E2eEvent) => events.filter((x) => x.name.includes(e.name)).length === 1;
const dayOf = (iso: string) => iso.slice(0, 10);
const multiTicket = timed.find(
  (e) => uniqueName(e) && new Set(e.tickets.map((t) => t.provider)).size > 1,
);
const evening = timed.find(
  (e) => uniqueName(e) && e.startsAt.endsWith('+03:00') && Number(e.startsAt.slice(11, 13)) >= 19,
);
const weekend = timed.find(
  (e) => uniqueName(e) && [0, 6].includes(new Date(`${dayOf(e.startsAt)}T12:00:00Z`).getUTCDay()),
);
const multiSession = timed.find((e) => uniqueName(e) && e.sessions.length > 2);
const atCso = timed.find(
  (e) => e.venue.placeId === 'cso-ada-ankara' && Date.parse(e.startsAt) > Date.now(),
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
  test.setTimeout(90_000);
  // Verideki her kayıt gelecekte kalsın diye veriden önceki sabit bir saat kullanılır.
  await page.clock.setFixedTime(new Date('2026-12-08T12:00:00+03:00'));
  const guards = attachPageGuards(page);
  await guards.initCspListener();

  // 1. /ankara/etkinlik/
  await page.goto('/ankara/etkinlik/', { waitUntil: 'networkidle' });
  await expect(page.getByRole('heading', { level: 1, name: 'Etkinlikler' })).toBeVisible();
  // Her gün ayrı kart olduğundan liste, etkinlik sayısından uzundur
  await expect(page.getByRole('status')).toContainText(/[1-9]\d* etkinlik listeleniyor/);

  // İki biletçide satılan etkinlik: gününde tek kart, kartta tek bilet; hepsi ayrıntı sayfasında
  if (multiTicket) {
    await page.locator('#etkinlik-ara').fill(multiTicket.name);
    const card = page.locator('article', { hasText: multiTicket.name }).first();
    await expect(card.getByRole('link', { name: '↗' })).toHaveCount(1);
    await card.getByRole('link', { name: multiTicket.name }).click();
    await page.waitForURL(new RegExp(`/ankara/etkinlik/${multiTicket.slug}`));
    for (const provider of new Set(multiTicket.tickets.map((t) => t.provider))) {
      await expect(
        page.getByRole('link', { name: new RegExp(provider, 'i') }).first(),
      ).toBeVisible();
    }
    await page.goto('/ankara/etkinlik/', { waitUntil: 'networkidle' });
  }

  // Verify Tier 3 deep links exist and use official search URLs
  await expect(page.getByRole('link', { name: /Biletix Ankara’da Ara/i })).toHaveAttribute(
    'href',
    /^https:\/\/www\.biletix\.com\/search\/ANKARA\/tr/,
  );
  await expect(page.getByRole('link', { name: /Passo Ankara’da Ara/i })).toHaveAttribute(
    'href',
    /^https:\/\/www\.passo\.com\.tr\/tr\/etkinlikler/,
  );

  // Zaman filtreleri: saat, seçilen etkinliğin gününe alınır
  for (const [target, filter] of [
    [evening, 'Bu akşam (18:00+)'],
    [weekend, 'Bu hafta sonu'],
  ] as const) {
    if (!target) continue;
    await page.clock.setFixedTime(new Date(`${dayOf(target.startsAt)}T08:00:00+03:00`));
    await page.goto('/ankara/etkinlik/', { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: filter }).click();
    await page.locator('#etkinlik-ara').fill(target.name);
    await expect(page.getByRole('heading', { name: target.name }).first()).toBeVisible();
  }
  // Afiş o günün etkinliklerinden üretilir: etkinliği olan bir güne alınır
  const firstTimed = timed[0];
  if (!firstTimed) throw new Error('current.json içinde saatli etkinlik yok');
  await page.clock.setFixedTime(new Date(`${dayOf(firstTimed.startsAt)}T08:00:00+03:00`));
  await page.goto('/ankara/etkinlik/', { waitUntil: 'networkidle' });

  // Test .ics download
  const icsDownloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: '.ics Takvim' }).first().click();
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

  // 2. Çok seanslı etkinliğin ayrıntı sayfası
  const detail = multiSession ?? firstTimed;
  await page.goto(`/ankara/etkinlik/${detail.slug}/`, { waitUntil: 'networkidle' });
  await expect(page.getByRole('heading', { level: 1, name: detail.name })).toBeVisible();
  if (multiSession) {
    await expect(page.getByText(`${multiSession.sessions.length} seans`).first()).toBeVisible();
  }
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
  if (atCso) {
    await expect(page.getByRole('heading', { name: atCso.name }).first()).toBeVisible();
  }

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
