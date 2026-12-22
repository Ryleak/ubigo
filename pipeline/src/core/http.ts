import { sanitizeHttpsUrl } from '../sanitize.js';
import { installIntermediateCerts } from './intermediate-certs.js';
import { isPathAllowed, parseRobotsTxt, type ParsedRobotsTxt } from './robots.js';

export const DEFAULT_USER_AGENT =
  'UbigoBot/0.1 (+https://github.com/Ryleak/ubigo; polite-open-data-collector)';

export class PoliteHttpError extends Error {
  readonly code:
    | 'INVALID_URL'
    | 'HOST_NOT_ALLOWED'
    | 'ROBOTS_DISALLOWED'
    | 'DAILY_CAP_EXCEEDED'
    | 'TIMEOUT'
    | 'HTTP_ERROR'
    | 'NETWORK_ERROR';
  readonly status?: number | undefined;
  readonly url: string;

  constructor(code: PoliteHttpError['code'], message: string, url: string, status?: number) {
    super(message);
    this.name = 'PoliteHttpError';
    this.code = code;
    this.url = url;
    this.status = status;
  }
}

export interface HttpRequestOptions {
  method?: 'GET' | 'POST' | 'HEAD';
  headers?: Record<string, string>;
  body?: string;
  etag?: string;
  lastModified?: string;
  respectRobotsTxt?: boolean;
  allowedHosts?: readonly string[];
  timeoutMs?: number;
}

export interface HttpResponse<T = string> {
  status: number;
  notModified: boolean;
  data: T | null;
  etag?: string;
  lastModified?: string;
  headers: Record<string, string>;
  url: string;
}

export interface PoliteHttpClientOptions {
  userAgent?: string;
  minDelayMs?: number;
  jitterMs?: number;
  maxConcurrency?: number;
  timeoutMs?: number;
  maxRetries?: number;
  retryBaseMs?: number;
  dailyCapPerHost?: number;
  respectRobotsTxt?: boolean;
  allowedHosts?: readonly string[];
  fetchFn?: typeof fetch;
  sleepFn?: (ms: number) => Promise<void>;
  randomFn?: () => number;
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function parseRetryAfterMs(headerVal: string | null): number | null {
  if (!headerVal) return null;
  const seconds = Number(headerVal.trim());
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(60_000, Math.round(seconds * 1000));
  }
  const dateMs = Date.parse(headerVal);
  if (!Number.isNaN(dateMs)) {
    return Math.min(60_000, Math.max(0, dateMs - Date.now()));
  }
  return null;
}

function isRetryableStatus(status: number): boolean {
  return status === 429 || status === 500 || status === 502 || status === 503 || status === 504;
}

/**
 * Polite HTTP client enforcing HTTPS-only URLs, optional hostname allowlists,
 * `robots.txt` compliance, rate limiting with jitter, bounded concurrency (<= 2),
 * conditional requests (`ETag`/`If-Modified-Since`), retries with exponential backoff,
 * and daily per-host request caps.
 */
export class PoliteHttpClient {
  readonly userAgent: string;
  private readonly minDelayMs: number;
  private readonly jitterMs: number;
  private readonly maxConcurrency: number;
  private readonly timeoutMs: number;
  private readonly maxRetries: number;
  private readonly retryBaseMs: number;
  private readonly dailyCapPerHost: number;
  private readonly respectRobotsTxt: boolean;
  private readonly allowedHosts: readonly string[] | undefined;
  private readonly fetchFn: typeof fetch;
  private readonly sleepFn: (ms: number) => Promise<void>;
  private readonly randomFn: () => number;

  private activeCount = 0;
  private readonly waiters: Array<() => void> = [];
  private readonly lastRequestAtByHost = new Map<string, number>();
  private readonly dailyCountByHost = new Map<string, number>();
  private readonly robotsCache = new Map<string, ParsedRobotsTxt>();

  constructor(options: PoliteHttpClientOptions = {}) {
    this.userAgent = options.userAgent ?? DEFAULT_USER_AGENT;
    this.minDelayMs = options.minDelayMs ?? 1100;
    this.jitterMs = options.jitterMs ?? 400;
    this.maxConcurrency = Math.min(2, Math.max(1, options.maxConcurrency ?? 2));
    this.timeoutMs = options.timeoutMs ?? 15_000;
    this.maxRetries = Math.max(0, options.maxRetries ?? 3);
    this.retryBaseMs = options.retryBaseMs ?? 500;
    this.dailyCapPerHost = Math.max(1, options.dailyCapPerHost ?? 250);
    this.respectRobotsTxt = options.respectRobotsTxt ?? true;
    this.allowedHosts = options.allowedHosts;
    if (!options.fetchFn) installIntermediateCerts();
    this.fetchFn = options.fetchFn ?? fetch;
    this.sleepFn = options.sleepFn ?? defaultSleep;
    this.randomFn = options.randomFn ?? Math.random;
  }

