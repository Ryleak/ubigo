import { useEffect, useMemo, useState } from 'preact/hooks';
import { searchGuides, type GuideCard } from '../lib/guide-search';
import { usePagination } from '../lib/use-pagination';
import { FilterChip, FilterRail, ResultBar } from './FilterControls';
import Pagination from './Pagination';
import SearchField from './SearchField';

export interface GuidesAppProps {
  guides: readonly GuideCard[];
  topics: readonly { key: string; label: string }[];
  base: string;
}

const PAGE_SIZE = 9;
const LINK =
  'inline-flex h-10 items-center rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] px-4 text-sm font-medium hover:border-[var(--color-ink)]';

/** Rehber ana sayfası: arama, konu çipleri ve sayfalı rehber kartları. */
export default function GuidesApp({ guides, topics, base }: GuidesAppProps) {
  const [query, setQuery] = useState('');
  const [topic, setTopic] = useState('tumu');
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const konu = params.get('konu') ?? '';
    if (topics.some((t) => t.key === konu)) setTopic(konu);
    setQuery((params.get('q') ?? '').replace(/[<>]/g, '').slice(0, 80));
    setHydrated(true);
  }, [topics]);

  const found = useMemo(() => searchGuides(guides, query), [guides, query]);
  const results = useMemo(
    () => (topic === 'tumu' ? found : found.filter((g) => g.topics.includes(topic))),
    [found, topic],
  );
  const { page, rawPage, pages, visible, topRef, goToPage } = usePagination(
    results,
    JSON.stringify([query, topic]),
    hydrated,
    { pageSize: PAGE_SIZE },
  );

  useEffect(() => {
    if (!hydrated) return;
    const params = new URLSearchParams();
    if (query.trim()) params.set('q', query.trim());
    if (topic !== 'tumu') params.set('konu', topic);
    if (rawPage > 1) params.set('s', String(rawPage));
    const qs = params.toString();
    window.history.replaceState(
      null,
      '',
      qs ? `${window.location.pathname}?${qs}` : window.location.pathname,
    );
  }, [query, topic, rawPage, hydrated]);

  const reset = () => {
    setQuery('');
    setTopic('tumu');
  };
  const q = query.trim();
  const shown = new Set(visible.map((g) => g.slug));

  return (
    <div class="space-y-6">
      <section aria-label="Rehber filtreleri" class="space-y-3">
        <SearchField
          id="rehber-ara"
          label="Rehberde ara"
          value={query}
          onInput={setQuery}
          placeholder="Gece hayatı, meyhane, kahvaltı, Tunalı…"
        />
        <FilterRail label="Konu">
          <FilterChip active={topic === 'tumu'} onClick={() => setTopic('tumu')}>
            Tümü
          </FilterChip>
          {topics.map((t) => (
            <FilterChip
              key={t.key}
              active={topic === t.key}
              onClick={() => setTopic(topic === t.key ? 'tumu' : t.key)}
            >
              {t.label}
            </FilterChip>
          ))}
        </FilterRail>
        <ResultBar
          count={results.length}
          noun="rehber"
          hasFilter={q.length > 0 || topic !== 'tumu'}
          onReset={reset}
        />
      </section>

      <div ref={topRef} class="scroll-mt-24 space-y-8">
        {results.length === 0 && (
          <p class="text-[var(--color-muted)]">
            Bu aramaya uyan rehber yok. Mekanlarda ya da etkinliklerde arayabilirsin.
          </p>
        )}
        {/* Öteki sayfaların kartları da basılır (gizli): arama motoru tüm rehberlere ulaşsın. */}
        <ul class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {results.map((g) => (
            <li key={g.slug} hidden={!shown.has(g.slug)}>
              <a
                href={`${base}/ankara/rehber/${g.slug}/`}
                class="flex h-full flex-col rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-4 transition-colors hover:border-[var(--color-ink)]"
              >
                <span class="truncate text-sm text-[var(--color-muted)]">{g.meta}</span>
                <span class="mt-1 truncate text-lg leading-snug font-semibold">{g.title}</span>
                <span class="mt-1 line-clamp-2 text-sm text-[var(--color-muted)]">{g.lede}</span>
              </a>
            </li>
          ))}
        </ul>
        <Pagination page={page} pages={pages} onChange={goToPage} label="Rehber sayfaları" />
        {q && (
          <div class="flex flex-wrap gap-2">
            <a class={LINK} href={`${base}/ankara/kesfet/?q=${encodeURIComponent(q)}`}>
              Mekanlarda “{q}” ara
            </a>
            <a class={LINK} href={`${base}/ankara/etkinlik/?q=${encodeURIComponent(q)}`}>
              Etkinliklerde “{q}” ara
            </a>
          </div>
        )}
      </div>
    </div>
  );
}
