export type ListView = 'liste' | 'harita';

/** Adresteki `gorunum=harita` seçimi; harita görünümü de bağlantıyla paylaşılır. */
export function readViewParam(params: URLSearchParams): ListView {
  return params.get('gorunum') === 'harita' ? 'harita' : 'liste';
}

const OPTIONS: readonly { id: ListView; label: string }[] = [
  { id: 'liste', label: 'Liste' },
  { id: 'harita', label: 'Harita' },
];

/** Liste ile harita arasında geçiş; her listede aynı görünür. */
export default function ViewToggle({
  view,
  onChange,
}: {
  view: ListView;
  onChange: (view: ListView) => void;
}) {
  return (
    <div
      role="group"
      aria-label="Görünüm seçimi"
      class="inline-flex h-11 shrink-0 rounded-full border border-[var(--color-border)] p-0.5"
    >
      {OPTIONS.map((o) => (
        <button
          key={o.id}
          type="button"
          aria-pressed={view === o.id}
          onClick={() => onChange(o.id)}
          class={`h-full rounded-full px-3.5 text-sm font-medium ${
            view === o.id
              ? 'bg-[var(--color-ink)] text-[var(--color-canvas)]'
              : 'text-[var(--color-muted)] hover:text-[var(--color-ink)]'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
