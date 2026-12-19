import type { ComponentType } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import type { PlacesMapProps } from './PlacesMap';

/** Harita kitaplığını yalnız harita açılınca indirir. */
export default function LazyMap(props: PlacesMapProps) {
  const [MapComponent, setMapComponent] = useState<ComponentType<PlacesMapProps> | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    import('./PlacesMap')
      .then((mod) => {
        if (!cancelled) setMapComponent(() => mod.default);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (MapComponent) return <MapComponent {...props} />;
  return (
    <p class="rounded-2xl border border-[var(--color-border)] p-10 text-center text-sm text-[var(--color-muted)]">
      {failed ? 'Harita yüklenemedi. Liste görünümünü kullan.' : 'Harita yükleniyor…'}
    </p>
  );
}
