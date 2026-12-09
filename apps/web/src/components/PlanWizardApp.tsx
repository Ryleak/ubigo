import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { EventItem, MovieItem, NeighborhoodItem, WeatherForecastData } from '../lib/data';
import { downloadIcsFile } from '../lib/ics';
import {
  addPlanBlock,
  buildPlan,
  movePlanBlock,
  rehydratePlan,
  removePlanBlock,
  withResolvedSecondNeighborhood,
} from '../lib/plan-itinerary';
import { PlanPlaceStore, shardIdsForPreferences, type PlanDataManifest } from '../lib/plan-loader';
import {
  BUDGET_OPTIONS,
  COMPANION_OPTIONS,
  DEFAULT_PLAN_PREFERENCES,
  DURATION_OPTIONS,
  FILTER_OPTIONS,
  INTEREST_OPTIONS,
  WHEN_OPTIONS,
  buildPlanCalendarInputs,
  buildPlanWhatsAppUrl,
  buildShortlistWhatsAppUrl,
  defaultFiltersFor,
  resolvePlanFilters,
  resolveShortlistEntries,
  swapPlanBlock,
  type BudgetLevel,
  type CompanionMode,
  type GeneratedPlan,
  type InterestOption,
  type PlanBlockItem,
  type PlanCatalog,
  type PlanDuration,
  type PlanFilterKey,
  type PlanPreferences,
  type PlanSlotId,
  type ShortlistCandidate,
  type WhenOption,
} from '../lib/planner';
import { shareOrCopyUrl } from '../lib/share';
import {
  buildShareCatalogIndex,
  buildSharedPlanUrl,
  buildShortlistUrl,
  encodeSharedPlanToken,
  parseSharedPlanToken,
  parseShortlistToken,
  readPlanShareTokens,
  validateSharedPlan,
  validateShortlist,
} from '../lib/share-url';
import PlanShortlist from './plan/PlanShortlist';
import PlanTimeline from './plan/PlanTimeline';
import { BTN_PRIMARY, BTN_SECONDARY, CHIP_BASE, CHIP_OFF, CHIP_ON, SELECT } from './plan/styles';

export interface PlanWizardAppProps {
  manifest: PlanDataManifest;
  events: readonly EventItem[];
  movies: readonly MovieItem[];
  neighborhoods: readonly NeighborhoodItem[];
  weather: WeatherForecastData | null;
  base: string;
  city?: string;
  cityName?: string;
}

const POPULAR_NEIGHBORHOODS = [
  'kizilay',
  'tunali-kavaklidere',
  'tunus-bestekar',
  'bahcelievler',
  'ayranci',
  'ulus',
  'gop-filistin',
] as const;

const PRESETS: ReadonlyArray<{ label: string; prefs: PlanPreferences }> = [
  {
    label: 'Bu akşam sevgilimle · Kızılay',
    prefs: {
      companion: 'date-ilk-bulusma',
      when: 'bu-aksam',
      budget: 2,
      neighborhood: 'kizilay',
      interest: 'etkinlik',
      duration: 'kisa',
    },
  },
  {
    label: 'Yarın tam gün · Tunalı',
    prefs: {
      companion: 'arkadas',
      when: 'yarin',
      budget: 2,
      neighborhood: 'tunali-kavaklidere',
      interest: 'aktivite',
      duration: 'tam-gun',
    },
  },
  {
    label: 'Hafta sonu misafirle · Ulus',
    prefs: {
      companion: 'misafir',
      when: 'hafta-sonu',
      budget: 2,
      neighborhood: 'ulus',
      interest: 'etkinlik',
      duration: 'hafta-sonu',
    },
  },
  {
    label: 'Salsa & bachata gecesi',
    prefs: {
      companion: 'gece-dans',
      when: 'bu-aksam',
      budget: 2,
      neighborhood: 'tunali-kavaklidere',
      interest: 'sadece-yemek',
      duration: 'kisa',
    },
  },
];

function chip(active: boolean, extra = ''): string {
  return `${CHIP_BASE} ${active ? CHIP_ON : CHIP_OFF} ${extra}`;
}

