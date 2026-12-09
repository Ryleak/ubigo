import { describe, expect, it } from 'vitest';
import { formatOpeningHoursTurkish, isPlaceOpenNow, parseTimeMinutes } from './opening-hours';

describe('openingHours parser', () => {
  it('parses HH:MM including 24:00', () => {
    expect(parseTimeMinutes('00:00')).toBe(0);
    expect(parseTimeMinutes('11:30')).toBe(690);
    expect(parseTimeMinutes('24:00')).toBe(1440);
    expect(parseTimeMinutes('25:00')).toBeNull();
    expect(parseTimeMinutes('abc')).toBeNull();
  });

  it('handles standard daily ranges in Ankara time (+03:00)', () => {
    const openAt = new Date('2026-12-08T13:00:00+03:00'); // Tuesday 13:00
    const closedAt = new Date('2026-12-08T23:00:00+03:00'); // Tuesday 23:00

    expect(isPlaceOpenNow('Mo-Su 11:00-22:30', openAt).status).toBe('open');
    expect(isPlaceOpenNow('Mo-Su 11:00-22:30', closedAt).status).toBe('closed');
  });

  it('handles closed days such as Tu-Su (closed Monday) and Mo-Sa (closed Sunday)', () => {
    const mondayNoon = new Date('2026-12-07T13:00:00+03:00'); // Monday
    const sundayNoon = new Date('2026-12-06T13:00:00+03:00'); // Sunday

    expect(isPlaceOpenNow('Tu-Su 12:00-23:30', mondayNoon).status).toBe('closed');
    expect(isPlaceOpenNow('Tu-Su 12:00-23:30', sundayNoon).status).toBe('open');

    expect(isPlaceOpenNow('Mo-Sa 10:30-20:00', sundayNoon).status).toBe('closed');
    expect(isPlaceOpenNow('Mo-Sa 10:30-20:00', mondayNoon).status).toBe('open');
  });

  it('handles overnight hours crossing midnight (e.g. We-Su 22:00-05:00)', () => {
    // Thursday 02:00 (from Wednesday night shift) -> open
    const thuEarly = new Date('2026-12-10T02:00:00+03:00');
    expect(isPlaceOpenNow('We-Su 22:00-05:00', thuEarly).status).toBe('open');

    // Wednesday 02:00 (Tuesday was closed!) -> closed
    const wedEarly = new Date('2026-12-09T02:00:00+03:00');
    expect(isPlaceOpenNow('We-Su 22:00-05:00', wedEarly).status).toBe('closed');

    // Monday 02:00 (from Sunday night shift) -> open
    const monEarly = new Date('2026-12-07T02:00:00+03:00');
    expect(isPlaceOpenNow('We-Su 22:00-05:00', monEarly).status).toBe('open');
  });

  it('handles single-day overnight (Fr 20:30-01:00) and 24/7 or 00:00-24:00', () => {
    const satZeroThirty = new Date('2026-12-12T00:30:00+03:00');
    const friEvening = new Date('2026-12-11T21:00:00+03:00');
    const thuEvening = new Date('2026-12-10T21:00:00+03:00');

    expect(isPlaceOpenNow('Fr 20:30-01:00', friEvening).status).toBe('open');
    expect(isPlaceOpenNow('Fr 20:30-01:00', satZeroThirty).status).toBe('open');
    expect(isPlaceOpenNow('Fr 20:30-01:00', thuEvening).status).toBe('closed');

    expect(isPlaceOpenNow('Mo-Su 00:00-24:00', satZeroThirty).status).toBe('open');
    expect(isPlaceOpenNow('24/7', satZeroThirty).status).toBe('open');
  });

  it('handles multi-rule schedules with semicolon overrides and unknown formats', () => {
    const satMorning = new Date('2026-12-12T11:00:00+03:00');
    const sunMorning = new Date('2026-12-06T11:00:00+03:00');
    const schedule = 'Mo-Fr 09:00-18:00; Sa 10:00-14:00; Su off';

    expect(isPlaceOpenNow(schedule, satMorning).status).toBe('open');
    expect(isPlaceOpenNow(schedule, sunMorning).status).toBe('closed');

    expect(isPlaceOpenNow(undefined, satMorning).status).toBe('unknown');
    expect(isPlaceOpenNow('randevu ile', satMorning).status).toBe('unknown');
  });

  it('formats OSM openingHours cleanly in Turkish', () => {
    expect(formatOpeningHoursTurkish('Mo-Su 11:00-22:30')).toBe('Her gün 11:00-22:30');
    expect(formatOpeningHoursTurkish('Tu-Su 10:00-18:00')).toBe('Sal–Paz 10:00-18:00');
  });
});
