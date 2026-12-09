import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import {
  CityRegistrySchema,
  CommunityMetricsSchema,
  DaytripSchema,
  EventSchema,
  MovieSchema,
  NeighborhoodSchema,
  PlaceSchema,
  RouteSchema,
  WeatherForecastSchema,
} from './schemas/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.resolve(__dirname, '..', 'schemas', 'generated');

const registry = [
  ['city-registry', CityRegistrySchema],
  ['place', PlaceSchema],
  ['event', EventSchema],
  ['movie', MovieSchema],
  ['route', RouteSchema],
  ['daytrip', DaytripSchema],
  ['neighborhood', NeighborhoodSchema],
  ['weather', WeatherForecastSchema],
  ['community-metrics', CommunityMetricsSchema],
] as const;

async function main(): Promise<void> {
  await mkdir(outDir, { recursive: true });
  for (const [name, schema] of registry) {
    const jsonSchema = z.toJSONSchema(schema, { unrepresentable: 'any' });
    const target = path.join(outDir, `${name}.schema.json`);
    await writeFile(target, `${JSON.stringify(jsonSchema, null, 2)}\n`, 'utf8');
  }
  console.log(`✓ ${registry.length} JSON Schema dosyası üretildi -> pipeline/schemas/generated/`);
}

main().catch((err: unknown) => {
  console.error('✗ JSON Schema üretim hatası:', err);
  process.exit(1);
});
