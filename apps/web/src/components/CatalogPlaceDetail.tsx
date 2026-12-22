import { useEffect, useMemo, useState } from 'preact/hooks';
import PlaceActions from './PlaceActions';
import type { ExplorePlace, NeighborhoodItem } from '../lib/data';
import { buildDirectionsLinks, buildGooglePlaceUrl } from '../lib/geo';
import { CATEGORY_LABELS, MOOD_LABELS, formatPriceLevel } from '../lib/labels';
import { loadCatalogShard, type CatalogManifest } from '../lib/place-catalog';

export interface CatalogPlaceDetailProps {
  manifest: CatalogManifest;
  neighborhoods: readonly NeighborhoodItem[];
  base: string;
  city?: string;
  cityName?: string;
  reportFormUrl?: string;
}

const ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+){0,30}$/;
const SHARD_RE = /^[a-z0-9-]{2,60}$/;

type State =
  | { status: 'loading' }
  | { status: 'missing' }
  | { status: 'error' }
  | { status: 'ready'; place: ExplorePlace };

/**
 * OSM geniş katalog kaydı için tek, statik detay sayfası (`/<şehir>/yer/?id=...`).
 * Binlerce kayıt için ayrı statik sayfa üretmek yerine kayıt shard'dan istemcide okunur.
 */
