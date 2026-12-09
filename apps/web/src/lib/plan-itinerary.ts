import type { NeighborhoodItem, WeatherForecastData } from './data';
import { addIstanbulDays, getIstanbulDateKey, getIstanbulWeekday } from './events';
import { ANKARA_CENTER, formatDistance, haversineKm, type Geo } from './geo';
import { getCinemaHallInfo } from './movies';
import {
  BUDGET_OPTIONS,
  COMPANION_OPTIONS,
  DURATION_OPTIONS,
  MAX_ALTERNATIVES,
  PLAN_KEYWORDS,
  attachBlockDistances,
  buildDayInfo,
  buildEventBlockItem,
  buildIstanbulIso,
  buildMovieBlockItem,
  buildPlaceBlockItem,
  checkPlaceOpenForWindow,
  findEventCandidates,
  findMovieCandidates,
  generatePlan,
  getIstanbulMinutesNow,
  getNeighborhoodContext,
  isValidCalendarDateKey,
  pickPlaceCandidatesForSlot,
  rehydrateSharedPlan,
  resolvePlanFilters,
  resolveCinemaLocation,
  resolveTargetDateKey,
  roundUp15,
  uniqueItems,
  type GeneratedPlan,
  type PlanBlock,
  type PlanBlockItem,
  type PlanCatalog,
  type PlanDayInfo,
  type PlanFilters,
  type PlanPreferences,
  type PlanSlotId,
  type SharedBlockRef,
  type SlotScoreOptions,
} from './planner';
import { isSafeHttpsUrl } from './site';
import { getWeatherForEventHour } from './weather';

type NbContext = ReturnType<typeof getNeighborhoodContext>;

/** Bir zaman bloğunun yapılandırması: etiket, kategori sırası, puan seçenekleri ve süre. */
export interface SlotConfig {
  id: PlanSlotId;
  label: string;
  cats: readonly string[];
  options: SlotScoreOptions;
  durationMin: number;
  /** Etkinlikle çakışınca: `meal` önce/sonra yeniden yerleşir, `flex` sonra/önce, `drop` düşer. */
  placement: 'meal' | 'flex' | 'drop';
}

/** Blok türüne ve kullanıcı tercihlerine göre blok yapılandırması döndürür. */
export function getSlotConfig(
  slotId: PlanSlotId,
  prefs: PlanPreferences,
  filters: PlanFilters = resolvePlanFilters(prefs),
): SlotConfig {
  const avoidNightlife =
    prefs.companion === 'aile' || prefs.companion === 'ekonomik' || filters.cocuklu;
  switch (slotId) {
    case 'kahvalti':
      return {
        id: slotId,
        label: 'Kahvaltı',
        cats: ['yemek', 'kahve'],
        options: { boostWords: PLAN_KEYWORDS.breakfast, boostAmount: 45, avoidNightlife: true },
        durationMin: 75,
        placement: 'meal',
      };
    case 'pazar-kahvalti':
      return {
        id: slotId,
        label: 'Pazar kahvaltısı',
        cats: ['yemek', 'kahve'],
        options: {
          boostWords: [...PLAN_KEYWORDS.breakfast, ...PLAN_KEYWORDS.sunday],
          boostAmount: 55,
          avoidNightlife: true,
        },
        durationMin: 105,
        placement: 'meal',
      };
    case 'sabah':
      return {
        id: slotId,
        label: 'Sabah gezisi',
        cats: ['gezilecek', 'aktivite', 'kahve'],
        options: { boostWords: PLAN_KEYWORDS.culture, boostAmount: 25, avoidNightlife: true },
        durationMin: 90,
        placement: 'drop',
      };
    case 'ogle':
      return {
        id: slotId,
        label: 'Öğle yemeği',
        cats: ['yemek'],
        options: { avoidNightlife: true },
        durationMin: 75,
        placement: 'meal',
      };
    case 'ogleden-sonra':
      return {
        id: slotId,
        label: 'Öğleden sonra: müze, park, aktivite',
        cats:
          prefs.interest === 'aktivite'
            ? ['aktivite', 'gezilecek', 'etkinlik']
            : ['gezilecek', 'aktivite', 'etkinlik'],
        options: {
          boostWords:
            prefs.interest === 'aktivite' ? PLAN_KEYWORDS.activity : PLAN_KEYWORDS.culture,
          boostAmount: 22,
          avoidNightlife: true,
        },
        durationMin: 120,
        placement: 'drop',
      };
    case 'tatli':
      return {
        id: slotId,
        label: 'Tatlı & kahve molası',
        cats: ['kahve', 'yemek'],
        options: {
          preferSweetOrLate: true,
          boostWords: PLAN_KEYWORDS.sweet,
          boostAmount: 20,
          avoidNightlife: true,
        },
        durationMin: 60,
        placement: 'flex',
      };
    case 'aksam':
      return {
        id: slotId,
        label: 'Akşam yemeği',
        cats: ['yemek'],
        options: { avoidNightlife },
        durationMin: 90,
        placement: 'meal',
      };
    case 'gece': {
      const romantic = prefs.companion === 'romantik' || prefs.companion === 'date-ilk-bulusma';
      const boostWords = filters.alkolsuz
        ? PLAN_KEYWORDS.lateFood
        : romantic
          ? PLAN_KEYWORDS.romanticNight
          : prefs.companion === 'gece-yarisi'
            ? [...PLAN_KEYWORDS.groupNight, ...PLAN_KEYWORDS.lateFood]
            : PLAN_KEYWORDS.groupNight;
      return {
        id: slotId,
        label: filters.alkolsuz ? 'Gece: geç saat kafe & müzik' : 'Gece: bar & canlı müzik',
        cats: filters.alkolsuz ? ['kahve', 'gece-hayati', 'yemek'] : ['gece-hayati', 'kahve'],
        options: { boostWords, boostAmount: 30, preferSweetOrLate: filters.alkolsuz },
        durationMin: 150,
        placement: 'flex',
      };
    }
    case 'dans':
      return {
        id: slotId,
        label: 'Gece: dans (salsa, bachata, club)',
        cats: ['gece-hayati', 'aktivite', 'etkinlik'],
        options: { boostWords: PLAN_KEYWORDS.dance, boostAmount: 70 },
        durationMin: 180,
        placement: 'flex',
      };
    case 'kahve':
      return {
        id: slotId,
        label: 'Kahve molası',
        cats: ['kahve'],
        options: { boostWords: PLAN_KEYWORDS.sweet, boostAmount: 10, avoidNightlife: true },
        durationMin: 50,
        placement: 'flex',
      };
    case 'aktivite':
      return {
        id: slotId,
        label: 'Aktivite',
        cats: ['aktivite', 'gezilecek', 'etkinlik'],
        options: { boostWords: PLAN_KEYWORDS.activity, boostAmount: 25, avoidNightlife: true },
        durationMin: 90,
        placement: 'drop',
      };
    case 'etkinlik':
      return {
        id: slotId,
        label: 'Etkinlik',
        cats: ['etkinlik', 'aktivite'],
        options: {},
        durationMin: 105,
        placement: 'drop',
      };
    case 'sinema':
      return {
        id: slotId,
        label: 'Sinema seansı',
        cats: ['sinema'],
        options: {},
        durationMin: 120,
        placement: 'drop',
      };
    default:
      return {
        id: 'serbest',
        label: 'Durak',
        cats: ['yemek', 'kahve'],
        options: { avoidNightlife },
        durationMin: 75,
        placement: 'flex',
      };
  }
}

