import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { SafeHttpsUrlSchema, SafeTextSchema, sanitizeHttpsUrl, sanitizeText } from './sanitize.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const xssFixtures = JSON.parse(
  readFileSync(path.resolve(__dirname, '..', 'fixtures', 'xss-payloads.json'), 'utf8'),
) as {
  textVectors: Array<{
    label: string;
    input: string;
    mustNotContain: string[];
    mustContain: string;
  }>;
  unsafeUrls: string[];
};

describe('sanitizeText — XSS & untrusted input defense', () => {
  it('strips script tags and their contents completely', () => {
    const payload = 'Güzel Pideci<script>alert(document.cookie)</script> Ayrancı';
    expect(sanitizeText(payload)).toBe('Güzel Pideci Ayrancı');
  });

  it('strips img onerror and broken HTML injection vectors', () => {
    const payload = '"><img src=x onerror=alert(1)>Meşhur Lahmacun';
    const clean = sanitizeText(payload);
    expect(clean).not.toContain('<');
    expect(clean).not.toContain('>');
    expect(clean).not.toContain('onerror');
    expect(clean).toContain('Meşhur Lahmacun');
  });

  it('removes control characters and enforces maxLength', () => {
    const payload = 'CSO\u0000 Ada\u0007   Ankara   Konseri';
    expect(sanitizeText(payload, 14)).toBe('CSO Ada Ankara');
  });

  it('preserves valid Turkish text and normal ampersands', () => {
    expect(sanitizeText('Ayrancı Taş Fırın & Çankaya Kebap')).toBe(
      'Ayrancı Taş Fırın & Çankaya Kebap',
    );
  });

  it('rejects empty strings after stripping malicious-only payloads via SafeTextSchema', () => {
    const result = SafeTextSchema().safeParse('<script>evil()</script>');
    expect(result.success).toBe(false);
  });

  for (const vec of xssFixtures.textVectors) {
    it(`neutralizes fixture XSS vector: ${vec.label}`, () => {
      const clean = sanitizeText(vec.input);
      for (const bad of vec.mustNotContain) {
        expect(clean.toLowerCase()).not.toContain(bad.toLowerCase());
      }
      expect(clean).toContain(vec.mustContain);
    });
  }
});

describe('sanitizeHttpsUrl — URL protocol & host allowlist defense', () => {
  const maliciousUrls = [
    ['java', 'script:alert(1)'].join(''),
    ['JAVA', 'SCRIPT:alert(1)'].join(''),
    'data:text/html,<script>alert(1)</script>',
    'vbscript:msgbox(1)',
    'http://insecure.example.com/test',
    'https://user:pass@evil.example.com/',
    'not-a-url',
    ...xssFixtures.unsafeUrls,
  ];

  for (const url of maliciousUrls) {
    it(`rejects unsafe URL: ${url}`, () => {
      const allowlist = url.includes('evil-google') ? ['google.com'] : undefined;
      expect(sanitizeHttpsUrl(url, allowlist)).toBeNull();
      expect(SafeHttpsUrlSchema(allowlist).safeParse(url).success).toBe(false);
    });
  }

  it('accepts valid HTTPS URLs and enforces optional hostname allowlist', () => {
    expect(sanitizeHttpsUrl('https://csoadaankara.gov.tr/etkinlikler')).toBe(
      'https://csoadaankara.gov.tr/etkinlikler',
    );
    expect(sanitizeHttpsUrl('https://www.bubilet.com.tr/ankara', ['bubilet.com.tr'])).toBe(
      'https://www.bubilet.com.tr/ankara',
    );
    expect(sanitizeHttpsUrl('https://evil-bubilet.com.tr/phish', ['bubilet.com.tr'])).toBeNull();
  });
});
