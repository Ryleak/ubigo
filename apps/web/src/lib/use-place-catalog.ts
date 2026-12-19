import { useEffect, useMemo, useState } from 'preact/hooks';
import type { ExplorePlace, NeighborhoodItem } from './data';
import { loadCatalogShard, selectShards, type CatalogManifest } from './place-catalog';
import { neighborhoodSlugs } from './semt';

export interface PlaceCatalogOptions {
  /** Sayfaya gömülü öne çıkan kayıtlar; aynı kayıt katalogda da varsa bunlar esastır. */
  featured: readonly ExplorePlace[];
  manifest: CatalogManifest;
  neighborhoods: readonly NeighborhoodItem[];
  base: string;
  city: string;
  /** 'tumu' ya da tek kategori. */
  category: string;
  /** 'tumu' ya da virgüllü semt listesi. */
  neighborhood: string;
  /** Katalog ancak true olunca indirilir. */
  enabled: boolean;
}

/** Geniş kataloğun parçalarını etkin süzgece göre tembel yükler ve öne çıkanlarla birleştirir. */
export function usePlaceCatalog({
  featured,
  manifest,
  neighborhoods,
  base,
  city,
  category,
  neighborhood,
  enabled,
}: PlaceCatalogOptions) {
  const neighborhoodMap = useMemo(
    () => new Map(neighborhoods.map((n) => [n.slug, n])),
    [neighborhoods],
  );
  const [catalogPlaces, setCatalogPlaces] = useState<ExplorePlace[]>([]);
  const [loadedShards, setLoadedShards] = useState<ReadonlySet<string>>(() => new Set());
  const [status, setStatus] = useState<'idle' | 'loading' | 'error'>('idle');

  const places = useMemo(() => {
    if (catalogPlaces.length === 0) return featured;
    const seen = new Set(featured.map((p) => p.slug));
    const merged = [...featured];
    for (const p of catalogPlaces) {
      if (!seen.has(p.slug)) {
        seen.add(p.slug);
        merged.push(p);
      }
    }
    return merged;
  }, [featured, catalogPlaces]);

  useEffect(() => {
    if (!enabled || manifest.shards.length === 0) return;
    const categoryOpt = category !== 'tumu' ? { categories: [category] } : {};
    const picked = neighborhoodSlugs(neighborhood);
    const candidates =
      picked.length === 0
        ? selectShards(manifest, categoryOpt)
        : picked.flatMap((slug) => selectShards(manifest, { ...categoryOpt, neighborhood: slug }));
    const wanted = [...new Map(candidates.map((s) => [s.file, s])).values()].filter(
      (s) => !loadedShards.has(s.file),
    );
    if (wanted.length === 0) return;
    let cancelled = false;
    setStatus('loading');
    const load = () =>
      Promise.all(
        wanted.map((s) => loadCatalogShard(base, city, s, manifest.version, neighborhoodMap)),
      )
        .then((lists) => {
          if (cancelled) return;
          setCatalogPlaces((prev) => [...prev, ...lists.flat()]);
          setLoadedShards((prev) => new Set([...prev, ...wanted.map((s) => s.file)]));
          setStatus('idle');
        })
        .catch(() => {
          if (!cancelled) setStatus('error');
        });
    // İlk boyamayı bekletmemek için boşta kalınca başlat.
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
    };
    if (typeof w.requestIdleCallback === 'function') {
      w.requestIdleCallback(() => void load(), { timeout: 1200 });
    } else {
      window.setTimeout(() => void load(), 50);
    }
    return () => {
      cancelled = true;
      setStatus('idle');
    };
  }, [enabled, category, neighborhood, manifest, loadedShards]);

  return { places, status };
}