  getHostRequestCount(host: string): number {
    return this.dailyCountByHost.get(host.toLowerCase()) ?? 0;
  }

  private async acquireSlot(): Promise<void> {
    if (this.activeCount < this.maxConcurrency) {
      this.activeCount += 1;
      return;
    }
    await new Promise<void>((resolve) => {
      this.waiters.push(resolve);
    });
    this.activeCount += 1;
  }

  private releaseSlot(): void {
    this.activeCount = Math.max(0, this.activeCount - 1);
    const next = this.waiters.shift();
    if (next) next();
  }

  private incrementDailyCount(host: string, url: string): void {
    const key = host.toLowerCase();
    const count = this.dailyCountByHost.get(key) ?? 0;
    if (count >= this.dailyCapPerHost) {
      throw new PoliteHttpError(
        'DAILY_CAP_EXCEEDED',
        `${key} için günlük istek tavanı (${this.dailyCapPerHost}) aşıldı.`,
        url,
      );
    }
    this.dailyCountByHost.set(key, count + 1);
  }

  private async waitPoliteDelay(host: string, crawlDelayMs: number | null): Promise<void> {
    const key = host.toLowerCase();
    const effectiveMin = Math.max(this.minDelayMs, crawlDelayMs ?? 0);
    const last = this.lastRequestAtByHost.get(key);
    if (last !== undefined && effectiveMin > 0) {
      const elapsed = Date.now() - last;
      const jitter = Math.round(this.jitterMs * this.randomFn());
      const remaining = effectiveMin + jitter - elapsed;
      if (remaining > 0) {
        await this.sleepFn(remaining);
      }
    }
    this.lastRequestAtByHost.set(key, Date.now());
  }

