import { buildPageList } from '../lib/pagination';

export interface PaginationProps {
  page: number;
  pages: number;
  onChange: (page: number) => void;
  label?: string;
}

const BTN =
  'inline-flex h-10 min-w-9 items-center justify-center rounded-lg px-1.5 text-sm sm:min-w-10 font-medium transition-colors';

export default function Pagination({ page, pages, onChange, label = 'Sayfalar' }: PaginationProps) {
  if (pages <= 1) return null;
  const items = buildPageList(page, pages);

  return (
    <nav aria-label={label} class="flex items-center flex-wrap justify-center gap-0.5 sm:gap-1">
      <button
        type="button"
        onClick={() => onChange(page - 1)}
        disabled={page <= 1}
        aria-label="Önceki sayfa"
        class={`${BTN} text-[var(--color-muted)] hover:bg-[var(--color-surface-alt)] hover:text-[var(--color-ink)] disabled:pointer-events-none disabled:opacity-40`}
      >
        ‹
      </button>
      {items.map((item, i) =>
        item === 'ellipsis' ? (
          <span key={`e${i}`} aria-hidden="true" class="px-0.5 text-sm text-[var(--color-muted)]">
            …
          </span>
        ) : (
          <button
            key={item}
            type="button"
            onClick={() => onChange(item)}
            aria-current={item === page ? 'page' : undefined}
            aria-label={`Sayfa ${item}`}
            class={`${BTN} ${
              item === page
                ? 'bg-[var(--color-ink)] text-[var(--color-canvas)]'
                : 'text-[var(--color-ink)] hover:bg-[var(--color-surface-alt)]'
            }`}
          >
            {item}
          </button>
        ),
      )}
      <button
        type="button"
        onClick={() => onChange(page + 1)}
        disabled={page >= pages}
        aria-label="Sonraki sayfa"
        class={`${BTN} text-[var(--color-muted)] hover:bg-[var(--color-surface-alt)] hover:text-[var(--color-ink)] disabled:pointer-events-none disabled:opacity-40`}
      >
        ›
      </button>
    </nav>
  );
}