/** Kullanıcının elle ekleyebileceği blok türleri. */
export const ADD_BLOCK_OPTIONS: ReadonlyArray<{ slot: PlanSlotId; label: string }> = [
  { slot: 'kahve', label: 'Kahve molası' },
  { slot: 'ogle', label: 'Yemek' },
  { slot: 'tatli', label: 'Tatlı' },
  { slot: 'ogleden-sonra', label: 'Müze, park, gezi' },
  { slot: 'aktivite', label: 'Aktivite' },
  { slot: 'gece', label: 'Bar, canlı müzik' },
  { slot: 'dans', label: 'Dans' },
];

interface SlotPlan {
  slotId: PlanSlotId;
  start: number;
  end: number;
}

function hm(h: number, m = 0): number {
  return h * 60 + m;
}

/** Gün şablonu: tam gün / Cumartesi ya da Pazar. */
export function buildDayTemplate(
  kind: 'tam-gun' | 'pazar',
  prefs: PlanPreferences,
  filters: PlanFilters,
): SlotPlan[] {
  const foodOnly = prefs.interest === 'sadece-yemek';
  const slots: SlotPlan[] = [];
  if (kind === 'pazar') {
    slots.push({ slotId: 'pazar-kahvalti', start: hm(10), end: hm(11, 45) });
    if (!foodOnly) slots.push({ slotId: 'sabah', start: hm(12, 15), end: hm(13, 45) });
    slots.push({
      slotId: foodOnly ? 'kahve' : 'ogleden-sonra',
      start: hm(14, 15),
      end: foodOnly ? hm(15, 15) : hm(16, 15),
    });
    slots.push({ slotId: 'tatli', start: hm(16, 30), end: hm(17, 30) });
    slots.push({ slotId: 'aksam', start: hm(18, 30), end: hm(20) });
    return slots;
  }
  slots.push({ slotId: 'kahvalti', start: hm(9, 30), end: hm(10, 45) });
  if (!foodOnly) slots.push({ slotId: 'sabah', start: hm(11), end: hm(12, 30) });
  slots.push({ slotId: 'ogle', start: hm(13), end: hm(14, 15) });
  slots.push({
    slotId: foodOnly ? 'kahve' : 'ogleden-sonra',
    start: hm(14, 40),
    end: foodOnly ? hm(15, 40) : hm(16, 40),
  });
  slots.push({ slotId: 'tatli', start: hm(17), end: hm(18) });
  slots.push({ slotId: 'aksam', start: hm(19, 15), end: hm(20, 45) });
  if (filters.gece && !filters.cocuklu) {
    const late = prefs.companion === 'gece-yarisi';
    slots.push({
      slotId: filters.dans ? 'dans' : 'gece',
      start: late ? hm(22, 30) : hm(21, 15),
      end: late ? hm(25) : hm(23, 45),
    });
  }
  return slots;
}

function overlaps(a: { start: number; end: number }, start: number, end: number): boolean {
  return a.start < end && a.end > start;
}

/**
 * Saatli bir etkinliği/seansı şablona yerleştirir. Çakışan yemek blokları etkinlikten
 * önceye ya da sonraya kaydırılır, esnek bloklar (tatlı, gece) sonraya alınır, diğerleri düşer.
 */
