import { WeatherForecastSchema, type CitySlug, type WeatherForecast } from '../schemas/index.js';
import type { Collector, CollectorContext, CollectorResult } from './base.js';

const HOUR_MS = 3_600_000;
const MAX_HOURLY = 200;

/** MET Norway koşulları gereği koordinat en çok 4 ondalık basamakla istenir. */
export function buildMetNorwayUrl(lat = 39.9208, lng = 32.8541): string {
  return `https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${lat.toFixed(4)}&lon=${lng.toFixed(4)}`;
}

interface MetPeriod {
  summary?: { symbol_code?: string };
}

export interface MetNorwayRawResponse {
  properties: {
    timeseries: {
      time: string;
      data: {
        instant: { details: { air_temperature?: number } };
        next_1_hours?: MetPeriod;
        next_6_hours?: MetPeriod;
      };
    }[];
  };
}

/** MET Norway `symbol_code` değerini sitenin kullandığı WMO hava koduna çevirir. */
export function metSymbolToWmo(symbolCode: string): number {
  const s = symbolCode.replace(/_(day|night|polartwilight)$/, '');
  if (s.includes('thunder')) return 95;
  if (s.includes('snow')) return s.startsWith('light') ? 71 : s.startsWith('heavy') ? 75 : 73;
  if (s.includes('sleet')) return 67;
  if (s.includes('showers')) return s.startsWith('heavy') ? 82 : 80;
  if (s.includes('rain')) return s.startsWith('light') ? 61 : s.startsWith('heavy') ? 65 : 63;
  if (s === 'fog') return 45;
  if (s === 'clearsky') return 0;
  if (s === 'fair') return 1;
  if (s === 'partlycloudy') return 2;
  return 3;
}

function toIstanbulIso(ms: number): string {
  return `${new Date(ms + 3 * HOUR_MS).toISOString().slice(0, 19)}+03:00`;
}

/**
 * İlk ~2,5 gün saatlik, sonrası 6 saatlik gelir. 6 saatlik bölümde sıcaklık iki nokta
 * arasında doğrusal tamamlanır, gökyüzü durumu o 6 saatlik dilimin özetidir.
 * Türkiye için yağış olasılığı verilmediğinden `precipitationProb` yazılmaz.
 */
export function normalizeMetNorwayResponse(
  raw: MetNorwayRawResponse,
  city: CitySlug,
  fetchedAtIso: string,
): WeatherForecast {
  const points = raw.properties.timeseries.flatMap((p) => {
    const ms = Date.parse(p.time);
    const temp = p.data.instant.details.air_temperature;
    const symbol =
      p.data.next_1_hours?.summary?.symbol_code ?? p.data.next_6_hours?.summary?.symbol_code;
    return Number.isNaN(ms) || temp === undefined ? [] : [{ ms, temp, symbol }];
  });

  const hourly = [];
  for (const [i, p] of points.entries()) {
    if (!p.symbol) continue;
    const next = points[i + 1];
    const gapHours = next ? Math.round((next.ms - p.ms) / HOUR_MS) : 1;
    // Beklenenden uzun boşluk uydurma veriyle doldurulmaz.
    const steps = gapHours >= 1 && gapHours <= 6 ? gapHours : 1;
    for (let h = 0; h < steps; h += 1) {
      const temp = next && steps > 1 ? p.temp + ((next.temp - p.temp) * h) / steps : p.temp;
      hourly.push({
        time: toIstanbulIso(p.ms + h * HOUR_MS),
        tempC: Math.round(temp * 10) / 10,
        weatherCode: metSymbolToWmo(p.symbol),
      });
    }
  }
  if (hourly.length === 0) throw new Error('MET Norway yanıtında tahmin yok.');

  return WeatherForecastSchema.parse({
    city,
    fetchedAt: fetchedAtIso,
    source: 'met-norway',
    hourly: hourly.slice(0, MAX_HOURLY),
  });
}

export interface MetNorwayCollectorOptions {
  center?: { lat: number; lng: number };
  fixtureData?: MetNorwayRawResponse;
}

export function createMetNorwayCollector(
  options: MetNorwayCollectorOptions = {},
): Collector<WeatherForecast> {
  const sourceUrl = buildMetNorwayUrl(options.center?.lat, options.center?.lng);

  return {
    name: 'met-norway',
    kind: 'weather',
    sourceUrl,
    license: 'CC-BY 4.0 (MET Norway)',
    rateLimitPerDay: 24,
    minDelayMs: 1100,
    isFullSnapshot: true,

    async collect(ctx: CollectorContext): Promise<CollectorResult<WeatherForecast>> {
      const fetchedAt = ctx.now.toISOString();
      try {
        const raw =
          options.fixtureData ??
          (
            await ctx.http.requestJson<MetNorwayRawResponse>(sourceUrl, {
              method: 'GET',
              allowedHosts: ['api.met.no'],
            })
          ).data;
        if (!raw) throw new Error('MET Norway boş yanıt döndürdü.');
        const forecast = normalizeMetNorwayResponse(raw, ctx.city, fetchedAt);
        return {
          source: 'met-norway',
          status: 'ok',
          fetchedAt,
          items: [forecast],
          rawCount: raw.properties.timeseries.length,
          skippedCount: 0,
          warnings: [],
        };
      } catch (err: unknown) {
        return {
          source: 'met-norway',
          status: 'error',
          fetchedAt,
          items: [],
          rawCount: 0,
          skippedCount: 0,
          warnings: [],
          error: err instanceof Error ? err.message : String(err),
        };
      }
    },
  };
}