export default function PlanWizardApp({
  manifest,
  events,
  movies,
  neighborhoods,
  weather,
  base,
  city = 'ankara',
  cityName = 'Ankara',
}: PlanWizardAppProps) {
  const store = useMemo(() => new PlanPlaceStore(base, city, manifest), [base, city, manifest]);
  const emptyCatalog = useMemo<PlanCatalog>(
    () => ({ city, cityName, places: [], events, movies, neighborhoods, weather }),
    [city, cityName, events, movies, neighborhoods, weather],
  );

  const [prefs, setPrefs] = useState<PlanPreferences>(DEFAULT_PLAN_PREFERENCES);
  const [secondAuto, setSecondAuto] = useState(true);
  const [catalog, setCatalog] = useState<PlanCatalog>(emptyCatalog);
  const [plan, setPlan] = useState<GeneratedPlan | null>(null);
  const [loading, setLoading] = useState(true);
  const [sharedPlanBanner, setSharedPlanBanner] = useState(false);
  const [urlError, setUrlError] = useState('');
  const [statusMessage, setStatusMessage] = useState('');

  const [shortlistTitle, setShortlistTitle] = useState('Bu akşam kısa liste');
  const [shortlistItems, setShortlistItems] = useState<ShortlistCandidate[]>([]);
  const [shortlistShared, setShortlistShared] = useState(false);
  const [originUrl, setOriginUrl] = useState(`${base}/${city}/plan/`);
  const requestRef = useRef(0);

  const filters = resolvePlanFilters(prefs);
  const neighborhoodName = (slug: string | undefined) =>
    neighborhoods.find((n) => n.slug === slug)?.name ?? `Tüm ${cityName}`;

  function snapshotCatalog(): PlanCatalog {
    return { ...emptyCatalog, places: store.places };
  }

  function syncUrl(next: GeneratedPlan) {
    if (typeof window === 'undefined') return;
    const token = encodeSharedPlanToken(next);
    window.history.replaceState(null, '', `${window.location.pathname}?p=${token}`);
  }

  function seedShortlist(next: GeneratedPlan) {
    setShortlistItems((prev) => {
      if (prev.length > 0) return prev;
      const first = next.blocks[0];
      if (!first) return prev;
      return [first.selected, ...first.alternatives.slice(0, 2)].map((i) => ({
        kind: i.kind,
        slug: i.slug,
      }));
    });
  }

  async function regenerate(nextPrefs: PlanPreferences, options: { syncUrl?: boolean } = {}) {
    const id = ++requestRef.current;
    const resolved = withResolvedSecondNeighborhood(
      nextPrefs,
      neighborhoods,
      manifest.neighborhoodCounts,
    );
    setPrefs(resolved);
    setLoading(true);
    await store.ensure(shardIdsForPreferences(resolved, neighborhoods, manifest));
    if (id !== requestRef.current) return;
    const cat = snapshotCatalog();
    const next = buildPlan(cat, resolved, new Date(), base);
    setCatalog(cat);
    setPlan(next);
    setLoading(false);
    setSharedPlanBanner(false);
    seedShortlist(next);
    setStatusMessage(
      cat.places.length === 0
        ? 'Mekan verisi yüklenemedi. Bağlantını kontrol edip yeniden dene.'
        : `${next.blocks.length} duraklı plan ${next.generatedMs} ms içinde hazırlandı.`,
    );
    if (options.syncUrl !== false && next.blocks.length > 0) syncUrl(next);
  }

  function update(patch: Partial<PlanPreferences>) {
    // Reddedilen paylaşım uyarısı yalnız kullanıcı yeni bir seçim yapınca kapanır.
    setUrlError('');
    const next: PlanPreferences = { ...prefs, ...patch };
    if (patch.companion && patch.companion !== prefs.companion) {
      next.filters = defaultFiltersFor(patch.companion);
    }
    if (secondAuto && (patch.neighborhood || patch.duration)) delete next.neighborhood2;
    void regenerate(next);
  }

  function toggleFilter(key: PlanFilterKey) {
    update({ filters: { ...filters, [key]: !filters[key] } });
  }

  useEffect(() => {
    setOriginUrl(`${window.location.origin}${window.location.pathname}`);
    const tokens = readPlanShareTokens(window.location.search);

    if (tokens.mode === 'plan') {
      const parsed = parseSharedPlanToken(tokens.token);
      if (!parsed.ok) {
        setUrlError(parsed.error);
        void regenerate(DEFAULT_PLAN_PREFERENCES, { syncUrl: false });
        return;
      }
      const id = ++requestRef.current;
      void (async () => {
        const placeSlugs = parsed.blocks.filter((b) => b.kind === 'p').map((b) => b.slug);
        await Promise.all([
          store.ensureSlugs(placeSlugs),
          store.ensure(shardIdsForPreferences(parsed.preferences, neighborhoods, manifest)),
        ]);
        if (id !== requestRef.current) return;
        const cat = snapshotCatalog();
        const valid = validateSharedPlan(parsed, buildShareCatalogIndex(cat));
        const restored = valid.ok
          ? rehydratePlan(cat, valid.preferences, valid.dateKey, valid.blocks, base)
          : null;
        if (!valid.ok || !restored) {
          setUrlError(
            valid.ok ? 'Paylaşılan plandaki mekan veya etkinlik artık mevcut değil.' : valid.error,
          );
          void regenerate(DEFAULT_PLAN_PREFERENCES, { syncUrl: false });
          return;
        }
        setSecondAuto(!valid.preferences.neighborhood2);
        setPrefs(restored.preferences);
        setCatalog(cat);
        setPlan(restored);
        setLoading(false);
        setSharedPlanBanner(true);
        seedShortlist(restored);
      })();
      return;
    }

    if (tokens.mode === 'shortlist') {
      const parsed = parseShortlistToken(tokens.token);
      if (!parsed.ok) {
        setUrlError(parsed.error);
        void regenerate(DEFAULT_PLAN_PREFERENCES, { syncUrl: false });
        return;
      }
      void (async () => {
        await store.ensureSlugs(parsed.items.filter((i) => i.kind === 'p').map((i) => i.slug));
        const valid = validateShortlist(parsed, buildShareCatalogIndex(snapshotCatalog()));
        if (valid.ok) {
          setShortlistTitle(valid.title);
          setShortlistItems(valid.items);
          setShortlistShared(true);
        } else {
          setUrlError(valid.error);
        }
        await regenerate(DEFAULT_PLAN_PREFERENCES, { syncUrl: false });
      })();
      return;
    }

    // Bağlantıdan güvenli ön doldurma (katı izin listesi)
    const params = new URLSearchParams(window.location.search);
    const next: PlanPreferences = { ...DEFAULT_PLAN_PREFERENCES };
    const semt = params.get('semt');
    const mod = params.get('mod');
    const zaman = params.get('zaman');
    const butce = Number(params.get('butce'));
    const ilgi = params.get('ilgi');
    const sure = params.get('sure');
    if (semt && (semt === 'tumu' || neighborhoods.some((n) => n.slug === semt))) {
      next.neighborhood = semt;
    }
    if (mod && COMPANION_OPTIONS.some((c) => c.id === mod)) next.companion = mod as CompanionMode;
    if (zaman && WHEN_OPTIONS.some((w) => w.id === zaman)) next.when = zaman as WhenOption;
    if (butce === 1 || butce === 2 || butce === 3 || butce === 4) next.budget = butce;
    if (ilgi && INTEREST_OPTIONS.some((i) => i.id === ilgi)) next.interest = ilgi as InterestOption;
    if (sure && DURATION_OPTIONS.some((d) => d.id === sure)) next.duration = sure as PlanDuration;
    void regenerate(next, { syncUrl: false });
    // Yalnız ilk yüklemede çalışır.
  }, []);

  function applyPlanEdit(next: GeneratedPlan | null, message: string) {
    if (!next) {
      setStatusMessage('Bu blok için uygun ve açık bir mekan bulunamadı.');
      return;
    }
    setPlan(next);
    setSharedPlanBanner(false);
    setStatusMessage(message);
    syncUrl(next);
  }

  function handleToggleShortlist(item: PlanBlockItem) {
    const exists = shortlistItems.some((x) => x.kind === item.kind && x.slug === item.slug);
    if (exists) {
      setShortlistItems((prev) =>
        prev.filter((x) => !(x.kind === item.kind && x.slug === item.slug)),
      );
      setStatusMessage(`"${item.name}" kısa listeden çıkarıldı.`);
      return;
    }
    if (shortlistItems.length >= 8) {
      setStatusMessage('Kısa listeye en fazla 8 seçenek eklenebilir.');
      return;
    }
    setShortlistItems((prev) => [...prev, { kind: item.kind, slug: item.slug }]);
    setStatusMessage(`"${item.name}" kısa listeye eklendi.`);
  }

  function handleFillShortlistFromPlan() {
    if (!plan) return;
    const out: ShortlistCandidate[] = [];
    const seen = new Set<string>();
    for (const b of plan.blocks) {
      for (const it of [b.selected, ...b.alternatives.slice(0, 1)]) {
        const key = `${it.kind}:${it.slug}`;
        if (seen.has(key) || out.length >= 6) continue;
        seen.add(key);
        out.push({ kind: it.kind, slug: it.slug });
      }
    }
    setShortlistItems(out);
    setStatusMessage('Plan durakları ve alternatiflerden kısa liste oluşturuldu.');
  }

  const sharePlanUrl = useMemo(
    () => (plan && plan.blocks.length > 0 ? buildSharedPlanUrl(originUrl, plan) : originUrl),
    [originUrl, plan],
  );
  const whatsappPlanUrl = useMemo(
    () => (plan ? buildPlanWhatsAppUrl(plan, sharePlanUrl) : ''),
    [plan, sharePlanUrl],
  );
  const resolvedShortlist = useMemo(
    () => resolveShortlistEntries(catalog, shortlistItems, base),
    [catalog, shortlistItems, base],
  );
  const shortlistShareUrl = useMemo(
    () =>
      resolvedShortlist.length >= 2
        ? buildShortlistUrl(
            originUrl,
            shortlistTitle,
            resolvedShortlist.map((e) => ({ kind: e.kind, slug: e.slug })),
          )
        : originUrl,
    [originUrl, shortlistTitle, resolvedShortlist],
  );
  const whatsappShortlistUrl = useMemo(
    () => buildShortlistWhatsAppUrl(shortlistTitle, resolvedShortlist, shortlistShareUrl),
    [shortlistTitle, resolvedShortlist, shortlistShareUrl],
  );
  const shortlistKeys = useMemo(
    () => new Set(shortlistItems.map((s) => `${s.kind}:${s.slug}`)),
    [shortlistItems],
  );

  const duration = prefs.duration ?? 'kisa';

  return (
    <div class="space-y-8">
      {urlError && (
        <div
          role="alert"
          class="flex flex-col justify-between gap-3 rounded-2xl border border-[var(--color-accent)] bg-[var(--color-surface)] p-4 sm:flex-row sm:items-center"
        >
          <div>
            <p class="text-sm font-semibold text-[var(--color-ink)]">
              Paylaşılan bağlantı güvenlik nedeniyle reddedildi
            </p>
            <p class="mt-0.5 text-sm text-[var(--color-muted)]">{urlError}</p>
          </div>
          <button
            type="button"
            onClick={() => {
              setUrlError('');
              window.history.replaceState(null, '', window.location.pathname);
            }}
            class={BTN_SECONDARY}
          >
            Uyarıyı kapat
          </button>
        </div>
      )}

      {sharedPlanBanner && plan && (
        <div class="flex flex-col justify-between gap-3 rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface-alt)] p-4 sm:flex-row sm:items-center">
          <div>
            <p class="text-sm font-semibold text-[var(--color-ink)]">
              Paylaşılan Plan Görüntüleniyor · {plan.dateLabel}
            </p>
            <p class="text-sm text-[var(--color-muted)]">
              Durakları “Değiştir” ile düzenleyebilir ya da takvimine ekleyebilirsin.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setSharedPlanBanner(false);
              window.history.replaceState(null, '', window.location.pathname);
            }}
            class={BTN_SECONDARY}
          >
            Kendi planını düzenle
          </button>
        </div>
      )}

      <section aria-label="Hızlı plan şablonları" class="space-y-2">
        <p class="text-sm font-medium text-[var(--color-muted)]">Hızlı başla</p>
        <div class="rail -mx-4 gap-2 px-4 sm:mx-0 sm:px-0">
          {PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => {
                setSecondAuto(true);
                void regenerate(preset.prefs);
              }}
              class={`${chip(false)} shrink-0 rounded-full`}
            >
              {preset.label}
            </button>
          ))}
        </div>
      </section>

      <section aria-label="Plan sihirbazı" class="space-y-7">
        <fieldset class="space-y-3">
          <legend class="mb-3 text-lg font-semibold text-[var(--color-ink)]">1. Kiminle?</legend>
          <div class="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
            {COMPANION_OPTIONS.map((opt) => {
              const active = prefs.companion === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => update({ companion: opt.id })}
                  class={chip(
                    active,
                    'flex min-h-14 flex-col items-start justify-center py-2 text-left',
                  )}
                >
                  <span class="text-sm font-semibold leading-tight">{opt.label}</span>
                  <span
                    class={`mt-0.5 text-xs leading-tight ${active ? '' : 'text-[var(--color-muted)]'}`}
                  >
                    {opt.hint}
                  </span>
                </button>
              );
            })}
          </div>
        </fieldset>

        <div class="grid grid-cols-1 gap-7 lg:grid-cols-2">
          <fieldset class="space-y-3">
            <legend class="mb-3 text-lg font-semibold text-[var(--color-ink)]">2. Ne kadar?</legend>
            <div class="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {DURATION_OPTIONS.map((opt) => {
                const active = duration === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => update({ duration: opt.id })}
                    class={chip(
                      active,
                      'flex min-h-14 flex-col items-start justify-center py-2 text-left',
                    )}
                  >
                    <span class="text-sm font-semibold">{opt.label}</span>
                    <span class={`text-xs ${active ? '' : 'text-[var(--color-muted)]'}`}>
                      {opt.hint}
                    </span>
                  </button>
                );
              })}
            </div>
          </fieldset>

          <fieldset class="space-y-3">
            <legend class="mb-3 text-lg font-semibold text-[var(--color-ink)]">3. Ne zaman?</legend>
            {duration === 'hafta-sonu' ? (
              <p class="text-sm text-[var(--color-muted)]">
                Hafta sonu planı en yakın Cumartesi ve Pazar için hazırlanır.
              </p>
            ) : (
              <div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {WHEN_OPTIONS.map((opt) => {
                  const active = prefs.when === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => update({ when: opt.id })}
                      class={chip(active, 'font-semibold')}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            )}
          </fieldset>
        </div>

        <fieldset class="space-y-3">
          <legend class="mb-3 text-lg font-semibold text-[var(--color-ink)]">4. Bütçe?</legend>
          <div class="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:max-w-2xl">
            {BUDGET_OPTIONS.map((opt) => {
              const active = prefs.budget === opt.level;
              return (
                <button
                  key={opt.level}
                  type="button"
                  aria-pressed={active}
                  onClick={() => update({ budget: opt.level as BudgetLevel })}
                  class={chip(active, 'flex min-h-11 flex-col items-center justify-center py-1.5')}
                >
                  <span class="text-sm font-semibold">{opt.symbol}</span>
                  <span class={`text-xs ${active ? '' : 'text-[var(--color-muted)]'}`}>
                    {opt.label}
                  </span>
                </button>
              );
            })}
          </div>
        </fieldset>

        <fieldset class="space-y-3">
          <legend class="mb-3 text-lg font-semibold text-[var(--color-ink)]">5. Nerede?</legend>
          <div class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:max-w-2xl">
            <div>
              <label
                for="plan-semt-select"
                class="block text-sm font-medium text-[var(--color-muted)]"
              >
                {duration === 'hafta-sonu' ? 'Cumartesi semti' : 'Semt'}
              </label>
              <select
                id="plan-semt-select"
                value={prefs.neighborhood}
                onChange={(e) =>
                  update({ neighborhood: (e.currentTarget as HTMLSelectElement).value })
                }
                class={`mt-1 ${SELECT}`}
              >
                <option value="tumu">Tüm {cityName}</option>
                {neighborhoods.map((n) => (
                  <option key={n.slug} value={n.slug}>
                    {n.name} ({n.district})
                  </option>
                ))}
              </select>
            </div>
            {duration === 'hafta-sonu' && (
              <div>
                <label
                  for="plan-semt2-select"
                  class="block text-sm font-medium text-[var(--color-muted)]"
                >
                  Pazar semti
                </label>
                <select
                  id="plan-semt2-select"
                  value={secondAuto ? '' : (prefs.neighborhood2 ?? '')}
                  onChange={(e) => {
                    const value = (e.currentTarget as HTMLSelectElement).value;
                    const next: PlanPreferences = { ...prefs };
                    if (value) next.neighborhood2 = value;
                    else delete next.neighborhood2;
                    setSecondAuto(!value);
                    void regenerate(next);
                  }}
                  class={`mt-1 ${SELECT}`}
                >
                  <option value="">Otomatik ({neighborhoodName(prefs.neighborhood2)})</option>
                  {neighborhoods
                    .filter((n) => n.slug !== prefs.neighborhood)
                    .map((n) => (
                      <option key={n.slug} value={n.slug}>
                        {n.name} ({n.district})
                      </option>
                    ))}
                </select>
              </div>
            )}
          </div>
          <div class="flex flex-wrap gap-2">
            {POPULAR_NEIGHBORHOODS.filter((slug) => neighborhoods.some((n) => n.slug === slug)).map(
              (slug) => {
                const active = prefs.neighborhood === slug;
                return (
                  <button
                    key={slug}
                    type="button"
                    aria-pressed={active}
                    onClick={() => update({ neighborhood: slug })}
                    class={chip(active, 'rounded-full')}
                  >
                    {neighborhoodName(slug)}
                  </button>
                );
              },
            )}
          </div>
        </fieldset>

        <fieldset class="space-y-3">
          <legend class="mb-3 text-lg font-semibold text-[var(--color-ink)]">6. İlgi?</legend>
          <div class="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {INTEREST_OPTIONS.map((opt) => {
              const active = prefs.interest === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => update({ interest: opt.id })}
                  class={chip(
                    active,
                    'flex min-h-14 flex-col items-start justify-center py-2 text-left',
                  )}
                >
                  <span class="text-sm font-semibold">{opt.label}</span>
                  <span
                    class={`text-xs leading-tight ${active ? '' : 'text-[var(--color-muted)]'}`}
                  >
                    {opt.hint}
                  </span>
                </button>
              );
            })}
          </div>
        </fieldset>

        <fieldset class="space-y-3">
          <legend class="mb-3 text-lg font-semibold text-[var(--color-ink)]">7. Tercihler</legend>
          <div class="flex flex-wrap gap-2">
            {FILTER_OPTIONS.map((opt) => {
              const active = filters[opt.id];
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleFilter(opt.id)}
                  class={chip(active, 'rounded-full')}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </fieldset>

        <div class="flex flex-col gap-3 border-t border-[var(--color-border)] pt-4 sm:flex-row sm:items-center sm:justify-between">
          <p class="text-sm text-[var(--color-muted)]" role="status" aria-live="polite">
            {loading
              ? 'Mekanlar yükleniyor…'
              : statusMessage ||
                (plan ? `Açık saatler, bütçe ve mesafe denetlendi (${plan.generatedMs} ms).` : '')}
          </p>
          <button
            type="button"
            onClick={() => void regenerate(prefs)}
            class={BTN_PRIMARY}
            disabled={loading && !plan}
          >
            Planı Oluştur
          </button>
        </div>
      </section>

      <section aria-labelledby="plan-cikti-baslik" class="space-y-4" aria-busy={loading}>
        {!plan ? (
          <p class="rounded-2xl border border-[var(--color-border)] p-4 text-sm text-[var(--color-muted)]">
            Plan hazırlanıyor…
          </p>
        ) : (
          <>
            <div class="flex flex-col gap-4 rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-4 sm:p-5 lg:flex-row lg:items-center lg:justify-between">
              <div class="min-w-0 space-y-1">
                <p class="text-sm text-[var(--color-muted)]">
                  {plan.dateLabel} · {plan.summary}
                </p>
                <h2
                  id="plan-cikti-baslik"
                  class="text-xl font-semibold tracking-tight text-[var(--color-ink)] sm:text-2xl"
                >
                  {plan.title}
                </h2>
                {plan.hasRainWarning && prefs.companion !== 'yagmurlu' && (
                  <button
                    type="button"
                    onClick={() => update({ companion: 'yagmurlu' })}
                    class="min-h-10 text-sm font-medium text-[var(--color-accent-ink)] hover:underline"
                  >
                    Yağış bekleniyor: kapalı mekanlara geç
                  </button>
                )}
              </div>

              <div class="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const ok = downloadIcsFile(
                      `ubigo-${city}-plan-${plan.dateKey}.ics`,
                      buildPlanCalendarInputs(plan, cityName),
                    );
                    if (ok) setStatusMessage('Plan .ics takvim dosyası olarak indirildi.');
                  }}
                  class={BTN_SECONDARY}
                >
                  Takvime Ekle (.ics)
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    syncUrl(plan);
                    const res = await shareOrCopyUrl(plan.title, plan.summary, sharePlanUrl);
                    if (res.message) setStatusMessage(res.message);
                  }}
                  class={BTN_SECONDARY}
                >
                  Bağlantıyı kopyala
                </button>
                <a
                  href={whatsappPlanUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  class={BTN_SECONDARY}
                >
                  WhatsApp’ta Paylaş ↗
                </a>
              </div>
            </div>

            {plan.blocks.length === 0 ? (
              <p class="rounded-2xl border border-[var(--color-border)] p-4 text-sm text-[var(--color-muted)]">
                Bu seçimlere uygun açık mekan bulunamadı. Semti “Tüm {cityName}” yap ya da
                tercihleri gevşet.
              </p>
            ) : (
              <PlanTimeline
                plan={plan}
                shortlistKeys={shortlistKeys}
                onSwap={(idx, altId) => {
                  const next = swapPlanBlock(plan, idx, altId);
                  applyPlanEdit(
                    next,
                    `${idx + 1}. durak "${next.blocks[idx]?.selected.name ?? ''}" olarak güncellendi.`,
                  );
                }}
                onMove={(idx, dir) =>
                  applyPlanEdit(
                    movePlanBlock(plan, idx, dir, weather),
                    `${idx + 1}. durak ${dir < 0 ? 'yukarı' : 'aşağı'} taşındı.`,
                  )
                }
                onRemove={(idx) =>
                  applyPlanEdit(removePlanBlock(plan, idx), `${idx + 1}. durak plandan çıkarıldı.`)
                }
                onAdd={(day: number, slot: PlanSlotId) =>
                  applyPlanEdit(addPlanBlock(catalog, plan, day, slot, base), 'Yeni blok eklendi.')
                }
                onToggleShortlist={handleToggleShortlist}
              />
            )}
          </>
        )}
      </section>

      <PlanShortlist
        title={shortlistTitle}
        onTitleChange={setShortlistTitle}
        entries={resolvedShortlist}
        shared={shortlistShared}
        shareUrl={shortlistShareUrl}
        whatsappUrl={whatsappShortlistUrl}
        onFillFromPlan={handleFillShortlistFromPlan}
        onRemove={(item) =>
          setShortlistItems((prev) =>
            prev.filter((x) => !(x.kind === item.kind && x.slug === item.slug)),
          )
        }
        onStatus={setStatusMessage}
      />
    </div>
  );
}