export function placeTimedInTemplate(
  slots: readonly SlotPlan[],
  timed: { start: number; end: number },
  prefs: PlanPreferences,
  filters: PlanFilters,
): SlotPlan[] {
  const kept: SlotPlan[] = [];
  const displaced: SlotPlan[] = [];
  for (const s of slots) {
    if (overlaps(s, timed.start - 10, timed.end + 10)) displaced.push(s);
    else kept.push(s);
  }
  const blockers = (): Array<{ start: number; end: number }> => [...kept, timed];

  const tryBefore = (s: SlotPlan): boolean => {
    const len = s.end - s.start;
    const prevEnd = Math.max(
      0,
      ...blockers()
        .filter((b) => b.end <= timed.start)
        .map((b) => b.end),
    );
    const end = timed.start - 15;
    const start = Math.max(prevEnd + 15, end - len);
    if (end - start < 45) return false;
    if (blockers().some((b) => overlaps(b, start, end))) return false;
    kept.push({ ...s, start, end });
    return true;
  };
  const tryAfter = (s: SlotPlan): boolean => {
    const len = s.end - s.start;
    const start = roundUp15(timed.end + 15);
    const end = start + len;
    if (end > hm(26)) return false;
    if (blockers().some((b) => overlaps(b, start, end))) return false;
    kept.push({ ...s, start, end });
    return true;
  };

  for (const s of displaced) {
    const placement = getSlotConfig(s.slotId, prefs, filters).placement;
    if (placement === 'meal') {
      if (!tryBefore(s)) tryAfter(s);
    } else if (placement === 'flex') {
      if (!tryAfter(s)) tryBefore(s);
    }
  }
  return kept.sort((a, b) => a.start - b.start);
}

/** Hafta sonu için Cumartesi ve Pazar tarih anahtarları (Pazar günü bakılıyorsa sonraki hafta sonu). */
export function resolveWeekendDateKeys(now = new Date()): [string, string] {
  const today = getIstanbulDateKey(now);
  const wd = getIstanbulWeekday(today);
  const sat = wd === 6 ? today : addIstanbulDays(today, wd === 0 ? 6 : 6 - wd);
  return [sat, addIstanbulDays(sat, 1)];
}

/**
 * Pazar günü için farklı bir semt seçer: ilk semtten 2–10 km uzaktaki, komşusu olmayan ve
 * mekanı bol olan semt öne çıkar.
 */
export function chooseSecondNeighborhood(
  primary: string,
  neighborhoods: readonly NeighborhoodItem[],
  counts: Readonly<Record<string, number>> = {},
  cityCenter: Geo = ANKARA_CENTER,
): string {
  const first = neighborhoods.find((n) => n.slug === primary);
  const origin = first?.geo ?? cityCenter;
  const neighborSet = new Set(first?.neighbors ?? []);
  let best: { slug: string; score: number } | null = null;
  for (const nb of neighborhoods) {
    if (nb.slug === primary) continue;
    const count = counts[nb.slug] ?? 1;
    const dist = haversineKm(origin, nb.geo);
    let score = Math.log(count + 1) * 10 - Math.abs(dist - 5) * 2.2;
    if (!neighborSet.has(nb.slug)) score += 6;
    if (count < 4) score -= 25;
    if (dist > 14) score -= 30;
    if (!best || score > best.score) best = { slug: nb.slug, score };
  }
  return best?.slug ?? primary;
}

/** Hafta sonu tercihlerinde Pazar semtini (boşsa) otomatik doldurur. */
export function withResolvedSecondNeighborhood(
  prefs: PlanPreferences,
  neighborhoods: readonly NeighborhoodItem[],
  counts?: Readonly<Record<string, number>>,
  cityCenter?: Geo,
): PlanPreferences {
  if (prefs.duration !== 'hafta-sonu') return prefs;
  if (
    prefs.neighborhood2 &&
    prefs.neighborhood2 !== prefs.neighborhood &&
    neighborhoods.some((n) => n.slug === prefs.neighborhood2)
  ) {
    return prefs;
  }
  return {
    ...prefs,
    neighborhood2: chooseSecondNeighborhood(prefs.neighborhood, neighborhoods, counts, cityCenter),
  };
}

function countPlacesByNeighborhood(catalog: PlanCatalog): Record<string, number> {
  const out: Record<string, number> = {};
  for (const p of catalog.places) out[p.neighborhood] = (out[p.neighborhood] ?? 0) + 1;
  return out;
}

interface TimedChoice {
  item: PlanBlockItem;
  alternatives: PlanBlockItem[];
  slotId: PlanSlotId;
  eventPlaceId?: string;
}