export default function CatalogPlaceDetail({
  manifest,
  neighborhoods,
  base,
  city = 'ankara',
  cityName = 'Ankara',
  reportFormUrl,
}: CatalogPlaceDetailProps) {
  const [state, setState] = useState<State>({ status: 'loading' });
  const nbMap = useMemo(() => new Map(neighborhoods.map((n) => [n.slug, n])), [neighborhoods]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const id = params.get('id') ?? '';
    const shardHint = params.get('k') ?? '';
    if (!ID_RE.test(id)) {
      setState({ status: 'missing' });
      return;
    }
    const hinted = SHARD_RE.test(shardHint)
      ? manifest.shards.filter((s) => s.file === `${shardHint}.json`)
      : [];
    const rest = manifest.shards.filter((s) => !hinted.includes(s));
    let cancelled = false;

    (async () => {
      for (const shard of [...hinted, ...rest]) {
        const list = await loadCatalogShard(base, city, shard, manifest.version, nbMap);
        const found = list.find((p) => p.slug === id);
        if (found) {
          if (!cancelled) {
            setState({ status: 'ready', place: found });
            document.title = `${found.name} — ${cityName} | Ubigo`;
          }
          return;
        }
      }
      if (!cancelled) setState({ status: 'missing' });
    })().catch(() => {
      if (!cancelled) setState({ status: 'error' });
    });

    return () => {
      cancelled = true;
    };
  }, [manifest, base, city, cityName, nbMap]);

  if (state.status === 'loading') {
    return (
      <p role="status" class="py-16 text-center text-sm text-[var(--color-muted)]">
        Mekan bilgisi yükleniyor…
      </p>
    );
  }

  if (state.status !== 'ready') {
    return (
      <div class="rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-8 text-center">
        <h1 class="text-xl font-semibold text-[var(--color-ink)]">
          {state.status === 'error' ? 'Mekan bilgisi yüklenemedi' : 'Mekan bulunamadı'}
        </h1>
        <p class="mt-2 text-sm text-[var(--color-muted)]">
          Bağlantı eski olabilir ya da kayıt artık yayında değil.
        </p>
        <a
          href={`${base}/${city}/kesfet/`}
          class="mt-4 inline-flex h-10 items-center rounded-lg bg-[var(--color-ink)] px-4 text-sm font-medium text-[var(--color-canvas)]"
        >
          Keşfet'e dön
        </a>
      </div>
    );
  }

  const { place } = state;
  const directions = buildDirectionsLinks(place.geo, place.name, place.address);
  const categoryLabel = CATEGORY_LABELS[place.category] ?? place.category;
  const osmUrl = place.osmId ? `https://www.openstreetmap.org/${place.osmId}` : undefined;
  const linkClass =
    'inline-flex h-10 items-center rounded-lg border border-[var(--color-border)] px-3 text-sm font-medium text-[var(--color-ink)] hover:border-[var(--color-ink)]';

  return (
    <article class="space-y-6">
      <header class="space-y-2">
        <p class="text-sm text-[var(--color-muted)]">
          <a href={`${base}/${city}/kesfet/?kategori=${place.category}`} class="hover:underline">
            {categoryLabel}
          </a>{' '}
          ·{' '}
          <a href={`${base}/${city}/kesfet/?semt=${place.neighborhood}`} class="hover:underline">
            {place.neighborhoodLabel}
          </a>
          {place.district && place.district !== place.neighborhoodLabel
            ? ` · ${place.district}`
            : ''}
        </p>
        <h1 class="text-3xl font-semibold tracking-tight text-[var(--color-ink)] sm:text-4xl">
          {place.name}
        </h1>
        <p class="text-base text-[var(--color-muted)]">{place.summary}</p>
        <p class="flex flex-wrap gap-x-3 gap-y-1 text-sm text-[var(--color-ink)]">
          <span>{formatPriceLevel(place.priceLevel)}</span>
          {place.subcategories.map((s) => (
            <span key={s} class="text-[var(--color-muted)]">
              {s}
            </span>
          ))}
        </p>
      </header>

      <PlaceActions
        slug={place.slug}
        name={place.name}
        openingHours={place.openingHours}
        base={base}
        city={city}
        cityName={cityName}
      />

      <dl class="grid gap-4 rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5 text-sm sm:grid-cols-2">
        <div>
          <dt class="font-medium text-[var(--color-muted)]">Adres</dt>
          <dd class="mt-1 text-[var(--color-ink)]">{place.address}</dd>
        </div>
        <div>
          <dt class="font-medium text-[var(--color-muted)]">Çalışma saatleri</dt>
          <dd class="mt-1 text-[var(--color-ink)]">
            {place.openingHours ?? 'Bilgi yok; gitmeden önce kontrol et.'}
          </dd>
        </div>
        {place.tags.length > 0 && (
          <div class="sm:col-span-2">
            <dt class="font-medium text-[var(--color-muted)]">Uygun olduğu durumlar</dt>
            <dd class="mt-1 text-[var(--color-ink)]">
              {place.tags
                .map((t) => MOOD_LABELS[t])
                .filter(Boolean)
                .join(', ') || '—'}
            </dd>
          </div>
        )}
      </dl>

      <section aria-label="Yol tarifi ve bağlantılar" class="flex flex-wrap gap-2">
        <a href={directions.google} target="_blank" rel="noopener noreferrer" class={linkClass}>
          Google Haritalar Yol Tarifi ↗
        </a>
        <a
          href={buildGooglePlaceUrl(place.geo, place.name, place.address)}
          target="_blank"
          rel="noopener noreferrer"
          class={linkClass}
        >
          Google puanı ve yorumlar ↗
        </a>
        <a href={directions.apple} target="_blank" rel="noopener noreferrer" class={linkClass}>
          Apple Harita ↗
        </a>
        <a href={directions.yandex} target="_blank" rel="noopener noreferrer" class={linkClass}>
          Yandex Harita ↗
        </a>
        {place.website && (
          <a href={place.website} target="_blank" rel="noopener noreferrer" class={linkClass}>
            Web sitesi ↗
          </a>
        )}
        {place.instagram && (
          <a href={place.instagram} target="_blank" rel="noopener noreferrer" class={linkClass}>
            Instagram ↗
          </a>
        )}
      </section>

      <footer class="space-y-1 border-t border-[var(--color-border)] pt-4 text-xs text-[var(--color-muted)]">
        <p>
          Bu kayıt OpenStreetMap verisinden otomatik derlendi; editör tarafından henüz incelenmedi.{' '}
          {osmUrl && (
            <a href={osmUrl} target="_blank" rel="noopener noreferrer" class="underline">
              © OpenStreetMap katkıcıları (ODbL)
            </a>
          )}
        </p>
        {reportFormUrl && (
          <p>
            Bilgi yanlış ya da mekan kapanmış mı?{' '}
            <a href={reportFormUrl} target="_blank" rel="noopener noreferrer" class="underline">
              Bize bildir ↗
            </a>
          </p>
        )}
      </footer>
    </article>
  );
}
