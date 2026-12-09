import { useEffect, useState } from 'preact/hooks';
import { getIstanbulDateKey, type EventItem, type EventSession } from './events';

const MINUTE = 60_000;
const LONG_SESSION_MS = 12 * 60 * MINUTE;

/** Seansın listeden düşeceği an: başlangıcı. Günlere yayılan kayıtta (pazar, festival) bitişi. */
export function sessionCutoffMs(startsAt: string, endsAt?: string): number {
  const start = Date.parse(startsAt);
  const end = endsAt ? Date.parse(endsAt) : Number.NaN;
  return end - start > LONG_SESSION_MS ? end : start;
}

function remainingSessions(ev: EventItem, nowMs: number): EventSession[] {
  return ev.sessions.filter((s) => sessionCutoffMs(s.startsAt, s.endsAt) > nowMs);
}

/** Saati geçen seansları ve seansı kalmayan etkinlikleri eler; kart sıradaki seansı gösterir. */
export function liveEvents(events: readonly EventItem[], now: Date): EventItem[] {
  const nowMs = now.getTime();
  const todayKey = getIstanbulDateKey(now);
  const out: EventItem[] = [];
  for (const ev of events) {
    if (ev.allDay) {
      if (getIstanbulDateKey(ev.endsAt ?? ev.startsAt) >= todayKey) out.push(ev);
      continue;
    }
    const sessions = remainingSessions(ev, nowMs);
    const next = sessions[0];
    if (!next) continue;
    if (sessions.length === ev.sessions.length) {
      out.push(ev);
    } else {
      const current: EventItem = { ...ev, startsAt: next.startsAt, sessions };
      if (next.endsAt) current.endsAt = next.endsAt;
      else delete current.endsAt;
      out.push(current);
    }
  }
  return out;
}

/** Başlamamış seanslar. */
export function liveShowtimes<T extends { startsAt: string }>(
  showtimes: readonly T[],
  now: Date,
): T[] {
  const nowMs = now.getTime();
  return showtimes.filter((s) => Date.parse(s.startsAt) > nowMs);
}

/** Her dakika başında ve sekmeye geri dönüldüğünde çağırır; durdurma işlevi döner. */
export function onEveryMinute(fn: () => void): () => void {
  let timer: ReturnType<typeof setTimeout>;
  const schedule = () => {
    timer = setTimeout(
      () => {
        fn();
        schedule();
      },
      MINUTE - (Date.now() % MINUTE) + 50,
    );
  };
  const onVisible = () => {
    if (document.visibilityState === 'visible') fn();
  };
  schedule();
  document.addEventListener('visibilitychange', onVisible);
  window.addEventListener('pageshow', onVisible);
  return () => {
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', onVisible);
    window.removeEventListener('pageshow', onVisible);
  };
}

/**
 * Kendini güncelleyen saat. İlk değer derleme anıdır (sunucu çıktısıyla aynı olsun diye),
 * sayfa açılır açılmaz gerçek saate geçer.
 */
export function useNow(builtAt: string): Date {
  const [now, setNow] = useState(() => new Date(builtAt));
  useEffect(() => {
    const tick = () => setNow(new Date());
    tick();
    return onEveryMinute(tick);
  }, []);
  return now;
}