function findMainTimed(
  catalog: PlanCatalog,
  prefs: PlanPreferences,
  dateKey: string,
  minStart: number,
  nbContext: NbContext,
  usedTimedSlugs: ReadonlySet<string>,
  base: string,
): TimedChoice | null {
  const citySlug = catalog.city ?? 'ankara';
  if (prefs.interest === 'etkinlik') {
    const pool = findEventCandidates(
      catalog,
      prefs,
      dateKey,
      Math.max(minStart, hm(10)),
      hm(23),
      nbContext,
    ).filter((c) => !usedTimedSlugs.has(`e:${c.event.slug}`));
    const best = pool[0];
    if (!best) return null;
    const alternatives = uniqueItems(
      pool
        .slice(1)
        .filter(
          (c) => c.event.slug !== best.event.slug && Math.abs(c.startMin - best.startMin) <= 150,
        )
        .map((c) => buildEventBlockItem(c, prefs, dateKey, catalog.weather, base, citySlug)),
    ).slice(0, MAX_ALTERNATIVES);
    return {
      item: buildEventBlockItem(best, prefs, dateKey, catalog.weather, base, citySlug),
      alternatives,
      slotId: 'etkinlik',
      ...(best.event.venue.placeId ? { eventPlaceId: best.event.venue.placeId } : {}),
    };
  }
  if (prefs.interest === 'sinema') {
    const pool = findMovieCandidates(
      catalog,
      prefs,
      dateKey,
      Math.max(minStart, hm(11)),
      hm(22, 30),
      nbContext,
    ).filter((c) => !usedTimedSlugs.has(`m:${c.movie.slug}`));
    const best = pool[0];
    if (!best) return null;
    const bestItem = buildMovieBlockItem(best, prefs, dateKey, catalog.weather, base, citySlug);
    const alternatives = uniqueItems(
      pool
        .slice(1)
        .filter((c) => Math.abs(c.startMin - best.startMin) <= 150)
        .map((c) => buildMovieBlockItem(c, prefs, dateKey, catalog.weather, base, citySlug)),
      new Set([bestItem.id]),
    ).slice(0, MAX_ALTERNATIVES);
    return { item: bestItem, alternatives, slotId: 'sinema' };
  }
  return null;
}

function findDanceEvent(
  catalog: PlanCatalog,
  prefs: PlanPreferences,
  dateKey: string,
  nightStart: number,
  nbContext: NbContext,
  usedTimedSlugs: ReadonlySet<string>,
  base: string,
): TimedChoice | null {
  const citySlug = catalog.city ?? 'ankara';
  const pool = findEventCandidates(
    catalog,
    prefs,
    dateKey,
    nightStart - 60,
    nightStart + 150,
    nbContext,
  ).filter(
    (c) =>
      !usedTimedSlugs.has(`e:${c.event.slug}`) &&
      (c.event.eventType === 'dans-gecesi' || c.event.tags.includes('dans')),
  );
  const best = pool[0];
  if (!best) return null;
  const cand = { ...best, endMin: Math.max(best.endMin, best.startMin + 180) };
  const item = buildEventBlockItem(cand, prefs, dateKey, catalog.weather, base, citySlug);
  return {
    item,
    alternatives: uniqueItems(
      pool
        .slice(1)
        .map((c) => buildEventBlockItem(c, prefs, dateKey, catalog.weather, base, citySlug)),
      new Set([item.id]),
    ),
    slotId: 'dans',
    ...(best.event.venue.placeId ? { eventPlaceId: best.event.venue.placeId } : {}),
  };
}

interface DayBuildInput {
  dayIndex: number;
  dateKey: string;
  kind: 'tam-gun' | 'pazar';
  prefs: PlanPreferences;
  minStart: number;
}

