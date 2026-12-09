import { describe, expect, it } from 'vitest';
import {
  ankaraEvents,
  ankaraMovies,
  ankaraNeighborhoods,
  ankaraPlaces,
  ankaraWeather,
  toPlanPlace,
} from './data';
import { buildPlan, rehydratePlan } from './plan-itinerary';
import { defaultFiltersFor, generatePlan, rehydrateSharedPlan, type PlanCatalog } from './planner';
import {
  buildShareCatalogIndex,
  buildSharedPlanUrl,
  buildShortlistUrl,
  decodeSharedPlanToken,
  decodeShortlistToken,
  encodeSharedPlanToken,
  encodeShortlistToken,
  parsePlanSearchParams,
  parseSharedPlanToken,
  validateSharedPlan,
} from './share-url';

const catalog: PlanCatalog = {
  places: ankaraPlaces.map(toPlanPlace),
  events: ankaraEvents,
  movies: ankaraMovies,
  neighborhoods: ankaraNeighborhoods,
  weather: ankaraWeather,
};

const catalogIndex = buildShareCatalogIndex(catalog);
const TEST_NOW = new Date('2026-12-08T10:05:00+03:00');

function encodeRaw(obj: unknown): string {
  const bytes = new TextEncoder().encode(JSON.stringify(obj));
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

/** Deterministic PRNG (Mulberry32) for reproducible fuzz tests. */
function makeRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s += 0x6d2b79f5;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('share-url compression, Zod validation & security fuzzing', () => {
  it('roundtrips shared plan URL cleanly and preserves identical blocks & timestamps', () => {
    const plan = generatePlan(
      catalog,
      {
        companion: 'date-ilk-bulusma',
        when: 'bu-aksam',
        budget: 2,
        neighborhood: 'kizilay',
        interest: 'sinema',
      },
      TEST_NOW,
    );
    const fullUrl = buildSharedPlanUrl('https://ubigo.github.io/ankara/plan/', plan);
    expect(fullUrl.length).toBeLessThan(350);
    const parsedUrl = new URL(fullUrl);
    const decoded = parsePlanSearchParams(parsedUrl.search, catalogIndex);

    expect(decoded.mode).toBe('plan');
    if (decoded.mode !== 'plan' || !decoded.result.ok) {
      throw new Error('Expected valid decoded plan');
    }

    const restored = rehydrateSharedPlan(
      catalog,
      decoded.result.preferences,
      decoded.result.dateKey,
      decoded.result.blocks,
    );
    expect(restored?.dateKey).toBe(plan.dateKey);
    expect(
      restored?.blocks.map((b) => [b.selected.id, b.selected.startMin, b.selected.endMin]),
    ).toEqual(plan.blocks.map((b) => [b.selected.id, b.selected.startMin, b.selected.endMin]));
  });

  it('roundtrips shortlist voting URL cleanly', () => {
    const slUrl = buildShortlistUrl(
      'https://ubigo.github.io/ankara/plan/',
      'Cuma Akşamı Oylaması',
      [
        { kind: 'p', slug: 'paper-roasting-coffee-tunali' },
        { kind: 'e', slug: ankaraEvents[0]?.slug ?? '' },
        { kind: 'm', slug: ankaraMovies[0]?.slug ?? '' },
      ],
    );
    const parsedUrl = new URL(slUrl);
    const decoded = parsePlanSearchParams(parsedUrl.search, catalogIndex);
    expect(decoded.mode).toBe('shortlist');
    if (decoded.mode !== 'shortlist' || !decoded.result.ok) {
      throw new Error('Expected valid shortlist');
    }
    expect(decoded.result.title).toBe('Cuma Akşamı Oylaması');
    expect(decoded.result.items).toHaveLength(3);
  });

  it('rejects XSS, script URIs, prototype pollution, invalid calendar dates, invalid times & unknown slugs', () => {
    const jsProto = 'java' + 'script:';
    const validPlace = ankaraPlaces[0]?.slug ?? 'anitkabir';

    const maliciousRawStrings = [
      '<script>alert(1)</script>',
      `${jsProto}alert(1)`,
      '"><img src=x onerror=alert(1)>',
      '',
      'abc',
      'a'.repeat(3000),
      '!!!!not-base64!!!!',
    ];
    for (const bad of maliciousRawStrings) {
      expect(decodeSharedPlanToken(bad, catalogIndex).ok).toBe(false);
      expect(decodeShortlistToken(bad, catalogIndex).ok).toBe(false);
    }

    const maliciousPayloads: unknown[] = [
      // XSS in slug
      [1, 0, 1, 2, 'kizilay', 0, '2026-12-08', [['p', '<script>alert(1)</script>', 1140, 1200]]],
      // javascript: in neighborhood
      [1, 0, 1, 2, `${jsProto}alert(1)`, 0, '2026-12-08', [['p', validPlace, 1140, 1200]]],
      // Invalid calendar date (Feb 30)
      [1, 0, 1, 2, 'kizilay', 0, '2026-02-30', [['p', validPlace, 1140, 1200]]],
      // Out-of-range month (13)
      [1, 0, 1, 2, 'kizilay', 0, '2026-13-01', [['p', validPlace, 1140, 1200]]],
      // endMin <= startMin
      [1, 0, 1, 2, 'kizilay', 0, '2026-12-08', [['p', validPlace, 1200, 1140]]],
      // Unknown entity slug (not in catalog)
      [1, 0, 1, 2, 'kizilay', 0, '2026-12-08', [['p', 'hayali-mekan-yok', 1140, 1200]]],
      // Unknown neighborhood slug
      [1, 0, 1, 2, 'olmayan-semt', 0, '2026-12-08', [['p', validPlace, 1140, 1200]]],
      // Invalid budget (99)
      [1, 0, 1, 99, 'kizilay', 0, '2026-12-08', [['p', validPlace, 1140, 1200]]],
      // Wrong version (2)
      [2, 0, 1, 2, 'kizilay', 0, '2026-12-08', [['p', validPlace, 1140, 1200]]],
      // Duplicate block
      [
        1,
        0,
        1,
        2,
        'kizilay',
        0,
        '2026-12-08',
        [
          ['p', validPlace, 1140, 1200],
          ['p', validPlace, 1215, 1300],
        ],
      ],
      // Invalid cinemaId on movie block
      [
        1,
        0,
        1,
        2,
        'kizilay',
        0,
        '2026-12-08',
        [['m', ankaraMovies[0]?.slug ?? '', 1140, 1250, 'sahte-salon']],
      ],
      // Prototype pollution attempt
      JSON.parse('{"__proto__":{"polluted":true}}'),
    ];

    for (const payload of maliciousPayloads) {
      const token = encodeRaw(payload);
      expect(decodeSharedPlanToken(token, catalogIndex).ok).toBe(false);
    }

    // Malicious shortlist titles/items
    const badShortlists: unknown[] = [
      [
        1,
        '<img src=x onerror=alert(1)>',
        [
          ['p', validPlace],
          ['p', 'cso-ada-ankara'],
        ],
      ],
      [
        1,
        `${jsProto}alert(1)`,
        [
          ['p', validPlace],
          ['p', 'cso-ada-ankara'],
        ],
      ],
      [1, 'Geçerli Başlık', [['p', validPlace]]], // < 2 items
      [
        1,
        'Geçerli Başlık',
        [
          ['p', validPlace],
          ['p', 'yok-mekan'],
        ],
      ],
      [
        1,
        'Geçerli Başlık',
        [
          ['p', validPlace],
          ['p', validPlace],
        ],
      ], // duplicate
    ];
    for (const payload of badShortlists) {
      const token = encodeRaw(payload);
      expect(decodeShortlistToken(token, catalogIndex).ok).toBe(false);
    }
  });

  it('survives 500 randomized & mutated fuzz inputs safely without throwing or accepting bad tokens', () => {
    const plan = generatePlan(
      catalog,
      {
        companion: 'arkadas',
        when: 'bu-aksam',
        budget: 2,
        neighborhood: 'kizilay',
        interest: 'etkinlik',
      },
      TEST_NOW,
    );
    const validPlanToken = encodeSharedPlanToken(plan);
    const validShortlistToken = encodeShortlistToken('Grup Listesi', [
      { kind: 'p', slug: ankaraPlaces[0]?.slug ?? 'anitkabir' },
      { kind: 'p', slug: ankaraPlaces[1]?.slug ?? 'cso-ada-ankara' },
    ]);

    const rng = makeRng(20261208);
    const alphabet =
      'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-<>/?&="\'{}:;[]';

    for (let i = 0; i < 500; i += 1) {
      let mutated: string;
      const mode = i % 4;
      if (mode === 0) {
        // Random ASCII/Unicode garbage
        const len = Math.floor(rng() * 180);
        let s = '';
        for (let k = 0; k < len; k += 1) {
          s += alphabet[Math.floor(rng() * alphabet.length)] ?? 'x';
        }
        mutated = s;
      } else if (mode === 1) {
        // Mutate valid plan token at random index (avoiding exact identity)
        const idx = Math.floor(rng() * validPlanToken.length);
        const replacement = alphabet[Math.floor(rng() * alphabet.length)] ?? '!';
        const candidate =
          validPlanToken.slice(0, idx) + replacement + validPlanToken.slice(idx + 1);
        mutated = candidate === validPlanToken ? candidate + 'X' : candidate;
      } else if (mode === 2) {
        // Truncate valid token
        const cut = Math.max(0, Math.floor(rng() * (validPlanToken.length - 1)));
        mutated = validPlanToken.slice(0, cut);
      } else {
        // Mutate valid shortlist token
        const idx = Math.floor(rng() * validShortlistToken.length);
        const candidate =
          validShortlistToken.slice(0, idx) + '<script>' + validShortlistToken.slice(idx + 1);
        mutated = candidate;
      }

      const pRes = decodeSharedPlanToken(mutated, catalogIndex);
      const kRes = decodeShortlistToken(mutated, catalogIndex);
      const qRes = parsePlanSearchParams(`?p=${encodeURIComponent(mutated)}`, catalogIndex);

      if (pRes.ok) {
        // In the astronomically rare case a single-char mutation hits valid base64 JSON,
        // Zod + catalog allowlist must still guarantee every slug & date is strictly valid.
        expect(pRes.blocks.length).toBeGreaterThan(0);
        for (const b of pRes.blocks) {
          expect(
            b.kind === 'p'
              ? catalogIndex.placeSlugs.has(b.slug)
              : b.kind === 'e'
                ? catalogIndex.eventSlugs.has(b.slug)
                : catalogIndex.movieSlugs.has(b.slug),
          ).toBe(true);
        }
      }
      expect(kRes.ok).toBe(false);
      expect(qRes.mode).toBe('plan');
    }
  });

  it('keeps short default plans on the legacy v1 format and decodes hand-made v1 links', () => {
    const plan = generatePlan(
      catalog,
      {
        companion: 'arkadas',
        when: 'bu-aksam',
        budget: 2,
        neighborhood: 'kizilay',
        interest: 'etkinlik',
      },
      TEST_NOW,
    );
    const raw = JSON.parse(
      new TextDecoder().decode(
        Uint8Array.from(
          atob(encodeSharedPlanToken(plan).replace(/-/g, '+').replace(/_/g, '/')),
          (c) => c.charCodeAt(0),
        ),
      ),
    ) as unknown[];
    expect(raw[0]).toBe(1);

    const validPlace = ankaraPlaces[0]?.slug ?? '';
    const legacy = encodeRaw([
      1,
      2,
      1,
      2,
      'kizilay',
      3,
      '2026-12-08',
      [['p', validPlace, 1140, 1215]],
    ]);
    const decoded = decodeSharedPlanToken(legacy, catalogIndex);
    expect(decoded.ok).toBe(true);
    if (!decoded.ok) return;
    expect(decoded.preferences.duration).toBeUndefined();
    const restored = rehydratePlan(catalog, decoded.preferences, decoded.dateKey, decoded.blocks);
    expect(restored?.blocks[0]?.selected.slug).toBe(validPlace);
  });

  it('roundtrips weekend (v2) plans with days, slots, filters and Sunday neighborhood', () => {
    const plan = buildPlan(
      catalog,
      {
        companion: 'gece-dans',
        when: 'hafta-sonu',
        budget: 3,
        neighborhood: 'tunali-kavaklidere',
        interest: 'etkinlik',
        duration: 'hafta-sonu',
        filters: { ...defaultFiltersFor('gece-dans'), alkolsuz: true },
      },
      TEST_NOW,
    );
    const url = buildSharedPlanUrl('https://ubigo.github.io/ankara/plan/', plan);
    expect(url.length).toBeLessThan(4200);
    const decoded = parsePlanSearchParams(new URL(url).search, catalogIndex);
    if (decoded.mode !== 'plan' || !decoded.result.ok) throw new Error('v2 decode failed');
    const prefs = decoded.result.preferences;
    expect(prefs.duration).toBe('hafta-sonu');
    expect(prefs.filters?.alkolsuz).toBe(true);
    expect(prefs.neighborhood2).toBe(plan.preferences.neighborhood2);
    const restored = rehydratePlan(catalog, prefs, decoded.result.dateKey, decoded.result.blocks);
    expect(
      restored?.blocks.map((b) => [b.selected.id, b.day, b.slotId, b.selected.startMin]),
    ).toEqual(plan.blocks.map((b) => [b.selected.id, b.day, b.slotId, b.selected.startMin]));
  });

  it('rejects malicious or inconsistent v2 payloads', () => {
    const p = ankaraPlaces[0]?.slug ?? '';
    const q = ankaraPlaces[1]?.slug ?? '';
    const ok = [2, 0, 1, 2, 'kizilay', 0, '2026-12-12', 2, 1, 'ulus', [['p', p, 600, 700, 0, 1]]];
    expect(decodeSharedPlanToken(encodeRaw(ok), catalogIndex).ok).toBe(true);
    const bad: unknown[] = [
      // Day 1 without weekend duration
      [2, 0, 1, 2, 'kizilay', 0, '2026-12-12', 1, 1, '', [['p', p, 600, 700, 1, 1]]],
      // Sunday neighborhood on a non-weekend plan
      [2, 0, 1, 2, 'kizilay', 0, '2026-12-12', 1, 1, 'ulus', [['p', p, 600, 700, 0, 1]]],
      // Unknown Sunday neighborhood
      [2, 0, 1, 2, 'kizilay', 0, '2026-12-12', 2, 1, 'olmayan-semt', [['p', p, 600, 700, 0, 1]]],
      // Filter bits out of range
      [2, 0, 1, 2, 'kizilay', 0, '2026-12-12', 2, 999, '', [['p', p, 600, 700, 0, 1]]],
      // Slot index out of range
      [2, 0, 1, 2, 'kizilay', 0, '2026-12-12', 2, 1, '', [['p', p, 600, 700, 0, 99]]],
      // Duration index out of range
      [2, 0, 1, 2, 'kizilay', 0, '2026-12-12', 7, 1, '', [['p', p, 600, 700, 0, 1]]],
      // Day 2 (only 0/1 allowed)
      [2, 0, 1, 2, 'kizilay', 0, '2026-12-12', 2, 1, '', [['p', p, 600, 700, 2, 1]]],
      // Cinema id on a place block
      [
        2,
        0,
        1,
        2,
        'kizilay',
        0,
        '2026-12-12',
        2,
        1,
        '',
        [['p', p, 600, 700, 0, 1, 'buyulu-fener']],
      ],
      // XSS in slug
      [2, 0, 1, 2, 'kizilay', 0, '2026-12-12', 2, 1, '', [['p', '<img src=x>', 600, 700, 0, 1]]],
      // End before start
      [2, 0, 1, 2, 'kizilay', 0, '2026-12-12', 2, 1, '', [['p', p, 700, 600, 0, 1]]],
      // Duplicate stop
      [
        2,
        0,
        1,
        2,
        'kizilay',
        0,
        '2026-12-12',
        2,
        1,
        '',
        [
          ['p', p, 600, 700, 0, 1],
          ['p', p, 720, 800, 1, 3],
        ],
      ],
      // Too many blocks
      [
        2,
        0,
        1,
        2,
        'kizilay',
        0,
        '2026-12-12',
        2,
        1,
        '',
        Array.from({ length: 25 }, (_, i) => ['p', i % 2 ? p : q, 600, 700, 0, 1]),
      ],
      // Extra trailing field
      [2, 0, 1, 2, 'kizilay', 0, '2026-12-12', 2, 1, '', [['p', p, 600, 700, 0, 1]], 'x'],
    ];
    for (const payload of bad) {
      expect(decodeSharedPlanToken(encodeRaw(payload), catalogIndex).ok).toBe(false);
    }
  });

  it('parses structurally without a catalog, then validates against the loaded catalog', () => {
    const p = ankaraPlaces[0]?.slug ?? '';
    const token = encodeRaw([
      2,
      0,
      1,
      2,
      'kizilay',
      0,
      '2026-12-09',
      1,
      0,
      '',
      [['p', p, 600, 700, 0, 3]],
    ]);
    const parsed = parseSharedPlanToken(token);
    expect(parsed.ok).toBe(true);
    const emptyIndex = buildShareCatalogIndex({ ...catalog, places: [] });
    expect(validateSharedPlan(parsed, emptyIndex).ok).toBe(false);
    expect(validateSharedPlan(parsed, catalogIndex).ok).toBe(true);
  });
});
