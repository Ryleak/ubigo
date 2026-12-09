import { describe, expect, it } from 'vitest';
import { parseFavoritesJson, serializeFavoritesExport } from './favorites';

describe('favorites JSON import/export validation', () => {
  const validSlugs = new Set(['ayranci-tas-firin-pide-lahmacun', 'anitkabir', 'cso-ada-ankara']);

  it('serializes and re-parses exported favorites accurately', () => {
    const raw = serializeFavoritesExport(
      ['anitkabir', 'anitkabir', 'ayranci-tas-firin-pide-lahmacun'],
      new Date('2026-12-08T09:00:00Z'),
    );
    const parsed = parseFavoritesJson(raw, validSlugs);
    expect(parsed).toEqual({
      ok: true,
      slugs: ['anitkabir', 'ayranci-tas-firin-pide-lahmacun'],
      ignoredCount: 0,
    });
  });

  it('rejects malformed JSON and XSS/script payloads inside slugs', () => {
    expect(parseFavoritesJson('{bad json', validSlugs).ok).toBe(false);
    expect(
      parseFavoritesJson(JSON.stringify({ slugs: ['<script>alert(1)</script>'] }), validSlugs).ok,
    ).toBe(false);
    expect(parseFavoritesJson(JSON.stringify({ wrong: 123 }), validSlugs).ok).toBe(false);
  });

  it('ignores unknown slugs cleanly while preserving valid ones', () => {
    const res = parseFavoritesJson(
      JSON.stringify({ version: 1, slugs: ['anitkabir', 'bilinmeyen-mekan'] }),
      validSlugs,
    );
    expect(res).toEqual({
      ok: true,
      slugs: ['anitkabir'],
      ignoredCount: 1,
    });
  });
});
