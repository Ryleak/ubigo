export interface HourlyWeatherPoint {
  time: string;
  tempC: number;
  precipitationProb?: number;
  weatherCode: number;
}

export interface WeatherForecastData {
  city: string;
  fetchedAt: string;
  source: 'met-norway' | 'open-meteo';
  hourly: HourlyWeatherPoint[];
}

export interface EventWeatherBadge {
  tempC: number;
  precipitationProb?: number;
  weatherCode: number;
  icon: string;
  label: string;
  isRainWarning: boolean;
  shortText: string;
}

function describeWmoCode(code: number): { icon: string; label: string; isPrecip: boolean } {
  if (code === 0) return { icon: '☀️', label: 'Açık', isPrecip: false };
  if (code === 1 || code === 2) return { icon: '🌤️', label: 'Az bulutlu', isPrecip: false };
  if (code === 3) return { icon: '☁️', label: 'Bulutlu', isPrecip: false };
  if (code === 45 || code === 48) return { icon: '🌫️', label: 'Sisli', isPrecip: false };
  if (code >= 51 && code <= 67) return { icon: '🌧️', label: 'Yağmurlu', isPrecip: true };
  if (code >= 71 && code <= 77) return { icon: '❄️', label: 'Karlı', isPrecip: true };
  if (code >= 80 && code <= 86) return { icon: '🌦️', label: 'Sağanak', isPrecip: true };
  if (code >= 95) return { icon: '⛈️', label: 'Fırtına', isPrecip: true };
  return { icon: '☁️', label: 'Parçalı bulutlu', isPrecip: false };
}

/**
 * Matches an event's start timestamp against the pre-fetched `weather.json`
 * (zero 3rd-party client calls) within +/- 90 minutes.
 */
export function getWeatherForEventHour(
  forecast: WeatherForecastData | null | undefined,
  startsAtIso: string,
): EventWeatherBadge | null {
  if (!forecast || forecast.hourly.length === 0) return null;
  const targetMs = Date.parse(startsAtIso);
  if (Number.isNaN(targetMs)) return null;

  let best: HourlyWeatherPoint | null = null;
  let bestDiff = Number.POSITIVE_INFINITY;

  for (const h of forecast.hourly) {
    const tMs = Date.parse(h.time);
    if (Number.isNaN(tMs)) continue;
    const diff = Math.abs(tMs - targetMs);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = h;
    }
  }

  if (!best || bestDiff > 90 * 60 * 1000) return null;

  const roundedTemp = Math.round(best.tempC);
  const desc = describeWmoCode(best.weatherCode);
  const isRainWarning = desc.isPrecip || (best.precipitationProb ?? 0) >= 50;
  const prob =
    best.precipitationProb === undefined ? undefined : Math.round(best.precipitationProb);
  const shortText = isRainWarning
    ? `${desc.icon} ${roundedTemp}° · ${prob === undefined ? desc.label : `%${prob} yağış`}`
    : `${desc.icon} ${roundedTemp}°`;

  return {
    tempC: roundedTemp,
    ...(prob === undefined ? {} : { precipitationProb: prob }),
    weatherCode: best.weatherCode,
    icon: desc.icon,
    label: desc.label,
    isRainWarning,
    shortText,
  };
}
