import siteConfig from '../../../../data/site.json';

/** Validates that a URL string is strictly HTTPS. */
export function isSafeHttpsUrl(url: string | undefined): url is string {
  if (!url) return false;
  try {
    return new URL(url).protocol === 'https:';
  } catch {
    return false;
  }
}

/** Placeholder in the prefilled report link; must match `pipeline/src/oneri/apps-script.ts`. */
const PAGE_PLACEHOLDER = 'UBIGO_SAYFA';
const FORM_HOSTS = ['docs.google.com', 'forms.gle'];

function safeFormUrl(raw: string | undefined): string | undefined {
  if (!raw || !isSafeHttpsUrl(raw)) return undefined;
  const host = new URL(raw).hostname.toLowerCase();
  if (!FORM_HOSTS.includes(host)) return undefined;
  if (host === 'docs.google.com' && !new URL(raw).pathname.startsWith('/forms/')) return undefined;
  return raw;
}

/**
 * Öneri formunun bağlantısı (`data/site.json`). Form henüz kurulmadıysa `undefined`
 * döner ve sayfalar öneri bağlantısını göstermez.
 */
export function getSuggestFormUrl(): string | undefined {
  return safeFormUrl(siteConfig.oneriFormu.url);
}

/**
 * Hata bildirimi bağlantısı: formu "Hata bildirimi" seçili ve ilgili sayfa yazılı açar.
 * Ön doldurma şablonu yoksa düz form bağlantısına düşer.
 */
export function buildReportFormUrl(pageLabel: string): string | undefined {
  const template = safeFormUrl(siteConfig.oneriFormu.bildirimSablonu);
  if (template && template.includes(PAGE_PLACEHOLDER)) {
    return template.replace(PAGE_PLACEHOLDER, encodeURIComponent(pageLabel.slice(0, 280)));
  }
  return getSuggestFormUrl();
}
