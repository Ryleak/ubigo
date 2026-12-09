export interface CalendarEventInput {
  id: string;
  name: string;
  summary?: string | undefined;
  startsAt: string;
  endsAt?: string | undefined;
  venueName: string;
  district?: string | undefined;
  cityName?: string | undefined;
  ticketUrl?: string | undefined;
  hall?: string | undefined;
}

function stripControlChars(input: string): string {
  let out = '';
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    if (code >= 0x20 && code !== 0x7f) out += input[i];
    else if (code === 0x0a) out += ' ';
  }
  return out.trim();
}

function escapeIcsText(input: string): string {
  return stripControlChars(input)
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

function foldIcsLine(line: string): string {
  if (line.length <= 75) return line;
  const parts: string[] = [line.slice(0, 75)];
  let i = 75;
  while (i < line.length) {
    parts.push(` ${line.slice(i, i + 74)}`);
    i += 74;
  }
  return parts.join('\r\n');
}

function formatUtcIcsTimestamp(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  const hh = String(date.getUTCHours()).padStart(2, '0');
  const mm = String(date.getUTCMinutes()).padStart(2, '0');
  const ss = String(date.getUTCSeconds()).padStart(2, '0');
  return `${y}${m}${d}T${hh}${mm}${ss}Z`;
}

function isSafeHttps(url: string | undefined): url is string {
  if (!url) return false;
  try {
    return new URL(url).protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Generates an RFC 5545 compliant `.ics` calendar string (CRLF line endings, escaped fields, HTTPS-only URLs).
 */
export function generateIcsCalendar(
  items: readonly CalendarEventInput[],
  now = new Date(),
): string {
  const dtStamp = formatUtcIcsTimestamp(now);
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Ubigo Ankara//Etkinlik Takvimi//TR',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
  ];

  for (const item of items) {
    const startMs = Date.parse(item.startsAt);
    if (Number.isNaN(startMs)) continue;
    const endMs =
      item.endsAt && !Number.isNaN(Date.parse(item.endsAt))
        ? Date.parse(item.endsAt)
        : startMs + 2 * 60 * 60 * 1000;

    const cityLabel = item.cityName ?? 'Ankara';
    const location = item.hall
      ? `${item.venueName} (${item.hall})${item.district ? `, ${item.district}/${cityLabel}` : `, ${cityLabel}`}`
      : `${item.venueName}${item.district ? `, ${item.district}/${cityLabel}` : `, ${cityLabel}`}`;

    const safeUrl = isSafeHttps(item.ticketUrl) ? item.ticketUrl : undefined;
    const descParts = [item.summary, safeUrl ? `Bilet / Detay: ${safeUrl}` : undefined].filter(
      Boolean,
    );

    lines.push('BEGIN:VEVENT');
    lines.push(foldIcsLine(`UID:${escapeIcsText(item.id)}-${startMs}@ubigo.ankara`));
    lines.push(`DTSTAMP:${dtStamp}`);
    lines.push(`DTSTART:${formatUtcIcsTimestamp(new Date(startMs))}`);
    lines.push(`DTEND:${formatUtcIcsTimestamp(new Date(endMs))}`);
    lines.push(foldIcsLine(`SUMMARY:${escapeIcsText(item.name)}`));
    lines.push(foldIcsLine(`LOCATION:${escapeIcsText(location)}`));
    if (descParts.length > 0) {
      lines.push(foldIcsLine(`DESCRIPTION:${escapeIcsText(descParts.join(' — '))}`));
    }
    if (safeUrl) {
      lines.push(foldIcsLine(`URL:${safeUrl}`));
    }
    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return `${lines.join('\r\n')}\r\n`;
}

/**
 * Triggers a browser download of an `.ics` calendar file with zero server calls.
 */
export function downloadIcsFile(filename: string, items: readonly CalendarEventInput[]): boolean {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return false;
  const content = generateIcsCalendar(items);
  const blob = new Blob([content], { type: 'text/calendar;charset=utf-8' });
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = filename.endsWith('.ics') ? filename : `${filename}.ics`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  return true;
}

/**
 * Builds a login-free Google Calendar "TEMPLATE" link.
 */
export function buildGoogleCalendarUrl(item: CalendarEventInput): string {
  const startMs = Date.parse(item.startsAt);
  const safeStart = Number.isNaN(startMs) ? new Date() : new Date(startMs);
  const endMs =
    item.endsAt && !Number.isNaN(Date.parse(item.endsAt))
      ? Date.parse(item.endsAt)
      : safeStart.getTime() + 2 * 60 * 60 * 1000;
  const safeEnd = new Date(endMs);

  const location = `${item.venueName}${item.district ? `, ${item.district}/Ankara` : ', Ankara'}`;
  const safeUrl = isSafeHttps(item.ticketUrl) ? item.ticketUrl : undefined;
  const details = [item.summary, safeUrl ? `Kaynak/Bilet: ${safeUrl}` : undefined]
    .filter(Boolean)
    .join('\n\n');

  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: stripControlChars(item.name).slice(0, 140),
    dates: `${formatUtcIcsTimestamp(safeStart)}/${formatUtcIcsTimestamp(safeEnd)}`,
    location: stripControlChars(location).slice(0, 140),
    details: stripControlChars(details).slice(0, 500),
    ctz: 'Europe/Istanbul',
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}
