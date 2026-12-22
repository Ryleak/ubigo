import { access, mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { X509Certificate } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { getCityRoutesFileName, resolveCityConfig } from '../cities/registry.js';
import { EVENT_SOURCE_CONFIGS } from '../collectors/events/configs.js';
import { MOVIE_SOURCE_CONFIGS, TMDB_EXPECTED_PERIOD_HOURS } from '../collectors/movies/configs.js';
import {
  BILETINIAL_CONFIG,
  CHAIN_SOURCE_CONFIGS,
  homeMovieSources,
} from '../collectors/movies/index.js';
import { PoliteHttpClient } from '../core/http.js';
import { readIntermediateCerts } from '../core/intermediate-certs.js';
import { silentDropMessage } from '../core/source-watch.js';
import { MAX_SHARD_GZIP_BYTES, type CityMeta } from '../core/shard.js';
import {
  CommunityMetricsSchema,
  DaytripListSchema,
  EventListSchema,
  MovieListSchema,
  NeighborhoodListSchema,
  PlaceListSchema,
  RouteListSchema,
  WeatherForecastSchema,
  type CitySlug,
} from '../schemas/index.js';
import { sanitizeHttpsUrl } from '../sanitize.js';

/** Ev sunucusunun okuduğu kaynaklar (ADR 0009). */
const HOME_SOURCES: ReadonlySet<string> = new Set([
  ...EVENT_SOURCE_CONFIGS.filter((c) => c.network === 'home').map((c) => c.name),
  ...homeMovieSources(),
]);

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..', '..', '..');

const SOURCE_EXPECTED_PERIOD_HOURS: Record<string, number> = {
  'osm-overpass': 168, // weekly
  'met-norway': 14, // etkinlik akışıyla günde iki kez
  foursquare: 168,
  tmdb: TMDB_EXPECTED_PERIOD_HOURS,
  ...Object.fromEntries(EVENT_SOURCE_CONFIGS.map((c) => [c.name, c.expectedPeriodHours])),
  ...Object.fromEntries(MOVIE_SOURCE_CONFIGS.map((c) => [c.name, c.expectedPeriodHours])),
  ...Object.fromEntries(CHAIN_SOURCE_CONFIGS.map((c) => [c.name, 24])),
  [BILETINIAL_CONFIG.name]: 24,
};

async function exists(p: string): Promise<boolean> {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const cityArg = args.find((a) => a.startsWith('--city='));
  const cityConfig = await resolveCityConfig(
    rootDir,
    cityArg ? cityArg.slice('--city='.length) : undefined,
  );
  const city = cityConfig.slug as CitySlug;
  const checkLinks = args.includes('--check-links');
  const now = new Date();

  const cityDir = path.join(rootDir, 'data', city);
  const reviewDir = path.join(rootDir, 'pipeline', 'review');
  await mkdir(reviewDir, { recursive: true });

  const issues: string[] = [];
  // Dış mekân siteleri bizim elimizde değil: raporda görünür, kontrolü başarısız saymaz.
  const notes: string[] = [];

  // 1. Schema validation
  const neighborhoods = NeighborhoodListSchema.parse(
    JSON.parse(await readFile(path.join(cityDir, 'neighborhoods.json'), 'utf8')) as unknown,
  );
  const curated = PlaceListSchema.parse(
    JSON.parse(await readFile(path.join(cityDir, 'curated', 'places.json'), 'utf8')) as unknown,
  );
  const allPlacesPath = path.join(cityDir, 'places', 'all.json');
  const places = (await exists(allPlacesPath))
    ? PlaceListSchema.parse(JSON.parse(await readFile(allPlacesPath, 'utf8')) as unknown)
    : curated;
  RouteListSchema.parse(
    JSON.parse(
      await readFile(path.join(cityDir, 'routes', getCityRoutesFileName(cityConfig)), 'utf8'),
    ) as unknown,
  );
  DaytripListSchema.parse(
    JSON.parse(await readFile(path.join(cityDir, 'curated', 'daytrips.json'), 'utf8')) as unknown,
  );

  const weatherPath = path.join(cityDir, 'weather.json');
  if (await exists(weatherPath)) {
    WeatherForecastSchema.parse(JSON.parse(await readFile(weatherPath, 'utf8')) as unknown);
  }

  const currentEventsPath = path.join(cityDir, 'events', 'current.json');
  if (await exists(currentEventsPath)) {
    EventListSchema.parse(JSON.parse(await readFile(currentEventsPath, 'utf8')) as unknown);
  }

  const currentMoviesPath = path.join(cityDir, 'movies', 'current.json');
  if (await exists(currentMoviesPath)) {
    MovieListSchema.parse(JSON.parse(await readFile(currentMoviesPath, 'utf8')) as unknown);
  }

  const communityMetricsPath = path.join(cityDir, 'community-metrics.json');
  if (await exists(communityMetricsPath)) {
    CommunityMetricsSchema.parse(
      JSON.parse(await readFile(communityMetricsPath, 'utf8')) as unknown,
    );
  }

  // 2. Shard gzip budget checks
  const placesDir = path.join(cityDir, 'places');
  if (await exists(placesDir)) {
    const entries = await readdir(placesDir);
    for (const file of entries) {
      // all.json yalnız derlemede okunur, tarayıcıya gitmez
      if (!file.endsWith('.json') || file === 'all.json') continue;
      const fullPath = path.join(placesDir, file);
      const st = await stat(fullPath);
      if (!st.isFile()) continue;
      const raw = await readFile(fullPath);
      const gzSize = gzipSync(raw).byteLength;
      if (gzSize > MAX_SHARD_GZIP_BYTES) {
        issues.push(
          `Shard boyut sınırı aşıldı: places/${file} (${gzSize} B > ${MAX_SHARD_GZIP_BYTES} B)`,
        );
      }
    }
  }

  // 3. Source freshness checks (> 2x period or error status)
  const meta = JSON.parse(await readFile(path.join(cityDir, 'meta.json'), 'utf8')) as CityMeta;
  for (const src of meta.sources) {
    if (src.status === 'skipped') {
      continue;
    }
    if (src.status === 'error') {
      const backup = MOVIE_SOURCE_CONFIGS.find((c) => c.name === src.name)?.backup?.source;
      if (backup && meta.sources.some((s) => s.name === backup && s.status === 'ok')) {
        notes.push(
          `${src.name} okunamıyor (${src.error ?? 'bilinmeyen hata'}); seansları ${backup} kaynağından geliyor.`,
        );
        continue;
      }
      issues.push(`Kaynak hata durumunda: ${src.name} (${src.error ?? 'bilinmeyen hata'})`);
      continue;
    }
    const drop = silentDropMessage(src);
    if (drop) issues.push(drop);
    const periodHours = SOURCE_EXPECTED_PERIOD_HOURS[src.name];
    if (!periodHours) continue;

    const fetchedMs = Date.parse(src.lastFetchedAt);
    if (Number.isNaN(fetchedMs)) {
      issues.push(`Geçersiz lastFetchedAt tarihi: ${src.name} (${src.lastFetchedAt})`);
      continue;
    }
    const ageHours = (now.getTime() - fetchedMs) / (60 * 60 * 1000);
    if (ageHours > periodHours * 2) {
      issues.push(
        `Bayat kaynak (> 2× periyot): ${src.name} (${Math.round(ageHours)} sa önce; sınır ${periodHours * 2} sa)${HOME_SOURCES.has(src.name) ? ' — ev toplayıcısı çalışmıyor olabilir' : ''}`,
      );
    }
  }

  // Ara sertifikalar 60 gün içinde bitecekse yenilenmeli (docs/adr/0009); bitince kaynak kapanır.
  for (const pem of readIntermediateCerts()) {
    const cert = new X509Certificate(pem);
    if (Date.parse(cert.validTo) - now.getTime() < 60 * 24 * 60 * 60 * 1000) {
      issues.push(
        `Ara sertifikanın süresi doluyor: ${cert.subject.replaceAll('\n', ', ')} (${cert.validTo})`,
      );
    }
  }

  // 4. Optional live external website health check (HTTPS websites only)
  let checkedUrls = 0;
  if (checkLinks) {
    const http = new PoliteHttpClient({
      minDelayMs: 1100,
      jitterMs: 200,
      maxConcurrency: 2,
      timeoutMs: 8000,
      maxRetries: 1,
    });
    const urls = new Set<string>();
    for (const p of places) {
      if (p.links.website && sanitizeHttpsUrl(p.links.website)) {
        urls.add(p.links.website);
      }
    }
    for (const url of [...urls].slice(0, 20)) {
      checkedUrls += 1;
      try {
        const res = await http.requestText(url, { method: 'HEAD' });
        if (res.status >= 400 && res.status !== 403 && res.status !== 405 && res.status !== 429) {
          notes.push(`Kırık dış bağlantı (${res.status}): ${url}`);
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        if (!msg.includes('ROBOTS_DISALLOWED')) {
          notes.push(`Bağlantı erişim hatası: ${url} — ${msg}`);
        }
      }
    }
  }

  const healthy = issues.length === 0;
  const reportLines = [
    healthy ? '## ✓ Ubigo Sağlık Kontrolü Başarılı' : '## ✗ Ubigo Sağlık Kontrolü Uyarısı',
    `- Şehir: ${city} (${neighborhoods.length} semt, ${places.length} mekan)`,
    `- Kontrol edilen kaynak sayısı: ${meta.sources.length}`,
    `- Kontrol edilen dış URL: ${checkedUrls}`,
  ];
  if (issues.length > 0) {
    reportLines.push('### Sorunlar');
    for (const i of issues) reportLines.push(`- ${i}`);
  }

  if (notes.length > 0) {
    reportLines.push('### Bilgi');
    for (const n of notes) reportLines.push(`- ${n}`);
  }

  const report = `${reportLines.join('\n')}\n`;
  await writeFile(path.join(reviewDir, 'health-report.md'), report, 'utf8');
  await writeFile(path.join(reviewDir, `health-report-${city}.md`), report, 'utf8');

  if (!healthy) {
    console.error(report);
    process.exit(1);
  }
  console.log(report.trim());
}

main().catch((err: unknown) => {
  console.error('✗ Sağlık kontrolü hatası:', err);
  process.exit(1);
});
