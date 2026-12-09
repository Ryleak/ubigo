export interface OpenStatus {
  status: 'open' | 'closed' | 'unknown';
  label: string;
  hoursText?: string;
}

const DAY_INDEX: Record<string, number> = {
  Mo: 1,
  Tu: 2,
  We: 3,
  Th: 4,
  Fr: 5,
  Sa: 6,
  Su: 0,
};

const INTL_DAY_TO_INDEX: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

const MINUTES_PER_DAY = 24 * 60;

/** Parses "HH:MM" (00:00 through 24:00) into minutes since midnight. */
export function parseTimeMinutes(hhmm: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (!Number.isInteger(hour) || !Number.isInteger(minute)) return null;
  if (hour === 24 && minute === 0) return MINUTES_PER_DAY;
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
  return hour * 60 + minute;
}

function expandDaySpec(spec: string): Set<number> | null {
  const days = new Set<number>();
  const parts = spec
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) return null;

  for (const part of parts) {
    if (part.includes('-')) {
      const [startRaw, endRaw] = part.split('-').map((s) => s.trim());
      if (!startRaw || !endRaw) return null;
      const start = DAY_INDEX[startRaw];
      const end = DAY_INDEX[endRaw];
      if (start === undefined || end === undefined) return null;

      let cur = start;
      for (let guard = 0; guard < 7; guard += 1) {
        days.add(cur);
        if (cur === end) break;
        cur = (cur + 1) % 7;
      }
    } else {
      const single = DAY_INDEX[part];
      if (single === undefined) return null;
      days.add(single);
    }
  }

  return days;
}

interface ParsedRule {
  days: Set<number>;
  intervals: Array<{ start: number; end: number }>;
  isClosed: boolean;
}

const ALL_DAYS = new Set<number>([0, 1, 2, 3, 4, 5, 6]);

function parseRule(rawRule: string): ParsedRule | null {
  const trimmed = rawRule.trim();
  if (!trimmed) return null;

  if (trimmed === '24/7') {
    return {
      days: ALL_DAYS,
      intervals: [{ start: 0, end: MINUTES_PER_DAY }],
      isClosed: false,
    };
  }

  const spaceIdx = trimmed.indexOf(' ');
  let days: Set<number>;
  let timePart: string;

  if (spaceIdx === -1) {
    // Either just time ranges (e.g. "09:00-22:00") or "off"/"closed"
    if (/^(off|closed)$/i.test(trimmed)) {
      return { days: ALL_DAYS, intervals: [], isClosed: true };
    }
    days = ALL_DAYS;
    timePart = trimmed;
  } else {
    const maybeDay = trimmed.slice(0, spaceIdx).trim();
    const parsedDays = expandDaySpec(maybeDay);
    if (parsedDays) {
      days = parsedDays;
      timePart = trimmed.slice(spaceIdx + 1).trim();
    } else {
      days = ALL_DAYS;
      timePart = trimmed;
    }
  }

  if (/^(off|closed)$/i.test(timePart)) {
    return { days, intervals: [], isClosed: true };
  }

  const intervals: Array<{ start: number; end: number }> = [];
  const windows = timePart
    .split(',')
    .map((w) => w.trim())
    .filter(Boolean);
  if (windows.length === 0) return null;

  for (const w of windows) {
    const rangeMatch = /^(\d{1,2}:\d{2})\s*-\s*(\d{1,2}:\d{2})$/.exec(w);
    if (!rangeMatch) return null;
    const start = parseTimeMinutes(rangeMatch[1] ?? '');
    const end = parseTimeMinutes(rangeMatch[2] ?? '');
    if (start === null || end === null) return null;
    intervals.push({ start, end });
  }

  return { days, intervals, isClosed: false };
}

function getLocalDayAndMinutes(now: Date, timeZone: string): { day: number; minutes: number } {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const parts = formatter.formatToParts(now);
  const weekdayStr = parts.find((p) => p.type === 'weekday')?.value ?? 'Mon';
  const hourStr = parts.find((p) => p.type === 'hour')?.value ?? '0';
  const minuteStr = parts.find((p) => p.type === 'minute')?.value ?? '0';

  const day = INTL_DAY_TO_INDEX[weekdayStr] ?? 1;
  const hour = Number(hourStr) % 24;
  const minute = Number(minuteStr);
  return { day, minutes: hour * 60 + minute };
}

