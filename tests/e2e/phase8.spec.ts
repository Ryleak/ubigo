import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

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
  await page.evaluate(() => window.scrollTo(0, 0));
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

test('Plan Yap Wizard (/ankara/plan/), 5 steps, swap, share URL roundtrip, XSS URL rejection, shortlist voting, .ics, CSP & WCAG 2.2 AA', async ({
  page,
}) => {
  const guards = attachPageGuards(page);
  await guards.initCspListener();

  // 1. Entry from /ankara/ via the menu
  await page.goto('/ankara/', { waitUntil: 'networkidle' });
  const planCta = page
    .getByRole('link', { name: /^Plan( yap)?$/i })
    .locator('visible=true')
    .first();
  await expect(planCta).toBeVisible();
  await planCta.click();
  await page.waitForURL(/\/ankara\/plan\//);
  await page.waitForLoadState('networkidle');

  await expect(page.getByRole('heading', { level: 1, name: 'Plan yap' })).toBeVisible();

  // 2. Execute 5-step DoD flow: Date / İlk Buluşma -> Bu Akşam -> ₺₺ Orta -> Kızılay -> Etkinlik
  await page.getByRole('button', { name: /Date \/ İlk Buluşma/i }).click();
  await page.getByRole('button', { name: 'Bu Akşam', exact: true }).click();
  await page.getByRole('button', { name: /₺₺.*Orta/i }).click();
  await page.locator('#plan-semt-select').selectOption('kizilay');
  await page
    .getByRole('button', { name: /^Etkinlik/i })
    .first()
    .click();
  await page.getByRole('button', { name: 'Planı Oluştur' }).click();

  const timelineItems = page.locator('ol[aria-label="Zaman çizelgeli plan durakları"] > li');
  await expect(timelineItems).toHaveCount(3);
  await expect(page.getByText(/Sonraki durağa/i).first()).toBeVisible();

  const firstStopHeadingBefore = await timelineItems.nth(0).locator('h3').innerText();

  // 3. Swap first block using "Değiştir"
  await timelineItems
    .nth(0)
    .getByRole('button', { name: /Değiştir/i })
    .click();
  const altRegion = page.getByRole('region', { name: '1. durak alternatifleri' });
  await expect(altRegion).toBeVisible();
  await altRegion.getByRole('button', { name: 'Bunu Seç' }).first().click();

  const firstStopHeadingAfter = await timelineItems.nth(0).locator('h3').innerText();
  expect(firstStopHeadingAfter).not.toBe(firstStopHeadingBefore);

  // Verify WhatsApp share URL and ?p=... URL parameter updated
  await page.waitForFunction(() => window.location.search.includes('?p='));
  const sharedUrl = page.url();
  const waHref = await page.getByRole('link', { name: /WhatsApp’ta Paylaş/i }).getAttribute('href');
  expect(waHref).toMatch(/^https:\/\/wa\.me\/\?text=/);
  expect(decodeURIComponent(waHref ?? '')).toContain(firstStopHeadingAfter);

  // 4. Download whole plan as .ics
  const icsPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: /Takvime Ekle \(\.ics\)/i }).click();
  const icsDownload = await icsPromise;
  expect(icsDownload.suggestedFilename()).toMatch(/^ubigo-ankara-plan-\d{4}-\d{2}-\d{2}\.ics$/);

  await assertWcagBothThemes(page);
  await guards.assertClean();

  // 5. Open the exact compressed ?p=... URL in a fresh navigation -> identical plan!
  await page.goto(sharedUrl, { waitUntil: 'networkidle' });
  await expect(page.getByText(/Paylaşılan Plan Görüntüleniyor/i)).toBeVisible();
  const restoredFirstStop = await page
    .locator('ol[aria-label="Zaman çizelgeli plan durakları"] > li')
    .nth(0)
    .locator('h3')
    .innerText();
  expect(restoredFirstStop).toBe(firstStopHeadingAfter);

  // 6. Test group shortlist builder + ?k=... roundtrip + voting
  await page.getByRole('button', { name: 'Plandan Doldur' }).click();
  await expect(page.getByRole('link', { name: /WhatsApp’ta Oyla/i })).toHaveAttribute(
    'href',
    /^https:\/\/wa\.me\/\?text=/,
  );
  const waVoteHref = await page
    .getByRole('link', { name: /WhatsApp’ta Oyla/i })
    .getAttribute('href');
  const shortlistUrlMatch = /https?:\/\/[^\s]+\?k=[A-Za-z0-9_-]+/.exec(
    decodeURIComponent(waVoteHref ?? ''),
  );
  expect(shortlistUrlMatch).toBeTruthy();

  if (shortlistUrlMatch) {
    const shortlistParsed = new URL(shortlistUrlMatch[0]);
    await page.goto(`${shortlistParsed.pathname}${shortlistParsed.search}`, {
      waitUntil: 'networkidle',
    });
    await expect(page.getByText('Paylaşılan Kısa Liste')).toBeVisible();
    await page.getByRole('button', { name: 'Bunu Seç' }).first().click();
    await expect(page.getByRole('button', { name: 'Oyum Bu ✓' })).toBeVisible();
  }

  await assertWcagBothThemes(page);
  await guards.assertClean();

  // 7. Malicious / corrupt ?p= and ?k= URLs must be safely rejected with alert & zero XSS/CSP errors
  await page.goto('/ankara/plan/?p=%3Cscript%3Ealert(1)%3C%2Fscript%3E', {
    waitUntil: 'networkidle',
  });
  await expect(page.getByRole('alert')).toContainText('güvenlik nedeniyle reddedildi');
  await assertWcagBothThemes(page);
  await guards.assertClean();

  await page.goto('/ankara/plan/?k=not-valid-shortlist', { waitUntil: 'networkidle' });
  await expect(page.getByRole('alert')).toContainText('güvenlik nedeniyle reddedildi');
  await guards.assertClean();
});

