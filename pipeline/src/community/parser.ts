import { normalizeTurkish } from '../core/text-tr.js';
import { sanitizeHttpsUrl, sanitizeText } from '../sanitize.js';
import type { CitySlug, CommunitySubmissionKind } from '../schemas/index.js';

export interface RawCommunityIssue {
  issueNumber: number;
  title: string;
  body: string;
  labels?: readonly string[];
  state?: 'open' | 'closed';
  createdAt: string;
  updatedAt?: string;
  closedAt?: string;
  htmlUrl?: string;
}

export interface RawFormFields {
  title: string;
  city: string;
  category: string;
  placeName: string;
  neighborhood: string;
  link: string;
  reason: string;
  reportKind: string;
  pageUrl: string;
  details: string;
}

export interface ParsedCommunityIssue {
  issueNumber: number;
  kind: CommunitySubmissionKind;
  state: 'open' | 'closed';
  labels: string[];
  createdAt: string;
  updatedAt: string;
  closedAt?: string;
  issueUrl?: string;
  rawFields: RawFormFields;
  clean: {
    title: string;
    cityLabel: string;
    citySlug: CitySlug;
    categoryLabel: string;
    placeName: string;
    neighborhoodText: string;
    linkUrl: string | null;
    reason: string;
    reportKind: string;
    pageUrlOrLabel: string;
    details: string;
  };
}

/**
 * Parses a GitHub Issue Form Markdown body (`### Header\n\nValue`) into normalized section maps.
 */
export function parseIssueFormSections(body: string): Map<string, string> {
  const sections = new Map<string, string>();
  const lines = body.split(/\r?\n/);
  let currentHeader: string | null = null;
  let buffer: string[] = [];

  const flush = () => {
    if (!currentHeader) return;
    const rawVal = buffer.join('\n').trim();
    const cleaned = rawVal === '_No response_' || rawVal === 'No response' ? '' : rawVal;
    sections.set(normalizeTurkish(currentHeader), cleaned);
  };

  for (const line of lines) {
    const headerMatch = /^#{2,3}\s+(.+?)\s*$/.exec(line);
    if (headerMatch) {
      flush();
      currentHeader = headerMatch[1] ?? '';
      buffer = [];
    } else if (currentHeader !== null) {
      buffer.push(line);
    }
  }
  flush();
  return sections;
}

function pickSection(sections: ReadonlyMap<string, string>, keys: readonly string[]): string {
  for (const [header, val] of sections.entries()) {
    if (keys.some((k) => header === k || header.includes(k))) {
      return val;
    }
  }
  return '';
}

function resolveCitySlug(rawCity: string): CitySlug {
  const norm = normalizeTurkish(rawCity);
  if (norm.includes('istanbul')) return 'istanbul';
  if (norm.includes('izmir')) return 'izmir';
  return 'ankara';
}

export function detectSubmissionKind(
  issue: Pick<RawCommunityIssue, 'title' | 'labels'>,
  sections: ReadonlyMap<string, string>,
): CommunitySubmissionKind {
  const normLabels = (issue.labels ?? []).map((l) => normalizeTurkish(l));
  const normTitle = normalizeTurkish(issue.title);
  if (
    normLabels.some((l) => l.includes('bildirim') || l.includes('takedown')) ||
    normTitle.startsWith('[bildirim]') ||
    sections.has('bildirim turu') ||
    sections.has('ilgili sayfa veya kayit adi')
  ) {
    return 'hata-bildirimi';
  }
  return 'mekan-onerisi';
}

/**
 * Parses and sanitizes an untrusted GitHub Issue Form submission while keeping raw strings
 * strictly isolated in `rawFields` for security/spam auditing.
 */
export function parseCommunityIssue(issue: RawCommunityIssue): ParsedCommunityIssue {
  const sections = parseIssueFormSections(issue.body ?? '');
  const kind = detectSubmissionKind(issue, sections);

  const rawFields: RawFormFields = {
    title: issue.title ?? '',
    city: pickSection(sections, ['sehir']),
    category: pickSection(sections, ['kategori']),
    placeName: pickSection(sections, ['mekan / etkinlik adi', 'mekan adi', 'yer adi']),
    neighborhood: pickSection(sections, ['semt / ilce', 'semt']),
    link: pickSection(sections, ['harita veya resmi sayfa linki', 'link', 'url']),
    reason: pickSection(sections, ['neden oneriyorsun', 'aciklama']),
    reportKind: pickSection(sections, ['bildirim turu']),
    pageUrl: pickSection(sections, ['ilgili sayfa veya kayit adi', 'ilgili sayfa']),
    details: pickSection(sections, ['detaylar']),
  };

  const cleanTitle = sanitizeText(rawFields.title, 140) || `Öneri #${issue.issueNumber}`;
  const cleanCityLabel = sanitizeText(rawFields.city, 40) || 'Ankara';
  const cleanPlaceName =
    sanitizeText(rawFields.placeName, 140) ||
    sanitizeText(rawFields.title.replace(/^\[(?:öneri|oneri|bildirim)\]\s*/i, ''), 140);

  const safeIssueUrl = issue.htmlUrl ? sanitizeHttpsUrl(issue.htmlUrl, ['github.com']) : null;
  const labels = (issue.labels ?? []).map((l) => sanitizeText(l, 50)).filter((l) => l.length > 0);

  return {
    issueNumber: issue.issueNumber,
    kind,
    state: issue.state === 'closed' ? 'closed' : 'open',
    labels,
    createdAt: issue.createdAt,
    updatedAt: issue.updatedAt ?? issue.createdAt,
    ...(issue.closedAt ? { closedAt: issue.closedAt } : {}),
    ...(safeIssueUrl ? { issueUrl: safeIssueUrl } : {}),
    rawFields,
    clean: {
      title: cleanTitle,
      cityLabel: cleanCityLabel,
      citySlug: resolveCitySlug(cleanCityLabel),
      categoryLabel: sanitizeText(rawFields.category, 60) || 'Yeme & İçme',
      placeName: cleanPlaceName,
      neighborhoodText: sanitizeText(rawFields.neighborhood, 80),
      linkUrl: rawFields.link.trim() ? sanitizeHttpsUrl(rawFields.link) : null,
      reason: sanitizeText(rawFields.reason, 400),
      reportKind: sanitizeText(rawFields.reportKind, 80),
      pageUrlOrLabel: sanitizeText(rawFields.pageUrl, 200),
      details: sanitizeText(rawFields.details, 400),
    },
  };
}