function buildDayBlocks(
  catalog: PlanCatalog,
  input: DayBuildInput,
  filters: PlanFilters,
  usedIds: Set<string>,
  base: string,
): PlanBlock[] {
  const { dayIndex, dateKey, prefs } = input;
  const cityCenter = catalog.cityCenter ?? ANKARA_CENTER;
  const nbContext = getNeighborhoodContext(
    prefs.neighborhood,
    catalog.neighborhoods,
    cityCenter,
    catalog.cityName ?? 'Ankara',
  );

  let template = buildDayTemplate(input.kind, prefs, filters);
  if (input.minStart > 0) {
    const nowStart = roundUp15(input.minStart);
    template = template
      .filter((s) => s.end - Math.max(s.start, nowStart) >= 40)
      .map((s) => (s.start < nowStart ? { ...s, start: nowStart } : s));
  }

  const timed: Array<TimedChoice & { start: number; end: number }> = [];
  const main = findMainTimed(catalog, prefs, dateKey, input.minStart, nbContext, usedIds, base);
  if (main) {
    const window = { start: main.item.startMin, end: main.item.endMin };
    if (main.alternatives.length < 6) {
      // Saatli seçenek azsa aynı saatlere uygun aktivite/gezi mekanları da alternatif olur.
      const cfg = getSlotConfig('aktivite', prefs, filters);
      const extra = pickPlaceCandidatesForSlot(
        catalog,
        prefs,
        cfg.cats,
        dateKey,
        window.start,
        window.end,
        main.item.geo,
        nbContext,
        usedIds,
        base,
        { ...cfg.options, limit: 8 },
      );
      main.alternatives = [...main.alternatives, ...extra].slice(0, MAX_ALTERNATIVES);
    }
    timed.push({ ...main, ...window });
    template = placeTimedInTemplate(template, window, prefs, filters);
  }
  const night = template.find((s) => s.slotId === 'dans' || s.slotId === 'gece');
  if (filters.dans && night) {
    const dance = findDanceEvent(catalog, prefs, dateKey, night.start, nbContext, usedIds, base);
    if (
      dance &&
      !timed.some((t) => overlaps(t, dance.item.startMin - 10, dance.item.endMin + 10))
    ) {
      template = template.filter((s) => s !== night);
      template = placeTimedInTemplate(
        template,
        { start: dance.item.startMin, end: dance.item.endMin },
        prefs,
        filters,
      );
      const danceCfg = getSlotConfig('dans', prefs, filters);
      const placeAlts = pickPlaceCandidatesForSlot(
        catalog,
        prefs,
        danceCfg.cats,
        dateKey,
        dance.item.startMin,
        dance.item.endMin,
        dance.item.geo,
        nbContext,
        usedIds,
        base,
        { ...danceCfg.options, limit: 6 },
      );
      dance.alternatives = [...dance.alternatives, ...placeAlts].slice(0, MAX_ALTERNATIVES);
      timed.push({ ...dance, start: dance.item.startMin, end: dance.item.endMin });
    }
  }

  for (const t of timed) {
    usedIds.add(t.item.id);
    if (t.eventPlaceId) usedIds.add(`p:${t.eventPlaceId}`);
  }

  type Entry =
    | { type: 'slot'; slot: SlotPlan }
    | { type: 'timed'; timed: TimedChoice & { start: number; end: number } };
  const entries: Entry[] = [
    ...template.map((slot) => ({ type: 'slot' as const, slot })),
    ...timed.map((t) => ({ type: 'timed' as const, timed: t })),
  ].sort(
    (a, b) =>
      (a.type === 'slot' ? a.slot.start : a.timed.start) -
      (b.type === 'slot' ? b.slot.start : b.timed.start),
  );

  const blocks: PlanBlock[] = [];
  let prevGeo: Geo | undefined;
  entries.forEach((entry, idx) => {
    if (entry.type === 'timed') {
      blocks.push({
        index: 0,
        day: dayIndex,
        slotId: entry.timed.slotId,
        roleLabel:
          entry.timed.slotId === 'dans'
            ? 'Gece: dans etkinliği'
            : getSlotConfig(entry.timed.slotId, prefs, filters).label,
        selected: entry.timed.item,
        alternatives: entry.timed.alternatives,
      });
      prevGeo = entry.timed.item.geo;
      return;
    }
    const cfg = getSlotConfig(entry.slot.slotId, prefs, filters);
    const next = entries[idx + 1];
    const refGeo = next?.type === 'timed' ? next.timed.item.geo : (prevGeo ?? nbContext.anchorGeo);
    const cands = pickPlaceCandidatesForSlot(
      catalog,
      prefs,
      cfg.cats,
      dateKey,
      entry.slot.start,
      entry.slot.end,
      refGeo,
      nbContext,
      usedIds,
      base,
      cfg.options,
    );
    const selected = cands[0];
    if (!selected) return;
    usedIds.add(selected.id);
    blocks.push({
      index: 0,
      day: dayIndex,
      slotId: entry.slot.slotId,
      roleLabel: cfg.label,
      selected,
      alternatives: cands.slice(1),
    });
    prevGeo = selected.geo;
  });
  return blocks;
}

function buildPlanTitle(prefs: PlanPreferences, dayLabels: readonly string[]): string {
  const durLabel = DURATION_OPTIONS.find((d) => d.id === prefs.duration)?.label ?? '';
  const compLabel = COMPANION_OPTIONS.find((c) => c.id === prefs.companion)?.label ?? '';
  const budgetSym = BUDGET_OPTIONS.find((b) => b.level === prefs.budget)?.symbol ?? '₺₺';
  return `${durLabel} · ${compLabel} · ${dayLabels.join(' → ')} (${budgetSym})`;
}

function finalizePlan(
  prefs: PlanPreferences,
  days: PlanDayInfo[],
  rawBlocks: PlanBlock[],
  generatedMs: number,
  note?: string,
): GeneratedPlan {
  const { blocks, totalDistanceKm } = attachBlockDistances(rawBlocks);
  const hasRainWarning = blocks.some((b) => b.selected.weather?.isRainWarning);
  const firstDay = days[0];
  const summaryParts = [
    `${blocks.length} durak`,
    days.length > 1 ? `${days.length} gün` : undefined,
    totalDistanceKm > 0 ? `toplam ${formatDistance(totalDistanceKm)}` : undefined,
    hasRainWarning ? 'yağış uyarılı' : undefined,
    note,
  ].filter(Boolean);
  const dayLabels = [...new Set(days.map((d) => d.neighborhoodLabel))];
  return {
    preferences: prefs,
    dateKey: firstDay?.dateKey ?? '',
    dateLabel:
      days.length > 1
        ? `${firstDay?.dateLabel ?? ''} – ${days[days.length - 1]?.dateLabel ?? ''}`
        : (firstDay?.dateLabel ?? ''),
    title: buildPlanTitle(prefs, dayLabels),
    summary: summaryParts.join(' · '),
    blocks,
    totalDistanceKm,
    hasRainWarning,
    generatedMs: Math.max(1, Math.round(generatedMs)),
    days,
  };
}

/**
 * Tam gün ya da hafta sonu planı üretir: kahvaltıdan geceye zaman blokları, saatli
 * etkinlik/sinema yerleştirme, günler arasında semt değişimi ve mekan tekrarı olmadan.
 */
