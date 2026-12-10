import ankaraFestivalsRaw from '../../../../data/ankara/movies/festivals.json';

export type CinemaFestivalStatus = 'devam-ediyor' | 'yaklasan' | 'sona-erdi' | 'duyurulmadi';

export interface FestivalScreening {
  startsAt: string;
  title: string;
  runtimeMin?: number;
}

export interface FestivalProgramDay {
  dateKey: string;
  label: string;
  screenings: (FestivalScreening & { time: string })[];
}

export interface CinemaFestivalItem {
  id: string;
  city: string;
  name: string;
  edition?: number;
  organizer?: string;
  startDate?: string;
  endDate?: string;
  usualPeriod: string;
  venues: string[];
  cinemaIds: string[];
  summary: string;
  isFree?: boolean;
  program?: FestivalScreening[];
  website: string;
  programUrl?: string;
  status: CinemaFestivalStatus;
  sourceUrl: string;
  verifiedAt: string;
  updatedAt: string;
}

export const FESTIVAL_STATUS_LABELS: Record<CinemaFestivalStatus, string> = {
  'devam-ediyor': 'Şu an sürüyor',
  yaklasan: 'Yaklaşan',
  'sona-erdi': 'Bu yılki sona erdi',
  duyurulmadi: 'Tarih bekleniyor',
};

const STATUS_ORDER: Record<CinemaFestivalStatus, number> = {
  'devam-ediyor': 0,
  yaklasan: 1,
  duyurulmadi: 2,
  'sona-erdi': 3,
};

const TR_MONTHS = [
  'Ocak',
  'Şubat',
  'Mart',
  'Nisan',
  'Mayıs',
  'Haziran',
  'Temmuz',
  'Ağustos',
  'Eylül',
  'Ekim',
  'Kasım',
  'Aralık',
] as const;

/** Festival durumunu verilen İstanbul gününe (`YYYY-MM-DD`) göre yeniden hesaplar. */
export function computeFestivalStatus(
  festival: Pick<CinemaFestivalItem, 'startDate' | 'endDate'>,
  todayKey: string,
): CinemaFestivalStatus {
  if (!festival.startDate || !festival.endDate) return 'duyurulmadi';
  if (todayKey < festival.startDate) return 'yaklasan';
  if (todayKey > festival.endDate) return 'sona-erdi';
  return 'devam-ediyor';
}

function formatDay(dateKey: string, withYear: boolean): string {
  const month = TR_MONTHS[Number(dateKey.slice(5, 7)) - 1] ?? '';
  const day = Number(dateKey.slice(8, 10));
  return withYear ? `${day} ${month} ${dateKey.slice(0, 4)}` : `${day} ${month}`;
}

/** "9–13 Aralık 2026" / "28 Kasım – 2 Aralık 2026" biçiminde tarih aralığı. */
export function formatFestivalDateRange(festival: CinemaFestivalItem): string {
  const { startDate, endDate } = festival;
  if (!startDate || !endDate) return `Genellikle ${festival.usualPeriod}`;
  if (startDate.slice(0, 7) === endDate.slice(0, 7)) {
    return `${Number(startDate.slice(8, 10))}–${formatDay(endDate, true)}`;
  }
  if (startDate.slice(0, 4) === endDate.slice(0, 4)) {
    return `${formatDay(startDate, false)} – ${formatDay(endDate, true)}`;
  }
  return `${formatDay(startDate, true)} – ${formatDay(endDate, true)}`;
}

/** Festivalleri güncel duruma göre sıralar: sürenler, yaklaşanlar, tarih bekleyenler, bitenler. */
export function getSortedFestivals(
  festivals: readonly CinemaFestivalItem[],
  todayKey: string,
): CinemaFestivalItem[] {
  return festivals
    .map((f) => ({ ...f, status: computeFestivalStatus(f, todayKey) }))
    .sort(
      (a, b) =>
        STATUS_ORDER[a.status] - STATUS_ORDER[b.status] ||
        (a.status === 'sona-erdi'
          ? (b.endDate ?? '').localeCompare(a.endDate ?? '')
          : (a.startDate ?? '9999').localeCompare(b.startDate ?? '9999')),
    );
}

function dayDiff(fromKey: string, toKey: string): number {
  return Math.round(
    (Date.parse(`${toKey}T00:00:00Z`) - Date.parse(`${fromKey}T00:00:00Z`)) / 86_400_000,
  );
}

/** Kartta görünen süre bilgisi: "Son 5 gün", "Yarın başlıyor", "146 gün kaldı". */
export function formatFestivalCountdown(
  festival: Pick<CinemaFestivalItem, 'startDate' | 'endDate'>,
  todayKey: string,
): string | undefined {
  const { startDate, endDate } = festival;
  if (!startDate || !endDate) return undefined;
  const status = computeFestivalStatus(festival, todayKey);
  if (status === 'devam-ediyor') {
    const left = dayDiff(todayKey, endDate) + 1;
    return left === 1 ? 'Bugün son gün' : `Son ${left} gün`;
  }
  if (status === 'yaklasan') {
    const left = dayDiff(todayKey, startDate);
    return left === 1 ? 'Yarın başlıyor' : `${left} gün kaldı`;
  }
  return undefined;
}

/** Programı güne göre gruplar; geçmiş günler düşer. Saatler İstanbul saatidir (+03:00). */
export function groupFestivalProgram(
  festival: Pick<CinemaFestivalItem, 'program'>,
  todayKey: string,
): FestivalProgramDay[] {
  const days = new Map<string, FestivalProgramDay>();
  const sorted = [...(festival.program ?? [])].sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  for (const s of sorted) {
    const dateKey = s.startsAt.slice(0, 10);
    if (dateKey < todayKey) continue;
    let day = days.get(dateKey);
    if (!day) {
      const weekday = new Intl.DateTimeFormat('tr-TR', { weekday: 'long', timeZone: 'UTC' }).format(
        new Date(`${dateKey}T12:00:00Z`),
      );
      day = { dateKey, label: `${formatDay(dateKey, false)} ${weekday}`, screenings: [] };
      days.set(dateKey, day);
    }
    day.screenings.push({ ...s, time: s.startsAt.slice(11, 16) });
  }
  return [...days.values()];
}

export const ankaraFestivals = ankaraFestivalsRaw as CinemaFestivalItem[];
