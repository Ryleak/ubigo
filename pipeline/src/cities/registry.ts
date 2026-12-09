import { readFile } from 'node:fs/promises';
import path from 'node:path';
import {
  CityRegistrySchema,
  type CityConfig,
  type CityRegistry,
  type CitySlug,
} from '../schemas/index.js';

/** Loads and validates the central multi-city registry (`data/cities.json`). */
export async function loadCityRegistry(rootDir: string): Promise<CityRegistry> {
  const raw = await readFile(path.join(rootDir, 'data', 'cities.json'), 'utf8');
  return CityRegistrySchema.parse(JSON.parse(raw) as unknown);
}

/** Returns all enabled cities from `data/cities.json`. */
export async function getEnabledCities(rootDir: string): Promise<CityConfig[]> {
  const registry = await loadCityRegistry(rootDir);
  return registry.cities.filter((c) => c.enabled);
}

/** Resolves a single city configuration by slug from `data/cities.json`. */
export async function resolveCityConfig(rootDir: string, citySlug?: CitySlug): Promise<CityConfig> {
  const registry = await loadCityRegistry(rootDir);
  const target = citySlug ?? registry.defaultCity;
  const found = registry.cities.find((c) => c.slug === target);
  if (!found) {
    throw new Error(`Bilinmeyen şehir konfigürasyonu: "${target}" (data/cities.json)`);
  }
  return found;
}

/** Resolves the route JSON filename for a city (`routes/<file>`). */
export function getCityRoutesFileName(city: Pick<CityConfig, 'slug' | 'routesFile'>): string {
  return city.routesFile ?? `${city.slug}-routes.json`;
}
