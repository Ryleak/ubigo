import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

for (const route of ['/', '/ankara/']) {
  test(`security, CSP, seed data, theme toggle & a11y checks on ${route}`, async ({ page }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    const cspViolations: string[] = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.addInitScript(() => {
      window.addEventListener('securitypolicyviolation', (e) => {
        const list = (window as unknown as { __cspViolations?: string[] }).__cspViolations ?? [];
        list.push(`${e.violatedDirective}: ${e.blockedURI}`);
        (window as unknown as { __cspViolations?: string[] }).__cspViolations = list;
      });
    });

    const response = await page.goto(route, { waitUntil: 'networkidle' });
    expect(response?.status()).toBe(200);

    await expect(page.getByRole('heading', { level: 1 })).toContainText('Ankara');
    await expect(page.getByRole('heading', { name: 'Yaklaşan etkinlikler' })).toBeVisible();

    // Verify strict Astro-generated SHA-256 CSP meta tag exists and bans unsafe-inline
    const cspMeta = await page
      .locator('meta[http-equiv="content-security-policy" i]')
      .getAttribute('content');
    expect(cspMeta).toBeTruthy();
    expect(cspMeta).toContain("script-src 'self'");
    expect(cspMeta).not.toContain('unsafe-inline');
    expect(cspMeta).not.toContain('unsafe-eval');

    // Verify zero horizontal overflow on desktop & mobile viewports
    const hasOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(hasOverflow).toBe(false);

    // Light mode WCAG 2.2 AA check
    const lightA11y = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(lightA11y.violations).toEqual([]);

    // Toggle dark theme via Preact island and verify dark mode WCAG 2.2 AA
    const themeBtn = page.getByRole('button', { name: /(Koyu|Açık) tema/i });
    await expect(themeBtn).toBeVisible();
    await themeBtn.click();
    await page.waitForTimeout(200);

    const darkA11y = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(darkA11y.violations).toEqual([]);

    // Verify zero CSP violations and zero runtime errors
    const recordedCsp = await page.evaluate(
      () => (window as unknown as { __cspViolations?: string[] }).__cspViolations ?? [],
    );
    cspViolations.push(...recordedCsp);
    expect(cspViolations).toEqual([]);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
}