export function generateItinerary(
  catalog: PlanCatalog,
  rawPrefs: PlanPreferences,
  now = new Date(),
  base = '',
  explicitDateKey?: string,
): GeneratedPlan {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const filters = resolvePlanFilters(rawPrefs);
  const prefs = withResolvedSecondNeighborhood(
    rawPrefs,
    catalog.neighborhoods,
    countPlacesByNeighborhood(catalog),
    catalog.cityCenter,
  );
  const usedIds = new Set<string>();
  const todayKey = getIstanbulDateKey(now);
  const nowMin = getIstanbulMinutesNow(now);
  const days: PlanDayInfo[] = [];
  const rawBlocks: PlanBlock[] = [];
  let note: string | undefined;

  const inputs: DayBuildInput[] = [];
  if (prefs.duration === 'hafta-sonu') {
    const [sat, sun] =
      explicitDateKey && isValidCalendarDateKey(explicitDateKey)
        ? [explicitDateKey, addIstanbulDays(explicitDateKey, 1)]
        : resolveWeekendDateKeys(now);
    inputs.push({
      dayIndex: 0,
      dateKey: sat,
      kind: 'tam-gun',
      prefs,
      minStart: sat === todayKey ? nowMin : 0,
    });
    inputs.push({
      dayIndex: 1,
      dateKey: sun,
      kind: 'pazar',
      prefs: { ...prefs, neighborhood: prefs.neighborhood2 ?? prefs.neighborhood },
      minStart: sun === todayKey ? nowMin : 0,
    });
  } else {
    let dateKey =
      explicitDateKey && isValidCalendarDateKey(explicitDateKey)
        ? explicitDateKey
        : resolveTargetDateKey(prefs.when, now);
    let minStart = dateKey === todayKey ? nowMin : 0;
    if (minStart > 0) {
      const remaining = buildDayTemplate('tam-gun', prefs, filters).filter(
        (s) => s.end - Math.max(s.start, roundUp15(minStart)) >= 40,
      );
      if (remaining.length < 3) {
        dateKey = addIstanbulDays(dateKey, 1);
        minStart = 0;
        note = 'bugün için geç, yarına planlandı';
      }
    }
    inputs.push({ dayIndex: 0, dateKey, kind: 'tam-gun', prefs, minStart });
  }

  for (const input of inputs) {
    days.push(buildDayInfo(input.dayIndex, input.dateKey, input.prefs.neighborhood, catalog));
    rawBlocks.push(...buildDayBlocks(catalog, input, filters, usedIds, base));
  }

  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return finalizePlan(prefs, days, rawBlocks, t1 - t0, note);
}

/** Tek giriş noktası: süreye göre kısa plan ya da tam gün/hafta sonu planı üretir. */
export function buildPlan(
  catalog: PlanCatalog,
  prefs: PlanPreferences,
  now = new Date(),
  base = '',
  explicitDateKey?: string,
): GeneratedPlan {
  if (prefs.duration === 'tam-gun' || prefs.duration === 'hafta-sonu') {
    return generateItinerary(catalog, prefs, now, base, explicitDateKey);
  }
  return generatePlan(catalog, { ...prefs, duration: 'kisa' }, now, base, explicitDateKey);
}

/** Bir öğeyi yeni zaman penceresine taşır; açık saat etiketi ve hava durumu yeniden hesaplanır. */
export function retimeItem(
  item: PlanBlockItem,
  dateKey: string,
  startMin: number,
  endMin: number,
  weather?: WeatherForecastData | null,
): PlanBlockItem {
  const startsAt = buildIstanbulIso(dateKey, startMin);
  const endsAt = buildIstanbulIso(dateKey, endMin);
  return {
    ...item,
    startMin,
    endMin,
    startsAt,
    endsAt,
    openStatusLabel: checkPlaceOpenForWindow(item.openingHours, dateKey, startMin, endMin).label,
    weather: weather === undefined ? item.weather : getWeatherForEventHour(weather, startsAt),
  };
}

function withBlocks(plan: GeneratedPlan, rawBlocks: readonly PlanBlock[]): GeneratedPlan {
  const { blocks, totalDistanceKm } = attachBlockDistances(rawBlocks);
  const hasRainWarning = blocks.some((b) => b.selected.weather?.isRainWarning);
  const days = plan.days?.length ?? 1;
  const parts = [
    `${blocks.length} durak`,
    days > 1 ? `${days} gün` : undefined,
    totalDistanceKm > 0 ? `toplam ${formatDistance(totalDistanceKm)}` : undefined,
    hasRainWarning ? 'yağış uyarılı' : undefined,
  ].filter(Boolean);
  return { ...plan, blocks, totalDistanceKm, hasRainWarning, summary: parts.join(' · ') };
}

/** Bloğu plandan çıkarır (en az bir blok kalır). */
export function removePlanBlock(plan: GeneratedPlan, blockIndex: number): GeneratedPlan {
  if (plan.blocks.length <= 1 || !plan.blocks[blockIndex]) return plan;
  return withBlocks(
    plan,
    plan.blocks.filter((_, idx) => idx !== blockIndex),
  );
}

/** Blok bir yöne taşınabilir mi? Yalnız aynı gündeki iki mekan bloğu yer değiştirir (saatli etkinlik sabittir). */
export function canMovePlanBlock(plan: GeneratedPlan, blockIndex: number, dir: -1 | 1): boolean {
  const a = plan.blocks[blockIndex];
  const b = plan.blocks[blockIndex + dir];
  if (!a || !b) return false;
  if ((a.day ?? 0) !== (b.day ?? 0)) return false;
  return a.selected.kind === 'p' && b.selected.kind === 'p';
}

function dateKeyForDay(plan: GeneratedPlan, day: number): string {
  return plan.days?.[day]?.dateKey ?? addIstanbulDays(plan.dateKey, day);
}

