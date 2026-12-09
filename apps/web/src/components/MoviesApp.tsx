import { useEffect, useMemo, useState } from 'preact/hooks';
import { getIstanbulDateKey } from '../lib/events';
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
import MoviePoster from './MoviePoster';

export interface MoviesAppProps {
  movies: readonly MovieItem[];
  base: string;
}

export default function MoviesApp({ movies, base }: MoviesAppProps) {
  const [section, setSection] = useState<MovieSectionTab>('all');
  const [genre, setGenre] = useState('tumu');
  const [cinemaId, setCinemaId] = useState('tumu');
  const [format, setFormat] = useState('tumu');
  const [language, setLanguage] = useState('tumu');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<MovieSortOption>('featured');
  const [hydrated, setHydrated] = useState(false);

  const now = useMemo(() => new Date(), []);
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

  useEffect(() => {
    if (!hydrated) return;
    const params = new URLSearchParams();
    if (section !== 'all') params.set('bolum', section);
    if (genre !== 'tumu') params.set('tur', genre);
    if (cinemaId !== 'tumu') params.set('salon', cinemaId);
    if (format !== 'tumu') params.set('format', format);
    if (language !== 'tumu') params.set('dil', language);
    if (query.trim()) params.set('q', query.trim().slice(0, 80));
    const qs = params.toString();
    const nextUrl = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
    window.history.replaceState(null, '', nextUrl);
  }, [section, genre, cinemaId, format, language, query, hydrated]);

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

  const sectionTabs: Array<{ id: MovieSectionTab; label: string; count: number }> = [
    { id: 'all', label: 'Tümü', count: counts.all },
    { id: 'vizyonda', label: 'Vizyondakiler', count: counts.vizyonda },
    { id: 'bu-hafta', label: 'Bu hafta vizyonda', count: counts.buHafta },
    { id: 'bagimsiz', label: 'Bağımsız / Sanat Sineması', count: counts.bagimsiz },
    { id: 'yakinda', label: 'Yakında', count: counts.yakinda },
  ];

  return (
    <div class="space-y-8">
      {/* Section Tabs + Search & Filters */}
      <section aria-label="Sinema filtreleri" class="space-y-4">
        <div
          class="rail -mx-4 items-center gap-2 px-4 sm:mx-0 sm:px-0"
          role="group"
          aria-label="Vizyon bölümleri"
        >
          {sectionTabs.map((tab) => {
            const active = section === tab.id;
            return (
              <button
                type="button"
                aria-pressed={active}
                onClick={() => setSection(tab.id)}
                class={`inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3.5 text-sm font-semibold transition-colors ${
                  active
                    ? 'border-[var(--color-ink)] bg-[var(--color-ink)] text-[var(--color-canvas)]'
                    : 'border-[var(--color-border)] bg-[var(--color-surface-alt)] text-[var(--color-ink)] hover:border-[var(--color-ink)]'
                }`}
              >
                <span>{tab.label}</span>
                <span class={active ? '' : 'text-[var(--color-muted)]'}>({tab.count})</span>
              </button>
            );
          })}
        </div>

        <div class="grid grid-cols-2 gap-2 lg:grid-cols-4">
          <div class="col-span-2 lg:col-span-1">
            <label for="film-ara" class="sr-only">
              Film veya salon ara
            </label>
            <input
              id="film-ara"
              type="search"
              value={query}
              onInput={(e) => setQuery((e.currentTarget as HTMLInputElement).value)}
              placeholder="Film veya salon ara"
              class="h-12 w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-ink)]"
            />
          </div>

          <div>
            <label for="film-salon" class="sr-only">
              Sinema Salonu
            </label>
            <select
              id="film-salon"
              value={cinemaId}
              onChange={(e) => setCinemaId((e.currentTarget as HTMLSelectElement).value)}
              class="h-12 w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-ink)]"
            >
              <option value="tumu">Tüm salonlar</option>
              {ANKARA_CINEMA_HALLS.map((h) => (
                <option value={h.cinemaId}>
                  {h.name} ({hallCounts.get(h.cinemaId) ?? 0})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label for="film-tur" class="sr-only">
              Tür
            </label>
            <select
              id="film-tur"
              value={genre}
              onChange={(e) => setGenre((e.currentTarget as HTMLSelectElement).value)}
              class="h-12 w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-ink)]"
            >
              <option value="tumu">Tüm Türler</option>
              {counts.genres.map((g) => (
                <option value={g}>{g}</option>
              ))}
            </select>
          </div>

          <div class="col-span-2 lg:col-span-1">
            <label for="film-sirala" class="sr-only">
              Sıralama
            </label>
            <select
              id="film-sirala"
              value={sort}
              onChange={(e) =>
                setSort((e.currentTarget as HTMLSelectElement).value as MovieSortOption)
              }
              class="h-12 w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-ink)]"
            >
              <option value="featured">Önerilen</option>
              <option value="rating">En yüksek puan</option>
              <option value="release">En yeni</option>
              <option value="title">A–Z</option>
            </select>
          </div>
        </div>

        {/* Format & Language Quick Chips */}
        <div class="rail -mx-4 items-center gap-2 px-4 sm:mx-0 sm:px-0">
          <span class="text-xs font-semibold text-[var(--color-muted)]">Format:</span>
          {FORMAT_OPTIONS.map((fmt) => {
            const active = format === fmt;
            return (
              <button
                type="button"
                aria-pressed={active}
                onClick={() => setFormat(active ? 'tumu' : fmt)}
                class={`inline-flex min-h-10 items-center rounded-lg border px-2.5 text-sm font-medium ${
                  active
                    ? 'border-[var(--color-ink)] bg-[var(--color-ink)] text-[var(--color-canvas)]'
                    : 'border-[var(--color-border)] bg-[var(--color-surface-alt)] text-[var(--color-ink)] hover:border-[var(--color-ink)]'
                }`}
              >
                {fmt}
              </button>
            );
          })}

          <span class="ml-1 text-xs font-semibold text-[var(--color-muted)]">Dil:</span>
          {(Object.entries(LANGUAGE_LABELS) as Array<[keyof typeof LANGUAGE_LABELS, string]>).map(
            ([langKey, langLabel]) => {
              const active = language === langKey;
              return (
                <button
                  type="button"
                  aria-pressed={active}
                  onClick={() => setLanguage(active ? 'tumu' : langKey)}
                  class={`inline-flex min-h-10 items-center rounded-lg border px-2.5 text-sm font-medium ${
                    active
                      ? 'border-[var(--color-ink)] bg-[var(--color-ink)] text-[var(--color-canvas)]'
                      : 'border-[var(--color-border)] bg-[var(--color-surface-alt)] text-[var(--color-ink)] hover:border-[var(--color-ink)]'
                  }`}
                >
                  {langLabel}
                </button>
              );
            },
          )}

          {hasFilters && (
            <button
              type="button"
              onClick={resetAll}
              class="ml-auto inline-flex min-h-10 items-center rounded-lg border border-[var(--color-border)] px-3 text-sm font-medium text-[var(--color-accent-ink)] hover:border-[var(--color-ink)]"
            >
              Filtreleri temizle
            </button>
          )}
        </div>
      </section>

      {/* Live Status Bar */}
      <div class="flex flex-wrap items-center justify-between gap-2">
        <p role="status" aria-live="polite" class="text-sm font-semibold text-[var(--color-ink)]">
          {results.length} film listeleniyor
        </p>
      </div>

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
        <div class="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
          {results.map((movie) => {
            const detailUrl = `${base}/ankara/sinema/${movie.slug}/`;
            const upcoming = isMovieUpcoming(movie, todayKey);
            const runtimeLabel = formatRuntimeTr(movie.runtimeMin);
            const firstShowtime = movie.showtimes[0];

            return (
              <article class="relative flex h-full gap-4 rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-3 transition-colors hover:border-[var(--color-ink)] sm:p-4">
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
                    {[movie.genres.slice(0, 2).join(', '), runtimeLabel].filter(Boolean).join(', ')}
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
                    ) : (
                      'Seanslar vizyon haftasında eklenir'
                    )}
                  </p>
                </div>
              </article>
            );
          })}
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
