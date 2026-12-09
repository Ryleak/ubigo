import { useMemo, useState } from 'preact/hooks';
import { buildGoogleCalendarUrl, downloadIcsFile, type CalendarEventInput } from '../lib/ics';
import type { MovieShowtime } from '../lib/movies';
import { shareOrCopyUrl } from '../lib/share';

export interface MovieDetailActionsProps {
  movieId: string;
  slug: string;
  title: string;
  overview?: string | undefined;
  runtimeMin?: number | undefined;
  showtimes: readonly MovieShowtime[];
}

export default function MovieDetailActions({
  movieId,
  slug,
  title,
  overview,
  runtimeMin,
  showtimes,
}: MovieDetailActionsProps) {
  const [statusMsg, setStatusMsg] = useState('');

  const calendarItems: CalendarEventInput[] = useMemo(() => {
    const durationMs = (runtimeMin ?? 110) * 60 * 1000;
    return showtimes.map((s) => {
      const startMs = Date.parse(s.startsAt);
      const endsAt = !Number.isNaN(startMs)
        ? new Date(startMs + durationMs).toISOString()
        : undefined;
      return {
        id: `${movieId}-${s.cinemaId}`,
        name: `${title} (${s.format})`,
        ...(overview ? { summary: overview } : {}),
        startsAt: s.startsAt,
        ...(endsAt ? { endsAt } : {}),
        venueName: s.cinemaName,
        district: 'Ankara',
        hall: s.format,
        ...(s.ticketUrl ? { ticketUrl: s.ticketUrl } : {}),
      };
    });
  }, [movieId, title, overview, runtimeMin, showtimes]);

  const primaryCal = calendarItems[0];

  async function handleShare() {
    const url = typeof window !== 'undefined' ? window.location.href : '';
    const res = await shareOrCopyUrl(title, `${title} — Ankara Sinema Seansları (Ubigo)`, url);
    if (res.message) setStatusMsg(res.message);
  }

  return (
    <div class="space-y-3">
      <div class="flex flex-wrap items-center gap-2.5 text-sm font-semibold">
        {calendarItems.length > 0 && (
          <button
            type="button"
            onClick={() => {
              downloadIcsFile(`${slug}-seanslar`, calendarItems);
              setStatusMsg(
                calendarItems.length > 1
                  ? `${calendarItems.length} seanslık .ics takvim dosyası indirildi`
                  : 'Seans (.ics) takvim dosyası indirildi',
              );
            }}
            class="inline-flex min-h-11 items-center rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-alt)] px-4 text-[var(--color-ink)] transition-colors hover:border-[var(--color-ink)]"
          >
            Seansları Takvime Ekle (.ics)
          </button>
        )}

        {primaryCal && (
          <a
            href={buildGoogleCalendarUrl(primaryCal)}
            target="_blank"
            rel="noopener noreferrer"
            class="inline-flex min-h-11 items-center rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-alt)] px-4 text-[var(--color-ink)] transition-colors hover:border-[var(--color-ink)]"
          >
            Google Takvim ↗
          </a>
        )}

        <button
          type="button"
          onClick={handleShare}
          class="inline-flex min-h-11 items-center rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] px-4 text-[var(--color-ink)] transition-colors hover:border-[var(--color-ink)]"
        >
          Paylaş / Linki Kopyala
        </button>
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
    </div>
  );
}
