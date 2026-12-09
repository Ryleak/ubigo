import { WeatherForecastSchema, type CitySlug, type WeatherForecast } from '../schemas/index.js';
import type { Collector, CollectorContext, CollectorResult } from './base.js';

export function buildOpenMeteoUrl(lat = 39.9208, lng = 32.8541): string {
  return `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&hourly=temperature_2m,precipitation_probability,weather_code&timezone=Europe%2FIstanbul&forecast_days=7`;
}

export const OPEN_METEO_ANKARA_URL = buildOpenMeteoUrl(39.9208, 32.8541);

export interface OpenMeteoRawResponse {
  latitude: number;
  longitude: number;
  utc_offset_seconds?: number;
  hourly: {
    time: string[];
    temperature_2m: number[];
    precipitation_probability: number[];
    weather_code: number[];
  };
}

function formatOffset(offsetSeconds: number): string {
  const sign = offsetSeconds >= 0 ? '+' : '-';
  const abs = Math.abs(Math.round(offsetSeconds));
  const hours = String(Math.floor(abs / 3600)).padStart(2, '0');
  const mins = String(Math.floor((abs % 3600) / 60)).padStart(2, '0');
  return `${sign}${hours}:${mins}`;
}

function toIsoWithOffset(rawTime: string, offsetStr: string): string {
  if (/([zZ]|[+-]\d{2}:\d{2})$/.test(rawTime)) {
    return rawTime;
  }
  const withSeconds = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(rawTime) ? `${rawTime}:00` : rawTime;
  return `${withSeconds}${offsetStr}`;
}

/**
 * Normalizes and validates an Open-Meteo 7-day hourly response into `WeatherForecastSchema`.
 */
export function normalizeOpenMeteoResponse(
  raw: OpenMeteoRawResponse,
  city: CitySlug,
  fetchedAtIso: string,
): WeatherForecast {
  const offsetSeconds = raw.utc_offset_seconds ?? 10_800; // Default Europe/Istanbul (+03:00)
  const offsetStr = formatOffset(offsetSeconds);

  const times = raw.hourly.time;
  const temps = raw.hourly.temperature_2m;
  const precips = raw.hourly.precipitation_probability;
  const codes = raw.hourly.weather_code;

  const limit = Math.min(200, times.length, temps.length, precips.length, codes.length);
  const hourly = [];

  for (let i = 0; i < limit; i += 1) {
    const t = times[i];
    const tempC = temps[i];
    const precipitationProb = precips[i];
    const weatherCode = codes[i];
    if (
      t === undefined ||
      tempC === undefined ||
      precipitationProb === undefined ||
      weatherCode === undefined
    ) {
      continue;
    }
    hourly.push({
      time: toIsoWithOffset(t, offsetStr),
      tempC,
      precipitationProb,
      weatherCode,
    });
  }

  return WeatherForecastSchema.parse({
    city,
    fetchedAt: fetchedAtIso,
    source: 'open-meteo',
    hourly,
  });
}

export interface OpenMeteoCollectorOptions {
  endpointUrl?: string;
  center?: { lat: number; lng: number };
  fixtureData?: OpenMeteoRawResponse;
}

export function createOpenMeteoCollector(
  options: OpenMeteoCollectorOptions = {},
): Collector<WeatherForecast> {
  const endpointUrl =
    options.endpointUrl ??
    (options.center
      ? buildOpenMeteoUrl(options.center.lat, options.center.lng)
      : OPEN_METEO_ANKARA_URL);

  return {
    name: 'open-meteo',
    kind: 'weather',
    sourceUrl: endpointUrl,
    license: 'CC-BY 4.0 (Open-Meteo)',
    rateLimitPerDay: 24,
    minDelayMs: 1100,
    isFullSnapshot: true,

    async collect(ctx: CollectorContext): Promise<CollectorResult<WeatherForecast>> {
      const fetchedAt = ctx.now.toISOString();
      const warnings: string[] = [];

      let raw: OpenMeteoRawResponse | null = options.fixtureData ?? null;
      let etag: string | undefined;
      let lastModified: string | undefined;

      if (!raw) {
        try {
          const res = await ctx.http.requestJson<OpenMeteoRawResponse>(endpointUrl, {
            method: 'GET',
            ...(ctx.etag ? { etag: ctx.etag } : {}),
            ...(ctx.lastModified ? { lastModified: ctx.lastModified } : {}),
            allowedHosts: ['api.open-meteo.com'],
          });

          if (res.notModified) {
            return {
              source: 'open-meteo',
              status: 'not-modified',
              fetchedAt,
              items: [],
              rawCount: 0,
              skippedCount: 0,
              warnings,
              ...(res.etag ? { etag: res.etag } : {}),
              ...(res.lastModified ? { lastModified: res.lastModified } : {}),
            };
          }

          raw = res.data;
          etag = res.etag;
          lastModified = res.lastModified;
        } catch (err: unknown) {
          return {
            source: 'open-meteo',
            status: 'error',
            fetchedAt,
            items: [],
            rawCount: 0,
            skippedCount: 0,
            warnings,
            error: err instanceof Error ? err.message : String(err),
          };
        }
      }

      if (!raw) {
        return {
          source: 'open-meteo',
          status: 'error',
          fetchedAt,
          items: [],
          rawCount: 0,
          skippedCount: 0,
          warnings,
          error: 'Open-Meteo boş yanıt döndürdü.',
        };
      }

      try {
        const forecast = normalizeOpenMeteoResponse(raw, ctx.city, fetchedAt);
        return {
          source: 'open-meteo',
          status: 'ok',
          fetchedAt,
          items: [forecast],
          rawCount: forecast.hourly.length,
          skippedCount: 0,
          warnings,
          ...(etag ? { etag } : {}),
          ...(lastModified ? { lastModified } : {}),
        };
      } catch (err: unknown) {
        return {
          source: 'open-meteo',
          status: 'error',
          fetchedAt,
          items: [],
          rawCount: raw.hourly?.time?.length ?? 0,
          skippedCount: raw.hourly?.time?.length ?? 0,
          warnings,
          error: err instanceof Error ? err.message : String(err),
        };
      }
    },
  };
}
