import { describe, expect, it } from 'vitest';
import { buildGoogleCalendarUrl, generateIcsCalendar } from './ics';

describe('.ics & Google Calendar Generator', () => {
  it('generates RFC 5545 compliant CRLF .ics with escaped text and strips unsafe URLs', () => {
    const unsafeProto = 'java' + 'script:';
    const ics = generateIcsCalendar(
      [
        {
          id: 'kurk-mantolu-madonna',
          name: 'Kürk Mantolu Madonna, Özel; Gösterim\nAnkara',
          summary: 'Sabahattin Ali uyarlaması, 2 perde.',
          startsAt: '2026-12-08T20:00:00+03:00',
          endsAt: '2026-12-08T22:10:00+03:00',
          venueName: 'Şinasi Sahnesi',
          district: 'Çankaya',
          hall: 'Büyük Salon',
          ticketUrl: 'https://www.devtiyatro.gov.tr/oyun',
        },
        {
          id: 'bad-url-ev',
          name: 'Deneme Etkinliği',
          startsAt: '2026-12-09T19:00:00+03:00',
          venueName: 'CSO Ada Ankara',
          ticketUrl: `${unsafeProto}alert(1)`,
        },
      ],
      new Date('2026-12-08T08:00:00Z'),
    );

    expect(ics.includes('\r\n')).toBe(true);
    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('END:VCALENDAR');
    expect(ics).toContain('DTSTART:20261208T170000Z');
    expect(ics).toContain('DTEND:20261208T191000Z');
    expect(ics).toContain('SUMMARY:Kürk Mantolu Madonna\\, Özel\\; Gösterim Ankara');
    expect(ics).toContain('URL:https://www.devtiyatro.gov.tr/oyun');
    expect(ics).not.toContain(unsafeProto);
  });

  it('builds a clean HTTPS Google Calendar template URL', () => {
    const url = buildGoogleCalendarUrl({
      id: 'cso-1',
      name: 'CSO Senfoni Konseri',
      summary: 'Ana Salon programı',
      startsAt: '2026-12-11T20:00:00+03:00',
      venueName: 'CSO Ada Ankara',
      district: 'Altındağ',
      ticketUrl: 'https://csoadaankara.gov.tr/etkinlikler',
    });

    const parsed = new URL(url);
    expect(parsed.origin).toBe('https://calendar.google.com');
    expect(parsed.searchParams.get('action')).toBe('TEMPLATE');
    expect(parsed.searchParams.get('text')).toBe('CSO Senfoni Konseri');
    expect(parsed.searchParams.get('dates')).toBe('20261211T170000Z/20261211T190000Z');
    expect(parsed.searchParams.get('ctz')).toBe('Europe/Istanbul');
  });
});
