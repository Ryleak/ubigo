import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

// Sahte surum.json yanıtı service worker'a takılmasın
test.use({ serviceWorkers: 'block' });

interface Ev {
  name: string;
  allDay?: boolean;
  sessions: { startsAt: string; endsAt?: string }[];
}
const events = JSON.parse(
  readFileSync(new URL('../../data/ankara/events/current.json', import.meta.url), 'utf8'),
) as Ev[];

// Adı tekil, tek seanslı, saatli ve en yakın tarihli etkinlik
const target = events
  .flatMap((e) => {
    const session = e.sessions[0];
    if (!session || e.allDay || e.sessions.length !== 1) return [];
    if (events.filter((x) => x.name === e.name).length !== 1) return [];
    const start = Date.parse(session.startsAt);
    const end = Date.parse(session.endsAt ?? session.startsAt);
    return end - start < 6 * 3_600_000 ? [{ name: e.name, start }] : [];
  })
  .sort((a, b) => a.start - b.start)[0];

test('saati gelen etkinlik sayfa açıkken listeden düşer', async ({ page }) => {
  if (!target) return test.skip();
  const { start } = target;
  await page.clock.install({ time: start - 90_000 });
  await page.goto('/ankara/etkinlik/');
  // O gün kart çoksa hedef ikinci sayfaya düşebilir
  await page.locator('#etkinlik-ara').fill(target.name);
  const card = page.getByRole('heading', { name: target.name, exact: true });
  await expect(card).toHaveCount(1);
  await page.clock.runFor(150_000);
  await expect(card).toHaveCount(0);

  // Ana sayfa: düşen etkinliğin yerine sıradaki gelir, liste boş kalmaz
  await page.clock.setSystemTime(start - 90_000);
  await page.goto('/ankara/');
  // Aynı saatte çok etkinlik olabilir: ad yerine ilk sıradakine bakılır
  const rows = page.locator('[data-event]:visible');
  const count = await rows.count();
  const first = await rows.first().innerText();
  await page.clock.runFor(150_000);
  await expect(rows.first()).not.toHaveText(first, { useInnerText: true });
  await expect(rows).toHaveCount(count);
});

test('yeni sürüm yayınlanınca sayfa bir kez kendini yeniler', async ({ page }) => {
  let loads = 0;
  page.on('load', () => (loads += 1));
  await page.route('**/surum.json', (r) => r.fulfill({ json: { build: 'yeni-surum' } }));
  await page.clock.install();
  await page.goto('/ankara/etkinlik/');
  expect(loads).toBe(1);
  await page.clock.runFor(6 * 60_000);
  await expect.poll(() => loads).toBe(2);
  await page.clock.runFor(12 * 60_000);
  expect(loads).toBe(2);
});
