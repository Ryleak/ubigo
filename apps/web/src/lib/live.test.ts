import { describe, expect, it } from 'vitest';
import type { EventItem } from './events';
import { liveEvents, liveShowtimes } from './live';

const at = (t: string) => `2026-12-09T${t}:00+03:00`;
const ev = (over: Partial<EventItem>) =>
  ({ id: 'x', startsAt: at('19:00'), sessions: [{ startsAt: at('19:00') }], ...over }) as EventItem;
const now = new Date(at('20:55'));

describe('liveEvents', () => {
  it('başlamış etkinliği bitiş saati ileride olsa da eler', () => {
    const e = ev({ sessions: [{ startsAt: at('19:00'), endsAt: at('21:30') }] });
    expect(liveEvents([e], now)).toEqual([]);
  });

  it('kalan seansa geçer, eski bitiş saatini taşımaz', () => {
    const e = ev({
      endsAt: at('20:30'),
      sessions: [{ startsAt: at('19:00') }, { startsAt: at('21:00') }],
    });
    const [r] = liveEvents([e], now);
    expect(r?.startsAt).toBe(at('21:00'));
    expect(r?.endsAt).toBeUndefined();
    expect(r?.sessions).toHaveLength(1);
  });

  it('süren sergi ve bugün biten gün boyu kayıt kalır, dün biten düşer', () => {
    const e = (endsAt: string) =>
      ev({ allDay: true, startsAt: '2026-12-01T00:00:00+03:00', endsAt });
    expect(liveEvents([e('2026-12-09T00:00:00+03:00')], now)).toHaveLength(1);
    expect(liveEvents([e('2026-12-08T00:00:00+03:00')], now)).toHaveLength(0);
  });

  it('günlere yayılan kayıt bitişine kadar kalır', () => {
    const s = { startsAt: '2026-12-08T10:00:00+03:00', endsAt: '2026-12-10T20:00:00+03:00' };
    expect(liveEvents([ev({ sessions: [s] })], now)).toHaveLength(1);
  });
});

it('liveShowtimes yalnız başlamamış seansları bırakır', () => {
  const r = liveShowtimes([{ startsAt: at('20:55') }, { startsAt: at('20:56') }], now);
  expect(r).toEqual([{ startsAt: at('20:56') }]);
});
