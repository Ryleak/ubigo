import { describe, expect, it } from 'vitest';
import { formatFestivalCountdown, groupFestivalProgram } from './cinema-festivals';

const dates = { startDate: '2026-12-09', endDate: '2026-12-13' };

describe('festival kartı', () => {
  it('kalan süreyi duruma göre yazar', () => {
    expect(formatFestivalCountdown(dates, '2026-12-08')).toBe('Yarın başlıyor');
    expect(formatFestivalCountdown(dates, '2026-12-01')).toBe('8 gün kaldı');
    expect(formatFestivalCountdown(dates, '2026-12-09')).toBe('Son 5 gün');
    expect(formatFestivalCountdown(dates, '2026-12-13')).toBe('Bugün son gün');
    expect(formatFestivalCountdown(dates, '2026-12-14')).toBeUndefined();
    expect(formatFestivalCountdown({}, '2026-12-14')).toBeUndefined();
  });

  it('programı güne göre gruplar, geçen günleri düşürür', () => {
    const days = groupFestivalProgram(
      {
        program: [
          { startsAt: '2026-12-11T20:30:00+03:00', title: 'B' },
          { startsAt: '2026-12-10T18:30:00+03:00', title: 'Geçmiş' },
          { startsAt: '2026-12-11T18:30:00+03:00', title: 'A' },
        ],
      },
      '2026-12-11',
    );
    expect(days).toHaveLength(1);
    expect(days[0]?.label).toBe('11 Aralık Cuma');
    expect(days[0]?.screenings.map((s) => `${s.time} ${s.title}`)).toEqual(['18:30 A', '20:30 B']);
  });
});
