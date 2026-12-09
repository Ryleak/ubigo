import { describe, expect, it } from 'vitest';
import { getWeatherForEventHour, type WeatherForecastData } from './weather';

const sampleForecast: WeatherForecastData = {
  city: 'ankara',
  fetchedAt: '2026-12-08T06:00:00Z',
  source: 'open-meteo',
  hourly: [
    { time: '2026-12-08T18:00:00+03:00', tempC: 4.4, precipitationProb: 20, weatherCode: 3 },
    { time: '2026-12-08T21:00:00+03:00', tempC: 2.1, precipitationProb: 75, weatherCode: 61 },
  ],
};

describe('Event Hour Weather Matching', () => {
  it('matches nearest forecast hour and surfaces rain warning when precipitation is high', () => {
    const clearEvening = getWeatherForEventHour(sampleForecast, '2026-12-08T18:30:00+03:00');
    expect(clearEvening?.tempC).toBe(4);
    expect(clearEvening?.isRainWarning).toBe(false);
    expect(clearEvening?.shortText).toBe('☁️ 4°');

    const rainyNight = getWeatherForEventHour(sampleForecast, '2026-12-08T20:30:00+03:00');
    expect(rainyNight?.tempC).toBe(2);
    expect(rainyNight?.isRainWarning).toBe(true);
    expect(rainyNight?.shortText).toContain('🌧️ 2°');
    expect(rainyNight?.shortText).toContain('%75 yağış');
  });

  it('yağış olasılığı vermeyen kaynakta oran yerine hava durumunu yazar', () => {
    const snowy = getWeatherForEventHour(
      {
        ...sampleForecast,
        source: 'met-norway',
        hourly: [{ time: '2026-12-08T20:00:00+03:00', tempC: -1.2, weatherCode: 73 }],
      },
      '2026-12-08T20:00:00+03:00',
    );
    expect(snowy?.isRainWarning).toBe(true);
    expect(snowy?.precipitationProb).toBeUndefined();
    expect(snowy?.shortText).toBe('❄️ -1° · Karlı');
  });

  it('returns null if event timestamp is outside +/- 90 min of forecast data', () => {
    expect(getWeatherForEventHour(sampleForecast, '2026-12-20T20:00:00+03:00')).toBeNull();
  });
});
