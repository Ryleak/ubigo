import { useMemo, useState } from 'preact/hooks';
import {
  EVENT_TYPE_LABELS,
  buildWhatsAppPosterText,
  formatEventDateTimeTr,
  formatPriceRange,
  getIstanbulDateKey,
  getWeekendDateKeys,
  type EventItem,
} from '../lib/events';
import { shareOrCopyUrl } from '../lib/share';
import { getWeatherForEventHour, type WeatherForecastData } from '../lib/weather';

export interface EventPosterShareProps {
  events: readonly EventItem[];
  weather: WeatherForecastData | null;
  base: string;
  city?: string;
  cityName?: string;
}

export default function EventPosterShare({
  events,
  weather,
  base,
  city = 'ankara',
  cityName = 'Ankara',
}: EventPosterShareProps) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'today' | 'weekend'>('today');
  const [statusMsg, setStatusMsg] = useState('');

  const { title, selectedEvents } = useMemo(() => {
    const now = new Date();
    const todayKey = getIstanbulDateKey(now);
    const weekendKeys = getWeekendDateKeys(now);

    const list = events
      .filter((ev) =>
        ev.sessions.some((s) => {
          const dk = getIstanbulDateKey(s.startsAt);
          return mode === 'today' ? dk === todayKey : weekendKeys.has(dk);
        }),
      )
      .slice(0, 6);

    return {
      title: mode === 'today' ? `${cityName} — Bugünün Afişi` : `${cityName} — Hafta Sonunun Afişi`,
      selectedEvents: list,
    };
  }, [events, mode, cityName]);

  async function handleShareText() {
    const pageUrl =
      typeof window !== 'undefined'
        ? window.location.href
        : `https://ubigo.github.io${base}/${city}/etkinlik/`;
    const text = buildWhatsAppPosterText(title, selectedEvents, pageUrl, cityName);
    const res = await shareOrCopyUrl(title, text, pageUrl);
    if (res.message) setStatusMsg(res.message);
  }

  function handleDownloadPng() {
    if (typeof document === 'undefined') return;
    const canvas = document.createElement('canvas');
    canvas.width = 1080;
    canvas.height = 1350;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Warm Ankara dark-slate poster background (pure Canvas 2D — zero external assets)
    ctx.fillStyle = '#161920';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.fillStyle = '#b84214';
    ctx.fillRect(0, 0, canvas.width, 18);

    ctx.fillStyle = '#ffa078';
    ctx.font = 'bold 30px system-ui, sans-serif';
    ctx.fillText(`UBİGO · ${cityName.toLocaleUpperCase('tr-TR')} ETKİNLİK AFİŞİ`, 72, 92);

    ctx.fillStyle = '#f4f2ee';
    ctx.font = 'bold 58px system-ui, sans-serif';
    ctx.fillText(title, 72, 168);

    ctx.fillStyle = '#b6b1a8';
    ctx.font = '26px system-ui, sans-serif';
    ctx.fillText(
      `${selectedEvents.length} öne çıkan etkinlik · Sıfır reklam · Sıfır üyelik`,
      72,
      218,
    );

    let y = 285;
    for (const ev of selectedEvents.slice(0, 6)) {
      ctx.fillStyle = '#1e222b';
      ctx.fillRect(72, y, 936, 152);
      ctx.fillStyle = '#f06a35';
      ctx.fillRect(72, y, 10, 152);

      const wx = getWeatherForEventHour(weather, ev.startsAt);
      const timeLabel = formatEventDateTimeTr(ev.startsAt, ev.allDay, ev.endsAt);
      ctx.fillStyle = '#ffa078';
      ctx.font = 'bold 24px system-ui, sans-serif';
      ctx.fillText(
        `${timeLabel} · ${EVENT_TYPE_LABELS[ev.eventType]}${wx ? ` · ${wx.shortText}` : ''}`,
        104,
        y + 42,
      );

      ctx.fillStyle = '#f4f2ee';
      ctx.font = 'bold 34px system-ui, sans-serif';
      const clippedName = ev.name.length > 42 ? `${ev.name.slice(0, 41)}…` : ev.name;
      ctx.fillText(clippedName, 104, y + 88);

      ctx.fillStyle = '#b6b1a8';
      ctx.font = '25px system-ui, sans-serif';
      ctx.fillText(`${ev.venue.name} · ${formatPriceRange(ev)}`, 104, y + 128);

      y += 168;
    }

    ctx.fillStyle = '#b6b1a8';
    ctx.font = '24px system-ui, sans-serif';
    ctx.fillText(`Bilet & takvim (.ics) linkleri: ubigo/${city}/etkinlik`, 72, 1298);

    canvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download =
        mode === 'today' ? `ubigo-${city}-bugun-afisi.png` : `ubigo-${city}-haftasonu-afisi.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setStatusMsg('Afiş görseli (PNG) indirildi');
    }, 'image/png');
  }

  return (
    <div class="space-y-3">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 class="text-sm font-semibold text-[var(--color-ink)]">
            Bugünün / Hafta Sonunun Afişi
          </h2>
          <p class="text-xs text-[var(--color-muted)]">
            Tek tıkla WhatsApp’ta paylaşılabilir program veya PNG afiş görseli oluştur.
          </p>
        </div>
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          class="inline-flex min-h-10 items-center rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] px-4 text-sm font-medium text-[var(--color-ink)] transition-colors hover:border-[var(--color-ink)]"
        >
          {open ? 'Afiş Panelini Kapat' : 'Afiş Oluştur & Paylaş'}
        </button>
      </div>

      {open && (
        <section
          aria-label="Paylaşılabilir etkinlik afişi"
          class="space-y-4 rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface-alt)] p-4 sm:p-6"
        >
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div class="flex gap-2">
              <button
                type="button"
                aria-pressed={mode === 'today'}
                onClick={() => setMode('today')}
                class={`inline-flex min-h-10 items-center rounded-full border px-3.5 text-sm font-medium ${
                  mode === 'today'
                    ? 'border-[var(--color-ink)] bg-[var(--color-ink)] text-[var(--color-canvas)]'
                    : 'border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-ink)]'
                }`}
              >
                Bugünün Afişi
              </button>
              <button
                type="button"
                aria-pressed={mode === 'weekend'}
                onClick={() => setMode('weekend')}
                class={`inline-flex min-h-10 items-center rounded-full border px-3.5 text-sm font-medium ${
                  mode === 'weekend'
                    ? 'border-[var(--color-ink)] bg-[var(--color-ink)] text-[var(--color-canvas)]'
                    : 'border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-ink)]'
                }`}
              >
                Hafta Sonunun Afişi
              </button>
            </div>

            <div class="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadPng}
                disabled={selectedEvents.length === 0}
                class="inline-flex min-h-10 items-center rounded-xl bg-[var(--color-accent)] px-4 text-sm font-medium text-[var(--color-on-accent)] hover:bg-[var(--color-accent-hover)] disabled:opacity-50"
              >
                PNG Afiş İndir
              </button>
              <button
                type="button"
                onClick={handleShareText}
                disabled={selectedEvents.length === 0}
                class="inline-flex min-h-10 items-center rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] px-4 text-sm font-medium text-[var(--color-ink)] hover:border-[var(--color-ink)] disabled:opacity-50"
              >
                WhatsApp / Metin Paylaş
              </button>
            </div>
          </div>

          <div class="event-hero-backdrop rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
            <p class="text-[11px] font-semibold text-[var(--color-accent-ink)]">
              Ubigo · {cityName} Programı
            </p>
            <h3 class="mt-1 text-lg font-semibold text-[var(--color-ink)]">{title}</h3>

            {selectedEvents.length === 0 ? (
              <p class="mt-3 text-sm text-[var(--color-muted)]">
                Seçilen zaman aralığında henüz etkinlik yok.
              </p>
            ) : (
              <ul class="mt-4 space-y-2.5">
                {selectedEvents.map((ev) => {
                  const wx = getWeatherForEventHour(weather, ev.startsAt);
                  return (
                    <li
                      key={ev.id}
                      class="flex flex-col justify-between gap-1 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-alt)] px-3.5 py-2.5 sm:flex-row sm:items-center"
                    >
                      <div class="space-y-0.5">
                        <p class="text-xs font-semibold text-[var(--color-accent-ink)]">
                          {formatEventDateTimeTr(ev.startsAt, ev.allDay, ev.endsAt)} ·{' '}
                          {EVENT_TYPE_LABELS[ev.eventType]}
                          {wx ? ` · ${wx.shortText}` : ''}
                        </p>
                        <p class="text-sm font-semibold text-[var(--color-ink)]">{ev.name}</p>
                        <p class="text-xs text-[var(--color-muted)]">{ev.venue.name}</p>
                      </div>
                      <span class="shrink-0 self-start rounded-full bg-[var(--color-surface)] px-2.5 py-1 text-xs font-semibold text-[var(--color-ink)] sm:self-center">
                        {formatPriceRange(ev)}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {statusMsg && (
            <p
              role="status"
              aria-live="polite"
              class="text-xs font-semibold text-[var(--color-free-ink)]"
            >
              {statusMsg}
            </p>
          )}
        </section>
      )}
    </div>
  );
}
