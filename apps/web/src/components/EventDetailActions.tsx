import { useMemo, useState } from 'preact/hooks';
import { formatEventCountdownTr } from '../lib/events';
import { buildGoogleCalendarUrl, downloadIcsFile, type CalendarEventInput } from '../lib/ics';
import { shareOrCopyUrl } from '../lib/share';

export interface EventDetailActionsProps {
  eventId: string;
  slug: string;
  name: string;
  summary?: string | undefined;
  startsAt: string;
  endsAt?: string | undefined;
  venueName: string;
  district: string;
  cityName?: string;
  ticketUrl?: string | undefined;
  sessions: ReadonlyArray<{
    startsAt: string;
    endsAt?: string | undefined;
    hall?: string | undefined;
  }>;
}

export default function EventDetailActions({
  eventId,
  slug,
  name,
  summary,
  startsAt,
  endsAt,
  venueName,
  district,
  cityName = 'Ankara',
  ticketUrl,
  sessions,
}: EventDetailActionsProps) {
  const [statusMsg, setStatusMsg] = useState('');
  const countdown = useMemo(() => formatEventCountdownTr(startsAt, new Date()), [startsAt]);

  const calendarItems: CalendarEventInput[] = useMemo(() => {
    if (sessions.length > 0) {
      return sessions.map((s) => ({
        id: eventId,
        name,
        ...(summary ? { summary } : {}),
        startsAt: s.startsAt,
        ...(s.endsAt ? { endsAt: s.endsAt } : {}),
        venueName,
        district,
        cityName,
        ...(s.hall ? { hall: s.hall } : {}),
        ...(ticketUrl ? { ticketUrl } : {}),
      }));
    }
    return [
      {
        id: eventId,
        name,
        ...(summary ? { summary } : {}),
        startsAt,
        ...(endsAt ? { endsAt } : {}),
        venueName,
        district,
        cityName,
        ...(ticketUrl ? { ticketUrl } : {}),
      },
    ];
  }, [
    eventId,
    name,
    summary,
    startsAt,
    endsAt,
    venueName,
    district,
    cityName,
    ticketUrl,
    sessions,
  ]);

  const primaryCal: CalendarEventInput = calendarItems[0] ?? {
    id: eventId,
    name,
    startsAt,
    venueName,
    district,
    cityName,
  };

  async function handleShare() {
    const url = typeof window !== 'undefined' ? window.location.href : '';
    const res = await shareOrCopyUrl(name, `${name} — ${venueName} (Ubigo ${cityName})`, url);
    if (res.message) setStatusMsg(res.message);
  }

  return (
    <div class="space-y-3">
      {countdown && (
        <p class="inline-flex items-center rounded-full bg-[var(--color-new-soft)] px-3 py-1 text-xs font-semibold text-[var(--color-new-ink)]">
          Başlamasına {countdown}
        </p>
      )}

      <div class="flex flex-wrap items-center gap-2.5 text-sm font-semibold">
        <button
          type="button"
          onClick={() => {
            downloadIcsFile(slug, calendarItems);
            setStatusMsg(
              calendarItems.length > 1
                ? `${calendarItems.length} seanslık .ics takvim dosyası indirildi`
                : 'Takvim (.ics) dosyası indirildi',
            );
          }}
          class="inline-flex min-h-11 items-center rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-alt)] px-4 text-[var(--color-ink)] transition-colors hover:border-[var(--color-ink)]"
        >
          Takvime Ekle (.ics)
        </button>

        <a
          href={buildGoogleCalendarUrl(primaryCal)}
          target="_blank"
          rel="noopener noreferrer"
          class="inline-flex min-h-11 items-center rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-alt)] px-4 text-[var(--color-ink)] transition-colors hover:border-[var(--color-ink)]"
        >
          Google Takvim ↗
        </a>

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
