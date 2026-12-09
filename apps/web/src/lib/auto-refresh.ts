import { onEveryMinute, sessionCutoffMs } from './live';

const CHECK_EVERY_MS = 5 * 60_000;
const RELOADED_KEY = 'ubigo:yenilenen-surum';

/** Saati geçen `data-seans` öğelerini gizler, dakikada bir yeniden bakar. */
export function hidePastSessions(): void {
  const apply = () => {
    const now = Date.now();
    document.querySelectorAll<HTMLElement>('[data-seans]').forEach((el) => {
      if (sessionCutoffMs(el.dataset.seans ?? '', el.dataset.bitis) <= now) el.hidden = true;
    });
    // Seansı kalmayan bölümün boş başlığı da görünmesin
    document.querySelectorAll<HTMLElement>('[data-seans-bolum]').forEach((el) => {
      const items = [...el.querySelectorAll<HTMLElement>('li')];
      if (items.length > 0 && items.every((i) => i.hidden)) el.hidden = true;
    });
  };
  apply();
  onEveryMinute(apply);
}

/** Yeni sürüm yayınlandıysa sayfayı yeniler; yazı yazılırken ve plan yapılırken dokunmaz. */
export function reloadOnNewBuild(baseUrl: string): void {
  const current = document.documentElement.dataset.build;
  if (!current) return;
  const base = baseUrl.replace(/\/$/, '');
  let lastCheck = Date.now();

  const busy = () =>
    /\/plan\/?$/.test(location.pathname) ||
    document.querySelector('dialog[open], [role="dialog"]') !== null ||
    !!document.activeElement?.matches('input, select, textarea');

  const check = async () => {
    if (Date.now() - lastCheck < CHECK_EVERY_MS || document.visibilityState !== 'visible') return;
    lastCheck = Date.now();
    try {
      const res = await fetch(`${base}/surum.json`, { cache: 'no-store' });
      if (!res.ok) return;
      const build = ((await res.json()) as { build?: unknown }).build;
      if (typeof build !== 'string' || build === current || busy()) return;
      // Ara bellek eski sayfayı verirse döngüye girmesin: her sürüm için tek yenileme.
      if (sessionStorage.getItem(RELOADED_KEY) === build) return;
      sessionStorage.setItem(RELOADED_KEY, build);
      location.reload();
    } catch {
      // Çevrimdışı: bir sonraki denetimde yeniden bakılır.
    }
  };
  onEveryMinute(() => void check());
}
