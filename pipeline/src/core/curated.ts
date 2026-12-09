import { access, readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { PlaceListSchema, type Place } from '../schemas/index.js';
import { dedupePlaces, type PlaceConflict } from './dedupe.js';

/** `curated/` altındaki elle seçilmiş mekan dosyaları: `places.json`, `places-*.json`. */
export const CURATED_PLACES_FILE_RE = /^places(?:-[a-z0-9-]+)?\.json$/;

export interface CuratedLoadResult {
  places: Place[];
  files: string[];
  conflicts: PlaceConflict[];
  /** Okunamayan/şemaya uymayan dosyalar (pipeline durmaz; `data:validate` ayrıca yakalar). */
  invalidFiles: Array<{ file: string; error: string }>;
}

async function exists(p: string): Promise<boolean> {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

/** Dosyaları kararlı sırada döndürür: önce `places.json`, sonra diğerleri alfabetik. */
export async function listCuratedPlaceFiles(curatedDir: string): Promise<string[]> {
  if (!(await exists(curatedDir))) return [];
  const names = (await readdir(curatedDir)).filter((n) => CURATED_PLACES_FILE_RE.test(n));
  return names.sort((a, b) =>
    a === 'places.json' ? -1 : b === 'places.json' ? 1 : a.localeCompare(b),
  );
}

/**
 * Tüm elle seçilmiş mekan dosyalarını okuyup tek listede birleştirir. Aynı mekan birden çok
 * dosyada geçiyorsa (ad benzerliği + ≤ 60 m) ilk dosyadaki kayıt korunur, kaynaklar birleşir.
 * Dosyalardan biri yoksa ya da bozuksa sorunsuz geçilir.
 */
export async function loadCuratedPlaces(
  curatedDir: string,
  nowIso: string,
): Promise<CuratedLoadResult> {
  const files = await listCuratedPlaceFiles(curatedDir);
  let merged: Place[] = [];
  const conflicts: PlaceConflict[] = [];
  const invalidFiles: CuratedLoadResult['invalidFiles'] = [];
  const loaded: string[] = [];

  for (const file of files) {
    let list: Place[];
    try {
      const raw = JSON.parse(await readFile(path.join(curatedDir, file), 'utf8')) as unknown;
      list = PlaceListSchema.parse(raw);
    } catch (err: unknown) {
      invalidFiles.push({ file, error: err instanceof Error ? err.message : String(err) });
      continue;
    }
    loaded.push(file);
    if (merged.length === 0) {
      merged = list;
      continue;
    }
    const res = dedupePlaces(merged, list, nowIso);
    merged = res.places;
    conflicts.push(...res.conflicts);
  }

  return { places: merged, files: loaded, conflicts, invalidFiles };
}
