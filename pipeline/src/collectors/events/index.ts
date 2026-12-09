import type { CityBounds } from '../../core/geo.js';
import type { Place, UbigoEvent } from '../../schemas/index.js';
import type { Collector } from '../base.js';
import { EVENT_SOURCE_CONFIGS, type EventSourceConfig } from './configs.js';
import { createEventCollector } from './factory.js';

export {
  DISALLOWED_SCRAPER_HOSTS,
  EVENT_SOURCE_CONFIGS,
  type EventSourceConfig,
} from './configs.js';
export {
  buildTier3AnkaraDeepLinks,
  buildTier3DeepLinks,
  type Tier3DeepLink,
} from './deep-links.js';
export { createEventCollector, type EventCollectorOptions } from './factory.js';
export { parseEventDateIso, parseEventDocument, inferEventType } from './parser.js';

export function getEventSourceConfig(name: string): EventSourceConfig | undefined {
  return EVENT_SOURCE_CONFIGS.find((c) => c.name === name);
}

export function createAllEventCollectors(
  fixturesBySource: ReadonlyMap<string, string> = new Map(),
  knownPlaces: readonly Place[] = [],
): Collector<UbigoEvent>[] {
  return EVENT_SOURCE_CONFIGS.map((config) => {
    const fixtureHtml = fixturesBySource.get(config.name);
    return createEventCollector(config, {
      ...(fixtureHtml !== undefined ? { fixtureHtml } : {}),
      knownPlaces,
    });
  });
}

export function createEventCollectorsForCity(
  citySlug: string,
  fixturesBySource: ReadonlyMap<string, string> = new Map(),
  knownPlaces: readonly Place[] = [],
  bounds?: CityBounds,
): Collector<UbigoEvent>[] {
  return EVENT_SOURCE_CONFIGS.filter(
    (config) => !config.disabled && (!config.cities || config.cities.includes(citySlug)),
  ).map((config) => {
    const resolvedUrl = config.cityUrls?.[citySlug] ?? config.sourceUrl;
    const resolvedConfig: EventSourceConfig =
      resolvedUrl === config.sourceUrl ? config : { ...config, sourceUrl: resolvedUrl };
    const fixtureHtml = fixturesBySource.get(config.name);
    return createEventCollector(resolvedConfig, {
      ...(fixtureHtml !== undefined ? { fixtureHtml } : {}),
      knownPlaces,
      ...(bounds ? { bounds } : {}),
    });
  });
}
