import { useEffect, useRef, useState } from 'preact/hooks';

export const CITY_STORAGE_KEY = 'ubigo:selected-city:v1';

export interface CitySelectorOption {
  slug: string;
  name: string;
  totalVenues?: number;
}

export interface CitySelectorProps {
  cities: readonly CitySelectorOption[];
  currentCity: string;
  base: string;
  variant?: 'header' | 'bar';
  enableRootRedirect?: boolean;
}

const SHARED_HUB_PATHS = new Set([
  'kesfet',
  'yemek',
  'etkinlik',
  'etkinlik/arsiv',
  'aktivite',
  'sinema',
  'plan',
  'gezilecek',
  'gizli-cevherler',
  'rotalar',
  'gunubirlik',
  'favoriler',
]);

function resolveTargetHref(
  base: string,
  currentCity: string,
  targetCity: string,
  currentPathname: string,
): string {
  const cleanBase = base.replace(/\/$/, '');
  const stripped =
    cleanBase && currentPathname.startsWith(cleanBase)
      ? currentPathname.slice(cleanBase.length)
      : currentPathname;
  const prefix = `/${currentCity}/`;
  if (stripped.startsWith(prefix)) {
    const rest = stripped.slice(prefix.length).replace(/\/+$/, '');
    if (SHARED_HUB_PATHS.has(rest)) {
      return `${cleanBase}/${targetCity}/${rest}/`;
    }
  }
  return `${cleanBase}/${targetCity}/`;
}

function persistSelectedCity(slug: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CITY_STORAGE_KEY, slug);
  } catch {
    // Ignore private-mode storage restriction
  }
}

export default function CitySelector({
  cities,
  currentCity,
  base,
  variant = 'header',
  enableRootRedirect = false,
}: CitySelectorProps) {
  const [open, setOpen] = useState(false);
  const [pathname, setPathname] = useState('');
  const containerRef = useRef<HTMLDivElement | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);

  const activeCity = cities.find((c) => c.slug === currentCity) ?? cities[0];

  useEffect(() => {
    setPathname(window.location.pathname);

    if (enableRootRedirect) {
      try {
        const saved = window.localStorage.getItem(CITY_STORAGE_KEY);
        if (saved && saved !== currentCity && cities.some((c) => c.slug === saved)) {
          const cleanBase = base.replace(/\/$/, '');
          window.location.replace(`${cleanBase}/${saved}/`);
        }
      } catch {
        // Ignore storage read failure
      }
    }
  }, [base, cities, currentCity, enableRootRedirect]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
      }
    }
    function onPointerDown(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('mousedown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('mousedown', onPointerDown);
    };
  }, [open]);

  if (variant === 'bar') {
    return (
      <nav
        aria-label="Şehir seçici"
        class="flex flex-wrap items-center gap-2 rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-2.5"
      >
        <span class="px-2 text-sm font-medium text-[var(--color-muted)]">Şehir</span>
        {cities.map((city) => {
          const isCurrent = city.slug === currentCity;
          const href = resolveTargetHref(base, currentCity, city.slug, pathname);
          return (
            <a
              key={city.slug}
              href={href}
              aria-current={isCurrent ? 'page' : undefined}
              onClick={() => persistSelectedCity(city.slug)}
              class={`inline-flex min-h-10 items-center gap-1.5 rounded-xl px-3.5 text-sm font-semibold transition-colors ${
                isCurrent
                  ? 'bg-[var(--color-accent)] text-[var(--color-on-accent)]'
                  : 'border border-[var(--color-border)] bg-[var(--color-surface-alt)] text-[var(--color-ink)] hover:border-[var(--color-ink)]'
              }`}
            >
              <span>{city.name}</span>
              {city.totalVenues !== undefined && (
                <span
                  class={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                    isCurrent
                      ? 'bg-black/15 text-[var(--color-on-accent)]'
                      : 'bg-[var(--color-surface)] text-[var(--color-muted)]'
                  }`}
                >
                  {city.totalVenues}
                </span>
              )}
            </a>
          );
        })}
      </nav>
    );
  }

  return (
    <div ref={containerRef} class="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Şehir seç: ${activeCity?.name ?? 'Ankara'}`}
        onClick={() => setOpen((prev) => !prev)}
        class="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-sm text-[var(--color-muted)] transition-colors hover:bg-[var(--color-surface-alt)] hover:text-[var(--color-ink)]"
      >
        <span>{activeCity?.name ?? 'Ankara'}</span>
        <svg
          aria-hidden="true"
          viewBox="0 0 20 20"
          class={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`}
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
        >
          <path d="m5 8 5 5 5-5" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Şehir değiştir"
          class="absolute top-full left-0 z-50 mt-2 w-48 rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-1.5 shadow-lg"
        >
          {cities.map((city) => {
            const isCurrent = city.slug === currentCity;
            const href = resolveTargetHref(base, currentCity, city.slug, pathname);
            return (
              <a
                key={city.slug}
                role="menuitem"
                href={href}
                aria-current={isCurrent ? 'page' : undefined}
                onClick={() => {
                  persistSelectedCity(city.slug);
                  setOpen(false);
                }}
                class={`flex min-h-10 items-center justify-between rounded-xl px-3 py-1.5 text-sm font-medium transition-colors ${
                  isCurrent
                    ? 'bg-[var(--color-accent-soft)] font-semibold text-[var(--color-accent-ink)]'
                    : 'text-[var(--color-ink)] hover:bg-[var(--color-surface-alt)]'
                }`}
              >
                <span>{city.name}</span>
                {city.totalVenues !== undefined && (
                  <span class="text-[11px] font-medium text-[var(--color-muted)]">
                    {city.totalVenues}
                  </span>
                )}
              </a>
            );
          })}
        </div>
      )}
    </div>
  );
}
