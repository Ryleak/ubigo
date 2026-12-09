import { useEffect, useMemo, useState } from 'preact/hooks';
import { getIstanbulDateKey } from '../lib/events';
import { liveShowtimes, useNow } from '../lib/live';
import {
  ANKARA_CINEMA_HALLS,
  FORMAT_OPTIONS,
  LANGUAGE_LABELS,
  filterAndSortMovies,
  formatMovieReleaseDateTr,
  formatRuntimeTr,
  formatShowtimeShortTr,
  isMovieUpcoming,
  type MovieItem,
  type MovieSectionTab,
  type MovieSortOption,
} from '../lib/movies';
import { usePagination } from '../lib/use-pagination';
import { FilterChip, FilterPanel, FilterRail, FilterSelect, ResultBar } from './FilterControls';
import MoviePoster from './MoviePoster';
import Pagination from './Pagination';
import SearchField from './SearchField';

export interface MoviesAppProps {
  movies: readonly MovieItem[];
  base: string;
  builtAt: string;
}

export default function MoviesApp({ movies: allMovies, base, builtAt }: MoviesAppProps) {
  const now = useNow(builtAt);
  const movies = useMemo(
    () => allMovies.map((m) => ({ ...m, showtimes: liveShowtimes(m.showtimes, now) })),
    [allMovies, now],
  );
  const [section, setSection] = useState<MovieSectionTab>('all');
  const [genre, setGenre] = useState('tumu');
  const [cinemaId, setCinemaId] = useState('tumu');
  const [format, setFormat] = useState('tumu');
  const [language, setLanguage] = useState('tumu');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<MovieSortOption>('featured');
  const [hydrated, setHydrated] = useState(false);

  const todayKey = useMemo(() => getIstanbulDateKey(now) || now.toISOString().slice(0, 10), [now]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const bolum = params.get('bolum');
    if (
      bolum === 'vizyonda' ||
      bolum === 'bu-hafta' ||
      bolum === 'bagimsiz' ||
      bolum === 'yakinda'
    ) {
      setSection(bolum);
    }
    const tur = params.get('tur');
    if (tur) setGenre(tur);
    const salon = params.get('salon');
    if (salon && ANKARA_CINEMA_HALLS.some((h) => h.cinemaId === salon)) setCinemaId(salon);
    const fmt = params.get('format');
    if (fmt && FORMAT_OPTIONS.includes(fmt as (typeof FORMAT_OPTIONS)[number])) setFormat(fmt);
    const dil = params.get('dil');
    if (dil && dil in LANGUAGE_LABELS) setLanguage(dil);
    const q = params.get('q');
    if (q) setQuery(q.slice(0, 80));
    setHydrated(true);
  }, []);

  const counts = useMemo(() => {
    let vizyonda = 0;
    let buHafta = 0;
    let bagimsiz = 0;
    let yakinda = 0;
    const genresSet = new Set<string>();

    for (const m of movies) {
      if (m.status !== 'active') continue;
      if (isMovieUpcoming(m, todayKey)) yakinda += 1;
      else vizyonda += 1;
      if (m.isNewThisWeek) buHafta += 1;
      if (m.isIndependent) bagimsiz += 1;
      for (const g of m.genres) genresSet.add(g);
    }

    return {
      all: movies.filter((m) => m.status === 'active').length,
      vizyonda,
      buHafta,
      bagimsiz,
      yakinda,
      genres: [...genresSet].sort((a, b) => a.localeCompare(b, 'tr')),
    };
  }, [movies, todayKey]);

  const hallCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const m of movies) {
      const seenForMovie = new Set<string>();
      for (const s of m.showtimes) {
        if (!seenForMovie.has(s.cinemaId)) {
          seenForMovie.add(s.cinemaId);
          map.set(s.cinemaId, (map.get(s.cinemaId) ?? 0) + 1);
        }
      }
    }
    return map;
  }, [movies]);

  const results = useMemo(
    () =>
      filterAndSortMovies(
        movies,
        {
          section,
          genre,
          cinemaId,
          format,
          language,
          query,
          sort,
        },
        now,
      ),
    [movies, section, genre, cinemaId, format, language, query, sort, now],
  );

  const { page, rawPage, pages, visible, topRef, goToPage } = usePagination(
    results,
    JSON.stringify([section, genre, cinemaId, format, language, query, sort]),
    hydrated,
  );

  useEffect(() => {
    if (!hydrated) return;
    const params = new URLSearchParams();
    if (section !== 'all') params.set('bolum', section);
    if (genre !== 'tumu') params.set('tur', genre);
    if (cinemaId !== 'tumu') params.set('salon', cinemaId);
    if (format !== 'tumu') params.set('format', format);
    if (language !== 'tumu') params.set('dil', language);
    if (query.trim()) params.set('q', query.trim().slice(0, 80));
    if (rawPage > 1) params.set('s', String(rawPage));
    const qs = params.toString();
    const nextUrl = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
    window.history.replaceState(null, '', nextUrl);
  }, [section, genre, cinemaId, format, language, query, rawPage, hydrated]);

  function resetAll() {
    setSection('all');
    setGenre('tumu');
    setCinemaId('tumu');
    setFormat('tumu');
    setLanguage('tumu');
    setQuery('');
    setSort('featured');
  }

  const hasFilters =
    section !== 'all' ||
    genre !== 'tumu' ||
    cinemaId !== 'tumu' ||
    format !== 'tumu' ||
    language !== 'tumu' ||
    query.trim().length > 0;

  // Seansı çok olan salon listenin başında; seansı olmayanlar sonda.
  const sortedHalls = [...ANKARA_CINEMA_HALLS].sort(
    (a, b) =>
      (hallCounts.get(b.cinemaId) ?? 0) - (hallCounts.get(a.cinemaId) ?? 0) ||
      a.name.localeCompare(b.name, 'tr'),
  );

  const sectionTabs: Array<{ id: MovieSectionTab; label: string; count: number }> = [
    { id: 'all', label: 'Tümü', count: counts.all },
    { id: 'vizyonda', label: 'Vizyondakiler', count: counts.vizyonda },
    { id: 'bu-hafta', label: 'Bu hafta vizyonda', count: counts.buHafta },
    { id: 'bagimsiz', label: 'Bağımsız / Sanat Sineması', count: counts.bagimsiz },
    { id: 'yakinda', label: 'Yakında', count: counts.yakinda },
  ];

  return (
    <div class="space-y-8">
      <section aria-label="Sinema filtreleri" class="space-y-3">
        <SearchField
          id="film-ara"
          label="Film veya salon ara"
          value={query}
          onInput={setQuery}
          placeholder="Film veya salon ara"
        />
        <FilterRail label="Vizyon bölümleri">
          {sectionTabs.map((tab) => (
            <FilterChip
              key={tab.id}
              active={section === tab.id}
              onClick={() => setSection(tab.id)}
              count={tab.count}
            >
              {tab.label}
            </FilterChip>
          ))}
        </FilterRail>
        <FilterPanel
          activeCount={
            [genre !== 'tumu', language !== 'tumu', format !== 'tumu', sort !== 'featured'].filter(
              Boolean,
            ).length
          }
          primary={
            <FilterSelect
              id="film-salon"
              label="Salon"
              value={cinemaId}
              onChange={setCinemaId}
              options={[
                { value: 'tumu', label: 'Tüm salonlar' },
                ...sortedHalls.map((h) => ({
                  value: h.cinemaId,
                  label: `${h.name} (${hallCounts.get(h.cinemaId) ?? 0})`,
                })),
              ]}
              class="sm:w-56"
            />
          }
        >
          <FilterSelect
            id="film-tur"
            class="sm:w-44"
            label="Tür"
            value={genre}
            onChange={setGenre}
            options={[
              { value: 'tumu', label: 'Tüm türler' },
              ...counts.genres.map((g) => ({ value: g, label: g })),
            ]}
          />
          <FilterSelect
            id="film-dil"
            class="sm:w-44"
            label="Dil"
            value={language}
            onChange={setLanguage}
            options={[
              { value: 'tumu', label: 'Hepsi' },
              ...Object.entries(LANGUAGE_LABELS).map(([value, label]) => ({ value, label })),
            ]}
          />
          <FilterSelect
            id="film-format"
            class="sm:w-44"
            label="Format"
            value={format}
            onChange={setFormat}
            options={[
              { value: 'tumu', label: 'Hepsi' },
              ...FORMAT_OPTIONS.map((f) => ({ value: f, label: f })),
            ]}
          />
          <FilterSelect
            id="film-sirala"
            class="sm:w-44"
            label="Sırala"
            value={sort}
            defaultValue="featured"
            onChange={(v) => setSort(v as MovieSortOption)}
            options={[
              { value: 'featured', label: 'Önerilen' },
              { value: 'rating', label: 'En yüksek puan' },
              { value: 'release', label: 'En yeni' },
              { value: 'title', label: 'A’dan Z’ye' },
            ]}
          />
        </FilterPanel>
        <ResultBar
          count={results.length}
          noun="film listeleniyor"
          hasFilter={hasFilters}
          onReset={resetAll}
        />
      </section>

      {/* Movie Grid */}
      {results.length === 0 ? (
        <div class="space-y-3 rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-8 text-center">
          <p class="text-base font-semibold text-[var(--color-ink)]">
            Seçtiğin filtrelerle eşleşen film bulunamadı.
          </p>
          <p class="text-sm text-[var(--color-muted)]">
            Salon, format veya tür filtrelerini temizleyerek tüm vizyon filmlerini görebilirsin.
          </p>
          <button
            type="button"
            onClick={resetAll}
            class="inline-flex min-h-10 items-center rounded-xl bg-[var(--color-accent)] px-4 text-sm font-semibold text-[var(--color-on-accent)]"
          >
            Tüm Filmleri Göster
          </button>
        </div>
      ) : (
        <div ref={topRef} class="scroll-mt-24 space-y-8">
          <div class="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
            {visible.map((movie) => {
              const detailUrl = `${base}/ankara/sinema/${movie.slug}/`;
              const upcoming = isMovieUpcoming(movie, todayKey);
              const runtimeLabel = formatRuntimeTr(movie.runtimeMin);
              const firstShowtime = movie.showtimes[0];

              return (
                <article
                  key={movie.id}
                  class="relative flex h-full gap-4 rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-3 transition-colors hover:border-[var(--color-ink)] sm:p-4"
                >
                  <div class="w-[84px] shrink-0 sm:w-24">
                    <MoviePoster
                      title={movie.name}
                      originalTitle={movie.originalTitle}
                      posterUrl={movie.posterUrl}
                      genres={movie.genres}
                      releaseYear={movie.releaseDateTR.slice(0, 4)}
                      isIndependent={movie.isIndependent}
                    />
                  </div>

                  <div class="flex min-w-0 flex-1 flex-col">
                    <p class="truncate text-sm text-[var(--color-muted)]">
                      {[movie.genres.slice(0, 2).join(', '), runtimeLabel]
                        .filter(Boolean)
                        .join(', ')}
                    </p>
                    <h2 class="mt-0.5 line-clamp-2 text-lg leading-snug font-semibold text-[var(--color-ink)]">
                      <a href={detailUrl} class="after:absolute after:inset-0 after:rounded-2xl">
                        {movie.name}
                      </a>
                    </h2>
                    <div class="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm">
                      {movie.tmdbRating !== undefined && (
                        <span class="font-medium text-[var(--color-ink)]">
                          {movie.tmdbRating.toFixed(1)}/10
                        </span>
                      )}
                      {movie.isNewThisWeek ? (
                        <span class="rounded-md bg-[var(--color-new-soft)] px-2 py-0.5 text-xs font-medium text-[var(--color-new-ink)]">
                          Bu hafta vizyonda
                        </span>
                      ) : upcoming ? (
                        <span class="rounded-md bg-[var(--color-accent-soft)] px-2 py-0.5 text-xs font-medium text-[var(--color-accent-ink)]">
                          Yakında, {formatMovieReleaseDateTr(movie.releaseDateTR)}
                        </span>
                      ) : null}
                      {movie.isIndependent && (
                        <span class="rounded-md bg-[var(--color-gem-soft)] px-2 py-0.5 text-xs font-medium text-[var(--color-gem-ink)]">
                          Bağımsız
                        </span>
                      )}
                    </div>

                    <p class="mt-auto pt-3 text-sm text-[var(--color-muted)]">
                      {firstShowtime ? (
                        <>
                          <span class="text-[var(--color-ink)]">
                            {formatShowtimeShortTr(firstShowtime.startsAt)}
                          </span>
                          {`, ${firstShowtime.cinemaName}`}
                          {movie.showtimes.length > 1
                            ? ` (+${movie.showtimes.length - 1} seans)`
                            : ''}
                        </>
                      ) : upcoming ? (
                        'Seanslar vizyon haftasında eklenir'
                      ) : (
                        'Şu an listede seansı yok'
                      )}
                    </p>
                  </div>
                </article>
              );
            })}
          </div>
          <Pagination page={page} pages={pages} onChange={goToPage} label="Film sayfaları" />
        </div>
      )}

      {/* Ankara Cinema Halls Directory */}
      <section aria-labelledby="salonlar-baslik" class="space-y-4 pt-4">
        <div class="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="salonlar-baslik" class="text-xl font-semibold tracking-tight sm:text-2xl">
            Ankara Sinema Salonları
          </h2>
          <span class="text-xs text-[var(--color-muted)]">
            {ANKARA_CINEMA_HALLS.length} salon ve kültür mekânı; seansı otomatik gelmeyenlerde resmi
            program bağlantısı
          </span>
        </div>

        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {ANKARA_CINEMA_HALLS.map((hall) => {
            const count = hallCounts.get(hall.cinemaId) ?? 0;
            return (
              <article class="flex flex-col rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-4">
                <p class="text-sm text-[var(--color-muted)]">
                  {hall.neighborhoodLabel}
                  {hall.isIndependent ? ', bağımsız' : ''}
                </p>
                <h3 class="mt-0.5 text-lg leading-snug font-semibold text-[var(--color-ink)]">
                  {hall.name}
                </h3>
                <p class="text-sm text-[var(--color-muted)]">
                  {count > 0
                    ? `${count} film seansta`
                    : hall.dataStatus === 'baglanti'
                      ? 'Seanslar salonun sayfasında'
                      : 'Program bekleniyor'}
                </p>
                <div class="mt-auto flex flex-wrap items-center gap-2 pt-3">
                  {count > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setSection('all');
                        setCinemaId(hall.cinemaId);
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      class="inline-flex h-10 items-center rounded-xl border border-[var(--color-border)] px-3.5 text-sm font-medium text-[var(--color-ink)] hover:border-[var(--color-ink)]"
                    >
                      Filmleri göster
                    </button>
                  )}
                  {hall.programUrl && (
                    <a
                      href={hall.programUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      class="inline-flex h-10 items-center px-2 text-sm font-medium text-[var(--color-accent-ink)] hover:underline"
                    >
                      Program ↗
                    </a>
                  )}
                  {hall.placeId && (
                    <a
                      href={`${base}/ankara/mekan/${hall.placeId}/`}
                      class="inline-flex h-10 items-center px-2 text-sm font-medium text-[var(--color-accent-ink)] hover:underline"
                    >
                      Salon sayfası
                    </a>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}
