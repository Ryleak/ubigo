import { describe, expect, it } from 'vitest';
import { PoliteHttpClient, PoliteHttpError } from './http.js';

function makeResponse(body: string, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(status === 304 ? null : body, { status, headers });
}

describe('PoliteHttpClient — User-Agent, robots, rate limit, retry & conditional requests', () => {
  it('sends identifiable User-Agent and respects robots.txt Disallow', async () => {
    const calls: Array<{ url: string; ua: string | null }> = [];
    const fetchFn: typeof fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const headers = new Headers(init?.headers);
      calls.push({ url, ua: headers.get('user-agent') });
      if (url.endsWith('/robots.txt')) {
        return makeResponse('User-agent: *\nDisallow: /private/\nCrawl-delay: 1\n');
      }
      return makeResponse(JSON.stringify({ ok: true }), 200, { ETag: '"v1"' });
    };

    const sleepDurations: number[] = [];
    const client = new PoliteHttpClient({
      minDelayMs: 100,
      jitterMs: 0,
      fetchFn,
      sleepFn: async (ms) => {
        sleepDurations.push(ms);
      },
    });

    const okRes = await client.requestJson<{ ok: boolean }>('https://example.org/public/data.json');
    expect(okRes.status).toBe(200);
    expect(okRes.data).toEqual({ ok: true });
    expect(okRes.etag).toBe('"v1"');
    expect(calls[0]?.url).toBe('https://example.org/robots.txt');
    expect(calls[1]?.ua).toContain('UbigoBot/');

    await expect(
      client.requestJson('https://example.org/private/secret.json'),
    ).rejects.toMatchObject({ code: 'ROBOTS_DISALLOWED' });
  });

  it('robots.txt 403 ise istek atmaz ve bunu robots yasağı değil erişim reddi olarak bildirir', async () => {
    const asked: string[] = [];
    const client = new PoliteHttpClient({
      minDelayMs: 0,
      fetchFn: async (input) => {
        asked.push(String(input));
        return makeResponse('', 403);
      },
    });
    await expect(client.requestText('https://example.org/liste')).rejects.toMatchObject({
      code: 'HTTP_ERROR',
      status: 403,
    });
    expect(asked).toEqual(['https://example.org/robots.txt']);
  });

  it('ağ hatasında asıl nedeni yazar', async () => {
    const client = new PoliteHttpClient({
      minDelayMs: 0,
      maxRetries: 0,
      respectRobotsTxt: false,
      fetchFn: async () => {
        throw new TypeError('fetch failed', { cause: { code: 'DEPTH_ZERO_SELF_SIGNED_CERT' } });
      },
    });
    await expect(client.requestText('https://example.org/')).rejects.toThrow(
      'fetch failed (DEPTH_ZERO_SELF_SIGNED_CERT)',
    );
  });

  it('handles 304 Not Modified via ETag and enforces Retry-After / exponential backoff on 429', async () => {
    let attempt = 0;
    const sleeps: number[] = [];
    const fetchFn: typeof fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/robots.txt')) {
        return makeResponse('', 404);
      }
      const headers = new Headers(init?.headers);
      if (headers.get('if-none-match') === '"etag-1"') {
        return makeResponse('', 304, { ETag: '"etag-1"' });
      }
      attempt += 1;
      if (attempt === 1) {
        return makeResponse('rate limited', 429, { 'Retry-After': '2' });
      }
      return makeResponse('{"count":42}', 200, { ETag: '"etag-1"' });
    };

    const client = new PoliteHttpClient({
      minDelayMs: 0,
      jitterMs: 0,
      maxRetries: 2,
      retryBaseMs: 250,
      fetchFn,
      sleepFn: async (ms) => {
        sleeps.push(ms);
      },
    });

    const first = await client.requestJson<{ count: number }>('https://api.example.org/items');
    expect(first.data).toEqual({ count: 42 });
    expect(attempt).toBe(2);
    expect(sleeps).toContain(2000);

    const cached = await client.requestJson<{ count: number }>('https://api.example.org/items', {
      etag: '"etag-1"',
    });
    expect(cached.notModified).toBe(true);
    expect(cached.status).toBe(304);
    expect(cached.data).toBeNull();
  });

  it('enforces maxConcurrency <= 2, dailyCapPerHost, timeout, and HTTPS-only SSRF guards', async () => {
    let active = 0;
    let maxObserved = 0;
    const fetchFn: typeof fetch = async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/robots.txt')) return makeResponse('User-agent: *\nDisallow:\n');
      active += 1;
      maxObserved = Math.max(maxObserved, active);
      await new Promise((r) => setTimeout(r, 15));
      active -= 1;
      return makeResponse('ok');
    };

    const client = new PoliteHttpClient({
      minDelayMs: 0,
      jitterMs: 0,
      maxConcurrency: 5, // capped internally at 2
      dailyCapPerHost: 10,
      allowedHosts: ['allowed.example.org'],
      fetchFn,
      sleepFn: async () => {},
    });

    await expect(client.requestText('http://allowed.example.org/x')).rejects.toBeInstanceOf(
      PoliteHttpError,
    );
    await expect(client.requestText('https://evil.example.org/x')).rejects.toMatchObject({
      code: 'HOST_NOT_ALLOWED',
    });

    await Promise.all([
      client.requestText('https://allowed.example.org/1'),
      client.requestText('https://allowed.example.org/2'),
      client.requestText('https://allowed.example.org/3'),
      client.requestText('https://allowed.example.org/4'),
    ]);
    expect(maxObserved).toBeLessThanOrEqual(2);

    const cappedClient = new PoliteHttpClient({
      respectRobotsTxt: false,
      dailyCapPerHost: 2,
      minDelayMs: 0,
      jitterMs: 0,
      fetchFn: async () => makeResponse('ok'),
      sleepFn: async () => {},
    });
    await cappedClient.requestText('https://cap.example.org/1');
    await cappedClient.requestText('https://cap.example.org/2');
    await expect(cappedClient.requestText('https://cap.example.org/3')).rejects.toMatchObject({
      code: 'DAILY_CAP_EXCEEDED',
    });
  });

  it('aborts slow responses on timeout', async () => {
    const fetchFn: typeof fetch = (_input, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          const err = new Error('Aborted');
          err.name = 'AbortError';
          reject(err);
        });
      });

    const client = new PoliteHttpClient({
      respectRobotsTxt: false,
      timeoutMs: 15,
      maxRetries: 0,
      minDelayMs: 0,
      jitterMs: 0,
      fetchFn,
      sleepFn: async () => {},
    });

    await expect(client.requestText('https://slow.example.org/data')).rejects.toMatchObject({
      code: 'TIMEOUT',
    });
  });
});