/**
 * Evaluates an OSM-style `openingHours` string at `now` in Ankara time (`Europe/Istanbul`).
 * Supports day ranges (`Mo-Su`, `Tu-Su`, `We-Su`), overnight spans (`22:00-05:00`),
 * `24/7`, multiple `;`-separated rules, and `off`/`closed`.
 */
export function isPlaceOpenNow(
  openingHours: string | undefined,
  now: Date = new Date(),
  timeZone = 'Europe/Istanbul',
): OpenStatus {
  if (!openingHours || !openingHours.trim()) {
    return { status: 'unknown', label: 'Saat bilgisi yok' };
  }

  const trimmed = openingHours.trim();
  const rawRules = trimmed
    .split(';')
    .map((r) => r.trim())
    .filter(Boolean);

  const rules: ParsedRule[] = [];
  for (const raw of rawRules) {
    const parsed = parseRule(raw);
    if (!parsed) {
      return { status: 'unknown', label: 'Saat bilgisi yok', hoursText: trimmed };
    }
    rules.push(parsed);
  }

  if (rules.length === 0) {
    return { status: 'unknown', label: 'Saat bilgisi yok', hoursText: trimmed };
  }

  const { day: today, minutes: nowMin } = getLocalDayAndMinutes(now, timeZone);
  const yesterday = (today + 6) % 7;

  // Evaluate rules in order; later rules override earlier ones for the matching day (OSM convention).
  let openToday: boolean | null = null;
  let openFromYesterday = false;

  for (const rule of rules) {
    if (rule.days.has(today)) {
      if (rule.isClosed) {
        openToday = false;
      } else {
        let matched = false;
        for (const interval of rule.intervals) {
          if (interval.start === interval.end) {
            // e.g. 00:00-00:00 treated as 24h
            matched = true;
            break;
          }
          if (interval.start < interval.end) {
            if (nowMin >= interval.start && nowMin < interval.end) {
              matched = true;
              break;
            }
          } else {
            // Overnight interval starting today (e.g. 22:00-05:00 -> open from 22:00 to 24:00)
            if (nowMin >= interval.start) {
              matched = true;
              break;
            }
          }
        }
        openToday = matched;
      }
    }

    if (rule.days.has(yesterday) && !rule.isClosed) {
      for (const interval of rule.intervals) {
        if (interval.start > interval.end && nowMin < interval.end) {
          openFromYesterday = true;
          break;
        }
      }
    } else if (rule.days.has(yesterday) && rule.isClosed) {
      openFromYesterday = false;
    }
  }

  const isOpen = openFromYesterday || openToday === true;
  return isOpen
    ? { status: 'open', label: 'Şimdi açık', hoursText: trimmed }
    : { status: 'closed', label: 'Şu an kapalı', hoursText: trimmed };
}

const TOKEN_TURKISH_MAP: Record<string, string> = {
  'Mo-Su': 'Her gün',
  'Mo-Sa': 'Pzt–Cmt',
  'Mo-Fr': 'Pzt–Cum',
  'Tu-Su': 'Sal–Paz',
  'We-Su': 'Çar–Paz',
  'Th-Su': 'Per–Paz',
  'Fr-Su': 'Cum–Paz',
  Mo: 'Pzt',
  Tu: 'Sal',
  We: 'Çar',
  Th: 'Per',
  Fr: 'Cum',
  Sa: 'Cmt',
  Su: 'Paz',
  '00:00-24:00': '24 saat açık',
};

const TOKEN_REPLACE_RE =
  /\b(Mo-Su|Mo-Sa|Mo-Fr|Tu-Su|We-Su|Th-Su|Fr-Su|Mo|Tu|We|Th|Fr|Sa|Su)\b|00:00-24:00/g;

/** Formats OSM openingHours concisely for Turkish UI display. */
export function formatOpeningHoursTurkish(openingHours: string | undefined): string {
  if (!openingHours) return 'Saat bilgisi eklenmemiş';
  return openingHours.replace(TOKEN_REPLACE_RE, (token) => TOKEN_TURKISH_MAP[token] ?? token);
}
