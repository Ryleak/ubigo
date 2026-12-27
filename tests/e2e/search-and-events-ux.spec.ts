import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

test('ana sayfa anlık birleşik arama: worksop ve calisma cafe sonuç getirir', async ({ page }) => {
  await page.goto('/ankara/', { waitUntil: 'networkidle' });

  const input = page.locator('#ana-mekan-ara');
  await input.click();
  await input.fill('worksop');
  const panel = page.getByRole('region', { name: 'Hızlı arama sonuçları' });
  await expect(panel).toBeVisible();
  await expect(panel).toContainText('Etkinlik & Atölyeler');

  await input.fill('calisma cafe');
  await expect(panel).toContainText('Mekanlar & Kafeler');
  await expect(panel).toContainText(/çalışma|çalışılacak/i);

  await input.fill('yarın brunc istiyorum');
  await expect(panel).toContainText('Yarın için sonuçlar');
  await expect(panel).toContainText('Mekanlar & Kafeler');
  await expect(panel).toContainText(/kahvaltı|brunch/i);

  const axe = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  expect(axe.violations).toEqual([]);
});

test('etkinliklerde bugün saatli etkinlikler önce gelir ve çoklu seans saati görünür', async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date('2026-12-26T10:00:00+03:00'));
  await page.goto('/ankara/etkinlik/?zaman=today', { waitUntil: 'networkidle' });

  // İlk kart saatli olmalı (gün boyu sergiler saatli etkinliklerin arkasına düşer)
  const firstCard = page.locator('main article').first();
  await expect(firstCard).toBeVisible();
  await expect(firstCard.locator('p').first()).toContainText(/\d{2}:\d{2}/);

  // "worksop" yazım hatası atölyeleri bulmalı
  await page.locator('#etkinlik-ara').fill('worksop');
  await expect(page.getByRole('status')).toContainText(/[1-9]\d* etkinlik listeleniyor/);
});

test('keşfet ve aktiviteler: çalışma kafesi alt çipleri ve çapraz workshop yönlendirmesi', async ({
  page,
}) => {
  await page.goto('/ankara/kesfet/?q=worksop', { waitUntil: 'networkidle' });
  const crossBanner = page.getByRole('complementary', { name: 'İlgili etkinlik ve rehberler' });
  await expect(crossBanner).toBeVisible();
  await expect(crossBanner).toContainText(/Etkinlik & Atölyelerde \d+ sonuç/);

  await page.goto('/ankara/kesfet/?kategori=kahve', { waitUntil: 'networkidle' });
  await expect(page.getByRole('button', { name: 'Sessiz çalışma' })).toBeVisible();

  await page.goto('/ankara/aktivite/', { waitUntil: 'networkidle' });
  await expect(page.getByRole('link', { name: 'Atölyeleri gör' })).toHaveAttribute(
    'href',
    /\/ankara\/etkinlik\/\?tur=atolye$/,
  );
});
