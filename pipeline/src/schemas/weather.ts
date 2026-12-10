import { z } from 'zod';
import { SafeTextSchema } from '../sanitize.js';
import { CitySlugSchema, GeoSchema, IsoDateTimeSchema, SlugSchema } from './common.js';

export const NeighborhoodSchema = z.object({
  slug: SlugSchema,
  name: SafeTextSchema(80),
  district: SafeTextSchema(60),
  geo: GeoSchema,
  neighbors: z.array(SlugSchema).min(1).max(10),
  vibe: SafeTextSchema(160),
});
export type Neighborhood = z.infer<typeof NeighborhoodSchema>;
export const NeighborhoodListSchema = z.array(NeighborhoodSchema);

export const HourlyWeatherSchema = z.object({
  time: IsoDateTimeSchema,
  tempC: z.number().min(-40).max(55),
  precipitationProb: z.number().min(0).max(100).optional(),
  weatherCode: z.number().int().min(0).max(99),
});

export const WeatherForecastSchema = z.object({
  city: CitySlugSchema,
  fetchedAt: IsoDateTimeSchema,
  source: z.enum(['met-norway', 'open-meteo']),
  hourly: z.array(HourlyWeatherSchema).max(200),
});
export type WeatherForecast = z.infer<typeof WeatherForecastSchema>;
