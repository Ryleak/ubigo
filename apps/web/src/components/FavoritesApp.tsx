import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { ExplorePlace } from '../lib/data';
import LazyMap from './LazyMap';
import Pagination from './Pagination';
import ViewToggle, { type ListView } from './ViewToggle';
import { usePagination } from '../lib/use-pagination';
import { CATEGORY_LABELS, formatPriceLevel } from '../lib/labels';
import {
  parseFavoritesJson,
  readFavorites,
  serializeFavoritesExport,
  writeFavorites,
} from '../lib/favorites';
import { ANKARA_CENTER, formatDistance, haversineKm, type Geo } from '../lib/geo';
import { placeToMapItem } from '../lib/map-items';
import { isPlaceOpenNow } from '../lib/opening-hours';

export interface FavoritesAppProps {
  places: readonly ExplorePlace[];
  base: string;
  city?: string;
  cityCenter?: Geo;
}

export default function FavoritesApp({
  places,
  base,
  city = 'ankara',
  cityCenter = ANKARA_CENTER,
}: FavoritesAppProps) {
  const validSlugs = useMemo(() => new Set(places.map((p) => p.slug)), [places]);
  const placeBySlug = useMemo(() => new Map(places.map((p) => [p.slug, p])), [places]);

  const [slugs, setSlugs] = useState<string[]>([]);
  const [view, setView] = useState<ListView>('liste');
  const [hydrated, setHydrated] = useState(false);
  const [now, setNow] = useState<Date>(() => new Date('2026-12-08T12:00:00+03:00'));
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setNow(new Date());
    setSlugs(readFavorites(validSlugs, city));
    setHydrated(true);
  }, [validSlugs, city]);

  const savedPlaces = useMemo(
    () => slugs.map((s) => placeBySlug.get(s)).filter((p): p is ExplorePlace => p !== undefined),
    [slugs, placeBySlug],
  );

  const mapItems = useMemo(
    () => savedPlaces.map((p) => placeToMapItem(p, base, city)),
    [savedPlaces, base, city],
  );

  const { page, pages, visible, topRef, goToPage } = usePagination(savedPlaces, '', hydrated);

  function handleRemove(slug: string) {
    const next = writeFavorites(
      slugs.filter((s) => s !== slug),
      city,
    );
    setSlugs(next);
    setStatusMessage('Mekan favorilerden çıkarıldı.');
    setErrorMessage('');
  }

  function handleClearAll() {
    if (!confirmClear) {
      setConfirmClear(true);
      return;
    }
    writeFavorites([], city);
    setSlugs([]);
    setConfirmClear(false);
    setStatusMessage('Tüm favoriler temizlendi.');
    setErrorMessage('');
  }

  function handleExportJson() {
    const json = serializeFavoritesExport(slugs, new Date(), city);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `ubigo-${city}-favoriler.json`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    setStatusMessage(`${savedPlaces.length} favori mekan JSON olarak dışa aktarıldı.`);
    setErrorMessage('');
  }

  async function handleImportFile(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;

    if (file.size > 200_000) {
      setErrorMessage('Dosya boyutu çok büyük (en fazla 200 KB).');
      setStatusMessage('');
      return;
    }

    try {
      const text = await file.text();
      const parsed = parseFavoritesJson(text, validSlugs, city);
      if (!parsed.ok) {
        setErrorMessage(parsed.error);
        setStatusMessage('');
        return;
      }

      const merged = writeFavorites([...slugs, ...parsed.slugs], city);
      setSlugs(merged);
      const ignoredNote =
        parsed.ignoredCount > 0 ? ` (${parsed.ignoredCount} bilinmeyen kayıt atlandı)` : '';
      setStatusMessage(`${parsed.slugs.length} mekan favorilere aktarıldı${ignoredNote}.`);
      setErrorMessage('');
    } catch {
      setErrorMessage('Dosya okunamadı.');
      setStatusMessage('');
    }
  }

  return (
    <div class="space-y-6">
      {/* Toolbar: Export / Import / Clear */}
      <section
        aria-label="Favori listesi işlemleri"
        class="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-4"
      >
        <div class="text-sm text-[var(--color-muted)]">
          {hydrated ? (
            <span>
              Tarayıcında{' '}
              <strong class="font-semibold text-[var(--color-ink)]">{savedPlaces.length}</strong>{' '}
              favori mekan kayıtlı · Yalnızca bu cihazda saklanır
            </span>
          ) : (
            <span>Favoriler yükleniyor...</span>
          )}
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={savedPlaces.length === 0}
            onClick={handleExportJson}
            class="inline-flex min-h-10 items-center rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-alt)] px-3.5 text-sm font-medium text-[var(--color-ink)] hover:border-[var(--color-ink)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            JSON Dışa Aktar
          </button>

          <label class="inline-flex min-h-10 cursor-pointer items-center rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-alt)] px-3.5 text-sm font-medium text-[var(--color-ink)] hover:border-[var(--color-ink)]">
            <span>JSON İçe Aktar</span>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleImportFile}
              class="sr-only"
            />
          </label>

          {savedPlaces.length > 0 && (
            <button
              type="button"
              onClick={handleClearAll}
              class={`inline-flex min-h-10 items-center rounded-xl border px-3.5 text-sm font-medium transition-colors ${
                confirmClear
                  ? 'border-[var(--color-ink)] bg-[var(--color-ink)] text-[var(--color-canvas)]'
                  : 'border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-muted)] hover:border-[var(--color-ink)] hover:text-[var(--color-ink)]'
              }`}
            >
              {confirmClear ? 'Emin misin? Onayla' : 'Tümünü Temizle'}
            </button>
          )}
        </div>
      </section>

      {statusMessage && (
        <p
          role="status"
          aria-live="polite"
          class="rounded-xl bg-[var(--color-free-soft)] px-4 py-2.5 text-xs font-semibold text-[var(--color-free-ink)]"
        >
          {statusMessage}
        </p>
      )}
      {errorMessage && (
        <p
          role="alert"
          class="rounded-xl bg-[var(--color-accent-soft)] px-4 py-2.5 text-xs font-semibold text-[var(--color-accent-ink)]"
        >
          {errorMessage}
        </p>
      )}

      {savedPlaces.length > 0 && (
        <div class="flex justify-end">
          <ViewToggle view={view} onChange={setView} />
        </div>
      )}

      {/* List or Empty state */}
      {hydrated && savedPlaces.length === 0 ? (
        <div class="rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-8 text-center">
          <h2 class="text-lg font-semibold text-[var(--color-ink)]">Henüz favori mekanın yok</h2>
          <p class="mt-1 text-sm text-[var(--color-muted)]">
            Keşfet sayfasında veya mekan detaylarında beğendiğin yerleri kaydedebilir, istediğin
            zaman JSON olarak yedekleyebilirsin.
          </p>
          <a
            href={`${base}/${city}/kesfet/`}
            class="mt-4 inline-flex min-h-10 items-center rounded-xl bg-[var(--color-accent)] px-5 text-sm font-semibold text-[var(--color-on-accent)] hover:bg-[var(--color-accent-hover)]"
          >
            Mekanları Keşfet
          </a>
        </div>
      ) : view === 'harita' ? (
        <LazyMap items={mapItems} favorites={slugs} onToggleFavorite={handleRemove} />
      ) : (
        <div ref={topRef} class="scroll-mt-24 space-y-8">
          <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {visible.map((place) => {
              const openStatus = isPlaceOpenNow(place.openingHours, now);
              const detailUrl = `${base}/${city}/mekan/${place.slug}/`;
              const dist = formatDistance(haversineKm(cityCenter, place.geo));

              return (
                <article
                  key={place.slug}
                  class="relative flex h-full flex-col rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-4 transition-colors hover:border-[var(--color-ink)]"
                >
                  <div class="flex items-start justify-between gap-3">
                    <div class="min-w-0">
                      <p class="truncate text-sm text-[var(--color-muted)]">
                        {CATEGORY_LABELS[place.category] ?? place.category},{' '}
                        {place.neighborhoodLabel}
                      </p>
                      <h3 class="mt-0.5 line-clamp-2 text-lg leading-snug font-semibold text-[var(--color-ink)]">
                        <a href={detailUrl} class="after:absolute after:inset-0 after:rounded-2xl">
                          {place.name}
                        </a>
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemove(place.slug)}
                      aria-label={`Çıkar: ${place.name}`}
                      class="relative z-10 -mt-1 -mr-1 inline-flex h-10 shrink-0 items-center rounded-lg px-2.5 text-sm font-medium text-[var(--color-muted)] hover:bg-[var(--color-surface-alt)] hover:text-[var(--color-ink)]"
                    >
                      Çıkar
                    </button>
                  </div>
                  <p class="mt-2 line-clamp-2 text-sm leading-relaxed text-[var(--color-muted)]">
                    {place.summary}
                  </p>
                  <div class="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 pt-4 text-sm text-[var(--color-muted)]">
                    <span class="font-medium text-[var(--color-ink)]">{dist}</span>
                    <span>{formatPriceLevel(place.priceLevel)}</span>
                    {openStatus.status !== 'unknown' && (
                      <span
                        class={
                          openStatus.status === 'open'
                            ? 'font-medium text-[var(--color-free-ink)]'
                            : ''
                        }
                      >
                        {openStatus.label}
                      </span>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
          <Pagination page={page} pages={pages} onChange={goToPage} label="Favori sayfaları" />
        </div>
      )}
    </div>
  );
}
