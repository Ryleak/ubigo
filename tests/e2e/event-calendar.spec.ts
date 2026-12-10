import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';

const events = JSON.parse(readFileSync('data/ankara/events/current.json', 'utf8')) as {
  startsAt: string;
  allDay?: boolean;
}[];
const firstTimed = events.find((e) => !e.allDay);

test('Etkinlik takvimi kayar, gün seçer ve sürükleme tıklama sayılmaz', async ({
  page,
  isMobile,
}) => {
  if (!firstTimed) throw new Error('current.json içinde saatli etkinlik yok');
  await page.clock.setFixedTime(new Date(`${firstTimed.startsAt.slice(0, 10)}T08:00:00+03:00`));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/ankara/etkinlik/', { waitUntil: 'networkidle' });

  const calendar = page.getByRole('group', { name: 'Etkinlik takvimi' });
  const rail = calendar.locator('div:has(> [data-month])');
  const scrollLeft = () => rail.evaluate((el) => el.scrollLeft);
  await expect(calendar.locator('[data-day]').first()).toContainText('Bugün');
  const monthCount = await calendar.locator('[data-month]').count();

  if (!isMobile) {
    await calendar.getByRole('button', { name: 'Sonraki günler' }).click();
    await expect.poll(scrollLeft).toBeGreaterThan(200);
    const box = await rail.boundingBox();
    if (!box) throw new Error('takvim görünmüyor');
    const y = box.y + box.height / 2;
    const before = await scrollLeft();
    await page.mouse.move(box.x + 300, y);
    await page.mouse.down();
    await page.mouse.move(box.x + 500, y, { steps: 5 });
    await page.mouse.up();
    expect(await scrollLeft()).toBeLessThan(before);
    await expect(calendar.locator('[data-day][aria-pressed="true"]')).toHaveCount(0);
  }

  if (monthCount > 1) {
    await calendar
      .getByRole('button', { name: /ayına git$/ })
      .last()
      .click();
    await expect.poll(scrollLeft).toBeGreaterThan(200);
    await calendar
      .getByRole('button', { name: /ayına git$/ })
      .first()
      .click();
    await expect.poll(scrollLeft).toBeLessThan(50);
  }

  const day = calendar.locator('[data-day]:enabled').nth(1);
  const key = await day.getAttribute('data-day');
  const count = /, (\d+) etkinlik$/.exec((await day.textContent()) ?? '')?.[1];
  await day.click();
  await expect(day).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('status')).toContainText(`${count} etkinlik listeleniyor`);
  await expect(page).toHaveURL(new RegExp(`zaman=day%3A${key}`));
  await day.press('ArrowRight');
  await expect(day).not.toBeFocused();
  await day.click();
  await expect(day).toHaveAttribute('aria-pressed', 'false');
});

test('Etkinlik kartlarında satırlar kaymaz ve seçili gün karta yazılır', async ({ page }) => {
  if (!firstTimed) throw new Error('current.json içinde saatli etkinlik yok');
  await page.clock.setFixedTime(new Date(`${firstTimed.startsAt.slice(0, 10)}T08:00:00+03:00`));
  for (const width of [375, 768, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/ankara/etkinlik/', { waitUntil: 'networkidle' });
    const day = page.locator('[data-day]:enabled').nth(1);
    await day.click();
    await expect(day).toHaveAttribute('aria-pressed', 'true');
    const dayNum = String(Number(((await day.getAttribute('data-day')) ?? '').slice(8)));

    const cards = await page.locator('main article').evaluateAll((els) =>
      els.map((el) => {
        const top = el.getBoundingClientRect().top;
        return {
          row: Math.round(top + window.scrollY),
          day: el.querySelector('span')?.textContent ?? '',
          parts: [...el.children].map((c) => Math.round(c.getBoundingClientRect().top - top)),
          overflow: el.scrollWidth > el.clientWidth + 1,
        };
      }),
    );
    expect(cards.length).toBeGreaterThan(0);
    for (const c of cards) {
      expect(c.day).toBe(dayNum);
      expect(c.overflow).toBe(false);
      expect(c.parts).toEqual(cards.find((x) => x.row === c.row)?.parts);
    }
    const pageOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(pageOverflow).toBe(false);
  }
});