test('Plan Yap: hafta sonu planı, blok ekle/çıkar/taşı, tercih filtreleri, v2 paylaşım bağlantısı, 375 px', async ({
  page,
}) => {
  const guards = attachPageGuards(page);
  await guards.initCspListener();
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/ankara/plan/', { waitUntil: 'networkidle' });

  // Mekanlar sayfaya gömülmez; parçalar tembel yüklenir
  const html = await page.content();
  expect(html).not.toContain('"openingHours"');

  await page.getByRole('button', { name: /^Hafta sonu Cumartesi/i }).click();
  await page.getByRole('button', { name: 'Dans (salsa, bachata)' }).click();
  await expect(page.getByRole('button', { name: 'Dans (salsa, bachata)' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.locator('#plan-semt2-select')).toBeVisible();

  const day1 = page.locator('ol[aria-label="Zaman çizelgeli plan durakları"] > li');
  const day2 = page.locator('ol[aria-label="Zaman çizelgeli plan durakları, 2. gün"] > li');
  await expect(day2.first()).toBeVisible();
  expect(await day1.count()).toBeGreaterThanOrEqual(5);
  expect(await day2.count()).toBeGreaterThanOrEqual(4);
  await expect(day2.first()).toContainText('Pazar kahvaltısı');

  // Bol alternatif
  await day1
    .nth(0)
    .getByRole('button', { name: /Değiştir/i })
    .click();
  const altRegion = page.getByRole('region', { name: '1. durak alternatifleri' });
  expect(await altRegion.getByRole('button', { name: 'Bunu Seç' }).count()).toBeGreaterThanOrEqual(
    6,
  );

  // Blok çıkar ve ekle
  const before = await day1.count();
  await page.getByRole('button', { name: '2. durağı plandan çıkar' }).first().click();
  await expect(day1).toHaveCount(before - 1);
  await page.locator('#plan-blok-ekle-0').selectOption('kahve');
  await page.getByRole('button', { name: 'Ekle', exact: true }).first().click();
  await expect(day1).toHaveCount(before);

  // Taşı (aynı günde iki mekan bloğu)
  const firstName = await day1.nth(0).locator('h3').innerText();
  await page.getByRole('button', { name: '1. durağı aşağı taşı', exact: true }).click();
  await expect(day1.nth(1).locator('h3')).toHaveText(firstName);

  await page.waitForFunction(() => window.location.search.includes('?p='));
  const sharedUrl = page.url();
  const icsPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: /Takvime Ekle \(\.ics\)/i }).click();
  expect((await icsPromise).suggestedFilename()).toMatch(/\.ics$/);

  await assertWcagBothThemes(page);
  await guards.assertClean();

  await page.goto(sharedUrl, { waitUntil: 'networkidle' });
  await expect(page.getByText(/Paylaşılan Plan Görüntüleniyor/i)).toBeVisible();
  await expect(day2.first()).toBeVisible();
  await expect(day1.nth(1).locator('h3')).toHaveText(firstName);
  await guards.assertClean();

  await page.setViewportSize({ width: 1280, height: 900 });
  await guards.assertClean();
});