  private async rawFetchWithTimeout(
    url: string,
    init: RequestInit,
    timeoutMs: number,
  ): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await this.fetchFn(url, { ...init, signal: controller.signal });
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw new PoliteHttpError('TIMEOUT', `İstek zaman aşımına uğradı (${timeoutMs} ms)`, url);
      }
      const message = err instanceof Error ? err.message : String(err);
      // `fetch failed` tek başına nedeni söylemez; asıl kod (sertifika, DNS, zaman aşımı) `cause`tadır.
      const cause =
        err instanceof Error ? (err.cause as { code?: unknown } | undefined) : undefined;
      const code = typeof cause?.code === 'string' ? ` (${cause.code})` : '';
      throw new PoliteHttpError('NETWORK_ERROR', `Ağ hatası: ${message}${code}`, url);
    } finally {
      clearTimeout(timer);
    }
  }

  private async getRobotsForOrigin(origin: string, timeoutMs: number): Promise<ParsedRobotsTxt> {
    const cached = this.robotsCache.get(origin);
    if (cached) return cached;

    const robotsUrl = `${origin}/robots.txt`;
    const host = new URL(origin).hostname;
    this.incrementDailyCount(host, robotsUrl);

    try {
      const res = await this.rawFetchWithTimeout(
        robotsUrl,
        {
          method: 'GET',
          headers: { 'User-Agent': this.userAgent, Accept: 'text/plain,*/*' },
        },
        timeoutMs,
      );

      if (res.status === 401 || res.status === 403) {
        const denyAll: ParsedRobotsTxt = {
          rules: [{ allow: false, pattern: '/' }],
          crawlDelayMs: null,
          refusedStatus: res.status,
        };
        this.robotsCache.set(origin, denyAll);
        return denyAll;
      }

      if (!res.ok) {
        const allowAll: ParsedRobotsTxt = { rules: [], crawlDelayMs: null };
        this.robotsCache.set(origin, allowAll);
        return allowAll;
      }

      const body = await res.text();
      const parsed = parseRobotsTxt(body, this.userAgent);
      this.robotsCache.set(origin, parsed);
      return parsed;
    } catch {
      // Transient robots.txt read failures fail-closed on strict crawling if unreachable?
      // Treat network error on robots.txt safely by not caching permanent allow.
      return { rules: [], crawlDelayMs: null };
    }
  }

  async requestText(
    rawUrl: string,
    options: HttpRequestOptions = {},
  ): Promise<HttpResponse<string>> {
    const allowedHosts = options.allowedHosts ?? this.allowedHosts;
    const safeNoHost = sanitizeHttpsUrl(rawUrl);
    if (!safeNoHost) {
      throw new PoliteHttpError(
        'INVALID_URL',
        `Güvensiz veya geçersiz HTTPS URL: ${rawUrl}`,
        rawUrl,
      );
    }
    const safeUrl = sanitizeHttpsUrl(rawUrl, allowedHosts);
    if (!safeUrl) {
      throw new PoliteHttpError('HOST_NOT_ALLOWED', `İzin verilmeyen alan adı: ${rawUrl}`, rawUrl);
    }

    const parsedUrl = new URL(safeUrl);
    const timeoutMs = options.timeoutMs ?? this.timeoutMs;
    const checkRobots = options.respectRobotsTxt ?? this.respectRobotsTxt;

    let crawlDelayMs: number | null = null;
    if (checkRobots) {
      const robots = await this.getRobotsForOrigin(parsedUrl.origin, timeoutMs);
      crawlDelayMs = robots.crawlDelayMs;
      if (robots.refusedStatus !== undefined) {
        throw new PoliteHttpError(
          'HTTP_ERROR',
          `Sunucu bu ağdan erişimi reddetti (robots.txt HTTP ${robots.refusedStatus})`,
          safeUrl,
          robots.refusedStatus,
        );
      }
      const pathAndQuery = `${parsedUrl.pathname}${parsedUrl.search}`;
      if (!isPathAllowed(robots, pathAndQuery)) {
        throw new PoliteHttpError(
          'ROBOTS_DISALLOWED',
          `robots.txt tarafından engellendi: ${pathAndQuery}`,
          safeUrl,
        );
      }
    }

    const headers: Record<string, string> = {
      'User-Agent': this.userAgent,
      Accept: 'application/json, text/plain;q=0.9, */*;q=0.8',
      ...options.headers,
    };
    if (options.etag) headers['If-None-Match'] = options.etag;
    if (options.lastModified) headers['If-Modified-Since'] = options.lastModified;

    await this.acquireSlot();
    try {
      for (let attempt = 0; attempt <= this.maxRetries; attempt += 1) {
        this.incrementDailyCount(parsedUrl.hostname, safeUrl);
        await this.waitPoliteDelay(parsedUrl.hostname, crawlDelayMs);

        try {
          const res = await this.rawFetchWithTimeout(
            safeUrl,
            {
              method: options.method ?? 'GET',
              headers,
              ...(options.body !== undefined ? { body: options.body } : {}),
            },
            timeoutMs,
          );

          const resHeaders: Record<string, string> = {};
          res.headers.forEach((value, key) => {
            resHeaders[key.toLowerCase()] = value;
          });

          const etag = resHeaders['etag'];
          const lastModified = resHeaders['last-modified'];

          if (res.status === 304) {
            return {
              status: 304,
              notModified: true,
              data: null,
              ...(etag ? { etag } : {}),
              ...(lastModified ? { lastModified } : {}),
              headers: resHeaders,
              url: safeUrl,
            };
          }

          if (res.ok) {
            const text = (options.method ?? 'GET') === 'HEAD' ? '' : await res.text();
            return {
              status: res.status,
              notModified: false,
              data: text,
              ...(etag ? { etag } : {}),
              ...(lastModified ? { lastModified } : {}),
              headers: resHeaders,
              url: safeUrl,
            };
          }

          if (attempt < this.maxRetries && isRetryableStatus(res.status)) {
            const retryAfter = parseRetryAfterMs(resHeaders['retry-after'] ?? null);
            const backoff = this.retryBaseMs * 2 ** attempt;
            await this.sleepFn(retryAfter ?? backoff);
            continue;
          }

          throw new PoliteHttpError(
            'HTTP_ERROR',
            `HTTP ${res.status} yanıtı alındı: ${safeUrl}`,
            safeUrl,
            res.status,
          );
        } catch (err: unknown) {
          if (
            err instanceof PoliteHttpError &&
            (err.code === 'TIMEOUT' || err.code === 'NETWORK_ERROR') &&
            attempt < this.maxRetries
          ) {
            const backoff = this.retryBaseMs * 2 ** attempt;
            await this.sleepFn(backoff);
            continue;
          }
          throw err;
        }
      }

      throw new PoliteHttpError('HTTP_ERROR', `Yeniden denemeler tükendi: ${safeUrl}`, safeUrl);
    } finally {
      this.releaseSlot();
    }
  }

  async requestJson<T>(rawUrl: string, options: HttpRequestOptions = {}): Promise<HttpResponse<T>> {
    const res = await this.requestText(rawUrl, options);
    if (res.notModified || res.data === null) {
      return {
        status: res.status,
        notModified: res.notModified,
        data: null,
        ...(res.etag ? { etag: res.etag } : {}),
        ...(res.lastModified ? { lastModified: res.lastModified } : {}),
        headers: res.headers,
        url: res.url,
      };
    }
    const parsed = JSON.parse(res.data) as T;
    return {
      status: res.status,
      notModified: false,
      data: parsed,
      ...(res.etag ? { etag: res.etag } : {}),
      ...(res.lastModified ? { lastModified: res.lastModified } : {}),
      headers: res.headers,
      url: res.url,
    };
  }
}
