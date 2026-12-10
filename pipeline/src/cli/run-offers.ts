import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { listCuratedPlaceFiles } from '../core/curated.js';
import { PoliteHttpClient } from '../core/http.js';
import { refreshPlaceOffers } from '../core/offers-refresh.js';
import { PlaceListSchema } from '../schemas/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..', '..', '..');

/** Elle seçilmiş mekanların fix menü ve kampanyalarını kaynak sayfalarından tazeler. */
async function main(): Promise<void> {
  const city = process.argv.find((a) => a.startsWith('--city='))?.slice('--city='.length);
  const dryRun = process.argv.includes('--dry-run');
  const dir = path.join(rootDir, 'data', city ?? 'ankara', 'curated');
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });
  const http = new PoliteHttpClient();

  for (const file of await listCuratedPlaceFiles(dir)) {
    const full = path.join(dir, file);
    const places = PlaceListSchema.parse(JSON.parse(await readFile(full, 'utf8')));
    if (!places.some((p) => p.offers?.some((o) => o.match))) continue;

    const res = await refreshPlaceOffers(
      places,
      async (url) => (await http.requestText(url)).data,
      today,
    );
    const next = PlaceListSchema.parse(res.places);
    if (!dryRun) await writeFile(full, `${JSON.stringify(next, null, 2)}\n`, 'utf8');

    console.log(`✓ ${file}: ${res.found}/${res.checked} fiyat doğrulandı.`);
    for (const c of res.changed) console.log(`  değişti: ${c}`);
    for (const p of res.problems) console.log(`::warning::Fix menü kaynağında bulunamadı: ${p}`);
  }
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