function retimeBlock(
  block: PlanBlock,
  dateKey: string,
  startMin: number,
  endMin: number,
  weather?: WeatherForecastData | null,
): PlanBlock {
  return {
    ...block,
    selected: retimeItem(block.selected, dateKey, startMin, endMin, weather),
    alternatives: block.alternatives
      .filter((a) => a.kind === 'p')
      .map((a) => retimeItem(a, dateKey, startMin, endMin, weather)),
  };
}

/** İki komşu mekan bloğunun sırasını değiştirir; zaman pencereleri yerinde kalır. */
export function movePlanBlock(
  plan: GeneratedPlan,
  blockIndex: number,
  dir: -1 | 1,
  weather?: WeatherForecastData | null,
): GeneratedPlan {
  if (!canMovePlanBlock(plan, blockIndex, dir)) return plan;
  const a = plan.blocks[blockIndex];
  const b = plan.blocks[blockIndex + dir];
  if (!a || !b) return plan;
  const dateKey = dateKeyForDay(plan, a.day ?? 0);
  const movedA = retimeBlock(a, dateKey, b.selected.startMin, b.selected.endMin, weather);
  const movedB = retimeBlock(b, dateKey, a.selected.startMin, a.selected.endMin, weather);
  const next = [...plan.blocks];
  next[blockIndex] = movedB;
  next[blockIndex + dir] = movedA;
  return withBlocks(plan, next);
}

/**
 * Seçilen günün sonuna yeni bir blok ekler (ör. kahve molası, dans). Uygun mekan yoksa
 * ya da gün gece 02:00'yi aşıyorsa `null` döner.
 */
export function addPlanBlock(
  catalog: PlanCatalog,
  plan: GeneratedPlan,
  day: number,
  slotId: PlanSlotId,
  base = '',
): GeneratedPlan | null {
  const prefs =
    day === 1 && plan.preferences.neighborhood2
      ? { ...plan.preferences, neighborhood: plan.preferences.neighborhood2 }
      : plan.preferences;
  const filters = resolvePlanFilters(plan.preferences);
  const cfg = getSlotConfig(slotId, prefs, filters);
  const dateKey = dateKeyForDay(plan, day);
  const dayBlocks = plan.blocks.filter((b) => (b.day ?? 0) === day);
  // Önce gün içindeki ilk uygun boşluğa (ör. çıkarılan bir bloğun yeri) yerleştir; yoksa
  // günün sonuna ekle. Gece bloğu geç biterse sona eklemek sığmayabilir.
  let last = dayBlocks[dayBlocks.length - 1];
  let start = last ? roundUp15(last.selected.endMin + 20) : hm(12);
  for (let i = 0; i + 1 < dayBlocks.length; i += 1) {
    const prev = dayBlocks[i];
    const following = dayBlocks[i + 1];
    if (!prev || !following) continue;
    const gapStart = roundUp15(prev.selected.endMin + 20);
    if (gapStart + cfg.durationMin + 20 <= following.selected.startMin) {
      last = prev;
      start = gapStart;
      break;
    }
  }
  const end = start + cfg.durationMin;
  if (end > hm(26)) return null;
  const nbContext = getNeighborhoodContext(
    prefs.neighborhood,
    catalog.neighborhoods,
    catalog.cityCenter ?? ANKARA_CENTER,
    catalog.cityName ?? 'Ankara',
  );
  const used = new Set(plan.blocks.map((b) => b.selected.id));
  const cands = pickPlaceCandidatesForSlot(
    catalog,
    prefs,
    cfg.cats,
    dateKey,
    start,
    end,
    last?.selected.geo ?? nbContext.anchorGeo,
    nbContext,
    used,
    base,
    cfg.options,
  );
  const selected = cands[0];
  if (!selected) return null;
  const insertAt = last ? plan.blocks.indexOf(last) + 1 : plan.blocks.length;
  const next = [...plan.blocks];
  next.splice(insertAt, 0, {
    index: 0,
    day,
    slotId,
    roleLabel: cfg.label,
    selected,
    alternatives: cands.slice(1),
  });
  return withBlocks(plan, next);
}

/**
 * Paylaşılan plan bağlantısındaki blok referanslarından planı yeniden kurar.
 * Gün/blok türü taşımayan eski (v1) bağlantılar mevcut kısa plan akışıyla açılır.
 */
