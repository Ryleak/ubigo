import type { CitySlug, Neighborhood } from '../schemas/index.js';
import type { PoliteHttpClient } from '../core/http.js';

export interface CollectorLogger {
  info: (msg: string) => void;
  warn: (msg: string) => void;
  error: (msg: string) => void;
}

export interface CollectorContext {
  city: CitySlug;
  now: Date;
  http: PoliteHttpClient;
  neighborhoods: readonly Neighborhood[];
  etag?: string;
  lastModified?: string;
  logger?: CollectorLogger;
}

export interface CollectorResult<T> {
  source: string;
  status: 'ok' | 'not-modified' | 'skipped' | 'error';
  fetchedAt: string;
  items: T[];
  rawCount: number;
  skippedCount: number;
  warnings: string[];
  etag?: string;
  lastModified?: string;
  error?: string;
}

export interface Collector<TOutput> {
  readonly name: string;
  readonly kind: 'places' | 'weather' | 'events' | 'movies';
  readonly sourceUrl: string;
  readonly license: string;
  readonly rateLimitPerDay: number;
  readonly minDelayMs: number;
  readonly isFullSnapshot: boolean;
  collect(ctx: CollectorContext): Promise<CollectorResult<TOutput>>;
}
