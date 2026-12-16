import { useState } from 'preact/hooks';
import type { MapItem } from '../lib/map-items';
import LazyMap from './LazyMap';

/** Rota haritası; dış karo sunucusuna ancak düğmeye basılınca bağlanılır (ADR 0003). */
export default function RouteMap({ items }: { items: readonly MapItem[] }) {
  const [open, setOpen] = useState(false);
  return (
    <div class="space-y-3">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        class="inline-flex h-11 items-center rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] px-4 text-sm font-medium text-[var(--color-ink)] hover:border-[var(--color-ink)]"
      >
        {open ? 'Haritayı kapat' : 'Durakları haritada gör'}
      </button>
      {open && <LazyMap items={items} connect />}
    </div>
  );
}
