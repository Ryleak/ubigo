import { describe, expect, it } from 'vitest';
import { isPathAllowed, parseRobotsTxt } from './robots.js';

describe('robots.txt parser & matcher', () => {
  it('enforces longest-match Allow/Disallow rules and Crawl-delay', () => {
    const robots = `
User-agent: *
Disallow: /admin
Disallow: /api/private/
Allow: /api/private/health$
Crawl-delay: 2.5
`;
    const parsed = parseRobotsTxt(robots, 'UbigoBot/0.1');
    expect(parsed.crawlDelayMs).toBe(2500);
    expect(isPathAllowed(parsed, '/ankara/etkinlikler')).toBe(true);
    expect(isPathAllowed(parsed, '/admin/users')).toBe(false);
    expect(isPathAllowed(parsed, '/api/private/secret')).toBe(false);
    expect(isPathAllowed(parsed, '/api/private/health')).toBe(true);
    expect(isPathAllowed(parsed, '/api/private/health/extra')).toBe(false);
  });

  it('prefers specific User-agent group over wildcard group', () => {
    const robots = `
User-agent: *
Disallow: /

User-agent: UbigoBot
Allow: /api/
Disallow: /secret
`;
    const parsed = parseRobotsTxt(robots, 'UbigoBot/0.1 (+https://ubigo.example)');
    expect(isPathAllowed(parsed, '/api/places')).toBe(true);
    expect(isPathAllowed(parsed, '/secret')).toBe(false);
  });

  it('allows all paths when Disallow is empty', () => {
    const parsed = parseRobotsTxt('User-agent: *\nDisallow:\n', 'UbigoBot/0.1');
    expect(isPathAllowed(parsed, '/anything')).toBe(true);
  });
});