export function rehydratePlan(
  catalog: PlanCatalog,
  prefs: PlanPreferences,
  dateKey: string,
  refs: readonly SharedBlockRef[],
  base = '',
): GeneratedPlan | null {
  const isLegacy =
    (prefs.duration ?? 'kisa') === 'kisa' &&
    refs.every((r) => r.day === undefined && (r.slot === undefined || r.slot === 'serbest'));
  if (isLegacy) return rehydrateSharedPlan(catalog, prefs, dateKey, refs, base);

  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const filters = resolvePlanFilters(prefs);
  const citySlug = catalog.city ?? 'ankara';
  const cityCenter = catalog.cityCenter ?? ANKARA_CENTER;
  const multi = prefs.duration === 'hafta-sonu';
  const dayCount = multi ? 2 : 1;
  const allIds = new Set(
    refs.map((r) =>
      r.kind === 'm' && r.cinemaId ? `m:${r.slug}:${r.cinemaId}` : `${r.kind}:${r.slug}`,
    ),
  );
  const rawBlocks: PlanBlock[] = [];

  for (const ref of refs) {
    const day = Math.min(ref.day ?? 0, dayCount - 1);
    const dk = addIstanbulDays(dateKey, day);
    const dayPrefs =
      day === 1 && prefs.neighborhood2 ? { ...prefs, neighborhood: prefs.neighborhood2 } : prefs;
    const nbContext = getNeighborhoodContext(
      dayPrefs.neighborhood,
      catalog.neighborhoods,
      cityCenter,
      catalog.cityName ?? 'Ankara',
    );
    const slotId: PlanSlotId = ref.slot ?? 'serbest';
    const cfg = getSlotConfig(slotId, dayPrefs, filters);
    let item: PlanBlockItem;
    let alternatives: PlanBlockItem[];

    if (ref.kind === 'p') {
      const place = catalog.places.find((p) => p.slug === ref.slug);
      if (!place) return null;
      const open = checkPlaceOpenForWindow(place.openingHours, dk, ref.startMin, ref.endMin);
      item = buildPlaceBlockItem(
        place,
        dayPrefs,
        dk,
        ref.startMin,
        ref.endMin,
        open.label,
        catalog.weather,
        base,
        citySlug,
      );
      const cats =
        slotId === 'serbest'
          ? place.category === 'gece-hayati'
            ? ['gece-hayati', 'kahve']
            : place.category === 'aktivite' || place.category === 'gezilecek'
              ? ['aktivite', 'gezilecek']
              : place.category === 'kahve'
                ? ['kahve', 'yemek']
                : ['yemek', 'kahve']
          : cfg.cats;
      alternatives = pickPlaceCandidatesForSlot(
        catalog,
        dayPrefs,
        cats,
        dk,
        ref.startMin,
        ref.endMin,
        item.geo,
        nbContext,
        allIds,
        base,
        { ...cfg.options, limit: MAX_ALTERNATIVES },
      );
    } else if (ref.kind === 'e') {
      const ev = catalog.events.find((e) => e.slug === ref.slug);
      if (!ev) return null;
      const geo = ev.venue.geo ?? nbContext.anchorGeo;
      const nbLabel =
        catalog.neighborhoods.find((n) => n.slug === ev.venue.neighborhood)?.name ??
        ev.venue.district;
      item = buildEventBlockItem(
        {
          event: ev,
          startMin: ref.startMin,
          endMin: ref.endMin,
          score: 100,
          geo,
          neighborhoodLabel: nbLabel,
        },
        dayPrefs,
        dk,
        catalog.weather,
        base,
        citySlug,
      );
      alternatives = uniqueItems(
        findEventCandidates(
          catalog,
          dayPrefs,
          dk,
          ref.startMin - 150,
          ref.startMin + 150,
          nbContext,
        )
          .filter((c) => c.event.slug !== ev.slug)
          .map((c) => buildEventBlockItem(c, dayPrefs, dk, catalog.weather, base, citySlug)),
        allIds,
      ).slice(0, MAX_ALTERNATIVES);
    } else {
      const movie = catalog.movies.find((m) => m.slug === ref.slug);
      if (!movie) return null;
      const st =
        movie.showtimes.find((s) => !ref.cinemaId || s.cinemaId === ref.cinemaId) ??
        movie.showtimes[0];
      const cinemaId = ref.cinemaId ?? st?.cinemaId ?? catalog.cinemaHalls?.[0]?.cinemaId;
      if (!cinemaId) return null;
      const loc = resolveCinemaLocation(cinemaId, catalog);
      item = buildMovieBlockItem(
        {
          movie,
          cinemaId,
          cinemaName:
            st?.cinemaName ?? getCinemaHallInfo(cinemaId, catalog.cinemaHalls)?.name ?? cinemaId,
          neighborhood: loc.neighborhood,
          neighborhoodLabel: loc.neighborhoodLabel,
          district: loc.district,
          geo: loc.geo,
          startMin: ref.startMin,
          endMin: ref.endMin,
          ...(st && isSafeHttpsUrl(st.ticketUrl) ? { ticketUrl: st.ticketUrl } : {}),
          score: 100,
        },
        dayPrefs,
        dk,
        catalog.weather,
        base,
        citySlug,
      );
      alternatives = uniqueItems(
        findMovieCandidates(
          catalog,
          dayPrefs,
          dk,
          ref.startMin - 150,
          ref.startMin + 150,
          nbContext,
        ).map((c) => buildMovieBlockItem(c, dayPrefs, dk, catalog.weather, base, citySlug)),
        allIds,
      ).slice(0, MAX_ALTERNATIVES);
    }

    rawBlocks.push({
      index: 0,
      day,
      slotId,
      roleLabel:
        slotId === 'serbest'
          ? ref.kind === 'e'
            ? 'Etkinlik'
            : ref.kind === 'm'
              ? 'Sinema seansı'
              : 'Durak'
          : cfg.label,
      selected: item,
      alternatives,
    });
  }
  if (rawBlocks.length === 0) return null;

  const days: PlanDayInfo[] = [];
  for (let d = 0; d < dayCount; d += 1) {
    const nb = d === 1 && prefs.neighborhood2 ? prefs.neighborhood2 : prefs.neighborhood;
    days.push(buildDayInfo(d, addIstanbulDays(dateKey, d), nb, catalog));
  }
  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return finalizePlan(prefs, days, rawBlocks, t1 - t0);
}
