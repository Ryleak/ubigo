/**
 * Öneri formu araçları.
 *
 *   pnpm oneri:form-script                 Google Form'u kuran Apps Script'i üretir
 *   pnpm oneri:ice-aktar -- --csv=yol.csv  Form yanıtlarını (E-Tablolar CSV) incelemeye alır
 *   pnpm oneri:onayla -- --id=a,b          Taslakları doğrulayıp ilgili veri dosyasına ekler
 *   pnpm oneri:kapat -- --id=a,b           Öneriyi eklemeden kapatır
 *
 * İnceleme dosyası `pipeline/review/oneriler.json` (git dışı). Taslakta eksik alan varsa
 * dosyada düzeltilir, sonra onaylanır.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateAppsScript } from '../oneri/apps-script.js';
import { parseCsv } from '../oneri/csv.js';
import { buildFormSpec, type NeighborhoodOption } from '../oneri/form-spec.js';
import {
  importResponses,
  validateDraft,
  type ImportContext,
  type ReviewItem,
  type ReviewTarget,
} from '../oneri/import.js';
import type { ProfanityList } from '../oneri/moderation.js';
import { runPlacesPipeline } from './places-runner.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..', '..', '..');
const reviewJson = path.join(rootDir, 'pipeline', 'review', 'oneriler.json');
const reviewMd = path.join(rootDir, 'pipeline', 'review', 'oneriler.md');

function getArgValue(args: readonly string[], prefix: string): string | undefined {
  const hit = args.find((a) => a.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : undefined;
}

async function readJson<T>(file: string): Promise<T> {
  return JSON.parse(await readFile(file, 'utf8')) as T;
}

async function writeJson(file: string, data: unknown): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
}

function targetFiles(city: string): Record<ReviewTarget, string[]> {
  const d = path.join(rootDir, 'data', city);
  return {
    places: [path.join(d, 'curated', 'places.json')],
    events: [path.join(d, 'events', 'curated.json'), path.join(d, 'events', 'current.json')],
    routes: [path.join(d, 'routes', `${city}-routes.json`)],
    daytrips: [path.join(d, 'curated', 'daytrips.json')],
  };
}

interface CityRegistry {
  cities: {
    slug: string;
    name: string;
    bounds: ImportContext['bounds'];
  }[];
}

async function loadContext(city: string): Promise<ImportContext> {
  const registry = await readJson<CityRegistry>(path.join(rootDir, 'data', 'cities.json'));
  const cfg = registry.cities.find((c) => c.slug === city);
  if (!cfg) throw new Error(`Şehir bulunamadı: ${city}`);
  const files = targetFiles(city);
  const places = await readJson<
    { id: string; name: string; neighborhood: string; category: string; subcategories: string[] }[]
  >(files.places[0] as string);
  const rawHoods = await readJson<NeighborhoodOption[] | { neighborhoods: NeighborhoodOption[] }>(
    path.join(rootDir, 'data', city, 'neighborhoods.json'),
  );
  const neighborhoods = (Array.isArray(rawHoods) ? rawHoods : rawHoods.neighborhoods).map((n) => ({
    slug: n.slug,
    name: n.name,
    district: n.district,
  }));

  // Alt türler mevcut veriden, sıklık sırasıyla
  const counts: Record<string, Map<string, number>> = {};
  for (const p of places) {
    const m = (counts[p.category] ??= new Map());
    for (const s of p.subcategories) {
      if (s.includes(',')) continue;
      m.set(s, (m.get(s) ?? 0) + 1);
    }
  }
  const subcategories: Record<string, string[]> = {};
  for (const [cat, m] of Object.entries(counts)) {
    subcategories[cat] = [...m.entries()].sort((a, b) => b[1] - a[1]).map(([s]) => s);
  }

  const events = await readJson<{ id: string; name: string }[]>(files.events[0] as string);
  const routes = await readJson<{ id: string; name: string }[]>(files.routes[0] as string);
  const daytrips = await readJson<{ id: string; name: string }[]>(files.daytrips[0] as string);
  const profanityRaw = await readJson<ProfanityList>(
    path.join(rootDir, 'data', 'moderation', 'yasakli-kelimeler.json'),
  );

  return {
    city,
    spec: buildFormSpec(neighborhoods, subcategories, cfg.name),
    neighborhoods,
    profanity: { tamKelime: profanityRaw.tamKelime, kok: profanityRaw.kok },
    bounds: cfg.bounds,
    existing: { places, events, routes, daytrips },
  };
}

async function loadReview(): Promise<ReviewItem[]> {
  try {
    return await readJson<ReviewItem[]>(reviewJson);
  } catch {
    return [];
  }
}

function renderMarkdown(items: readonly ReviewItem[]): string {
  const open = items.filter((i) => i.durum === 'taslak' || i.durum === 'bildirim');
  const out = ['# Öneri incelemesi', ''];
  out.push(
    `Bekleyen: ${open.length} · Reddedilen: ${items.filter((i) => i.durum === 'reddedildi').length} · ` +
      `Onaylanan: ${items.filter((i) => i.durum === 'onaylandi').length}`,
    '',
  );
  for (const item of open) {
    const name = (item.taslak?.['name'] as string | undefined) ?? item.bildirim?.sayfa ?? '';
    out.push(`## ${item.id} · ${item.tur} · ${name}`);
    if (item.bildirim) {
      out.push(`- Bildirim: ${item.bildirim.tur}`, `- Açıklama: ${item.bildirim.aciklama}`);
    }
    if (item.eksikler.length) out.push(`- Eksik: ${item.eksikler.join('; ')}`);
    if (item.uyarilar.length) out.push(`- Uyarı: ${item.uyarilar.join('; ')}`);
    if (item.ipucu) out.push(`- İpucu: ${item.ipucu}`);
    out.push('');
  }
  return `${out.join('\n')}\n`;
}

async function saveReview(items: ReviewItem[]): Promise<void> {
  await writeJson(reviewJson, items);
  await writeFile(reviewMd, renderMarkdown(items), 'utf8');
}

async function cmdFormScript(city: string): Promise<void> {
  const ctx = await loadContext(city);
  const out = path.join(rootDir, 'tools', 'google-form', 'oneri-formu.gs');
  await mkdir(path.dirname(out), { recursive: true });
  await writeFile(out, generateAppsScript(ctx.spec), 'utf8');
  const count = ctx.spec.sections.reduce((n, s) => n + s.questions.length, 0);
  console.log(
    `✓ Form script'i yazıldı: ${path.relative(rootDir, out)} (${ctx.spec.sections.length} bölüm, ${count} soru)`,
  );
}

async function cmdImport(city: string, csvPath: string): Promise<void> {
  const ctx = await loadContext(city);
  const rows = parseCsv(await readFile(path.resolve(rootDir, csvPath), 'utf8'));
  const review = await loadReview();
  const added = importResponses(rows, ctx, new Set(review.map((r) => r.id)));
  const all = [...review, ...added];
  await saveReview(all);

  const by = (s: string) => added.filter((i) => i.durum === s).length;
  const ready = added.filter((i) => i.durum === 'taslak' && i.eksikler.length === 0).length;
  console.log(
    `✓ ${rows.length} yanıt okundu, ${added.length} yeni: ${by('taslak')} taslak (${ready} onaya hazır), ` +
      `${by('bildirim')} bildirim, ${by('reddedildi')} reddedildi.`,
  );
  console.log(`  İnceleme: ${path.relative(rootDir, reviewMd)}`);
}

async function cmdApprove(city: string, ids: string[]): Promise<number> {
  const review = await loadReview();
  const files = targetFiles(city);
  const now = new Date().toISOString();
  let failed = 0;
  let placesChanged = false;

  for (const id of ids) {
    const item = review.find((r) => r.id === id);
    if (!item || item.durum !== 'taslak' || !item.hedef || !item.taslak) {
      console.error(`✗ ${id}: onaylanabilir taslak değil`);
      failed += 1;
      continue;
    }
    const draft = { ...item.taslak, firstSeen: now, lastSeen: now, updatedAt: now };
    const check = validateDraft(item.hedef, draft);
    if (!check.ok) {
      item.eksikler = check.missing;
      console.error(`✗ ${id}: eksik ya da hatalı alan var:\n   - ${check.missing.join('\n   - ')}`);
      failed += 1;
      continue;
    }
    const data = check.data as { id: string };
    const lists = await Promise.all(
      files[item.hedef].map(async (file) => ({
        file,
        list: await readJson<{ id: string }[]>(file),
      })),
    );
    const clash = lists.find(({ list }) => list.some((e) => e.id === data.id));
    if (clash) {
      console.error(`✗ ${id}: ${data.id} zaten ${path.relative(rootDir, clash.file)} içinde`);
      failed += 1;
      continue;
    }
    for (const { file, list } of lists) {
      list.push(data);
      await writeJson(file, list);
    }
    if (item.hedef === 'places') placesChanged = true;
    item.durum = 'onaylandi';
    item.eksikler = [];
    console.log(`✓ ${id} → ${item.hedef} (${(check.data as { id: string }).id})`);
  }

  await saveReview(review);
  if (placesChanged) {
    const outcome = await runPlacesPipeline({ rootDir, city: city as never, curatedOnly: true });
    console.log(`✓ Mekan dosyaları yeniden üretildi: ${outcome.totalPlaces} mekan`);
  }
  return failed ? 1 : 0;
}

async function cmdClose(ids: string[]): Promise<void> {
  const review = await loadReview();
  for (const id of ids) {
    const item = review.find((r) => r.id === id);
    if (item) item.durum = 'kapatildi';
  }
  await saveReview(review);
  console.log(`✓ ${ids.length} öneri kapatıldı`);
}

async function main(): Promise<void> {
  const args = process.argv.slice(2).filter((a) => a !== '--');
  const command = args[0];
  const city = getArgValue(args, '--city=') ?? 'ankara';
  const ids = (getArgValue(args, '--id=') ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  switch (command) {
    case 'form-script':
      await cmdFormScript(city);
      return;
    case 'ice-aktar': {
      const csv = getArgValue(args, '--csv=');
      if (!csv) throw new Error('--csv=yol gerekli');
      await cmdImport(city, csv);
      return;
    }
    case 'onayla':
      if (!ids.length) throw new Error('--id=... gerekli');
      process.exitCode = await cmdApprove(city, ids);
      return;
    case 'kapat':
      if (!ids.length) throw new Error('--id=... gerekli');
      await cmdClose(ids);
      return;
    default:
      throw new Error('Komut: form-script | ice-aktar | onayla | kapat');
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
