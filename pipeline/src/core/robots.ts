export interface RobotsRule {
  allow: boolean;
  pattern: string;
}

export interface ParsedRobotsTxt {
  rules: RobotsRule[];
  crawlDelayMs: number | null;
  /** robots.txt okunamadı, sunucu 401/403 döndü: yasak kuralı değil, erişim reddi. */
  refusedStatus?: number;
}

interface AgentGroup {
  agents: string[];
  rules: RobotsRule[];
  crawlDelayMs: number | null;
}

function normalizeAgentToken(userAgent: string): string {
  const trimmed = userAgent.trim().toLowerCase();
  const slashIdx = trimmed.indexOf('/');
  const token = slashIdx > 0 ? trimmed.slice(0, slashIdx) : trimmed;
  return token.split(/\s+/)[0] ?? '*';
}

/**
 * Parses a `robots.txt` document for the given `userAgent`, falling back to `User-agent: *`.
 */
export function parseRobotsTxt(content: string, userAgent: string): ParsedRobotsTxt {
  const targetToken = normalizeAgentToken(userAgent);
  const groups: AgentGroup[] = [];
  let current: AgentGroup | null = null;
  let seenRuleInGroup = false;

  const lines = content.split(/\r?\n/);
  for (const rawLine of lines) {
    const commentIdx = rawLine.indexOf('#');
    const stripped = (commentIdx >= 0 ? rawLine.slice(0, commentIdx) : rawLine).trim();
    if (!stripped) continue;

    const colonIdx = stripped.indexOf(':');
    if (colonIdx <= 0) continue;

    const field = stripped.slice(0, colonIdx).trim().toLowerCase();
    const value = stripped.slice(colonIdx + 1).trim();

    if (field === 'user-agent') {
      if (!current || seenRuleInGroup) {
        current = { agents: [], rules: [], crawlDelayMs: null };
        groups.push(current);
        seenRuleInGroup = false;
      }
      if (value) current.agents.push(value.toLowerCase());
      continue;
    }

    if (!current) continue;

    if (field === 'disallow') {
      seenRuleInGroup = true;
      if (value) current.rules.push({ allow: false, pattern: value });
    } else if (field === 'allow') {
      seenRuleInGroup = true;
      if (value) current.rules.push({ allow: true, pattern: value });
    } else if (field === 'crawl-delay') {
      seenRuleInGroup = true;
      const secs = Number.parseFloat(value);
      if (Number.isFinite(secs) && secs >= 0) {
        current.crawlDelayMs = Math.min(30_000, Math.round(secs * 1000));
      }
    }
  }

  const exactMatches = groups.filter((g) =>
    g.agents.some((a) => a !== '*' && targetToken.includes(a)),
  );
  const wildcardMatches = groups.filter((g) => g.agents.includes('*'));
  const selected = exactMatches.length > 0 ? exactMatches : wildcardMatches;

  const rules: RobotsRule[] = [];
  let crawlDelayMs: number | null = null;

  for (const group of selected) {
    rules.push(...group.rules);
    if (group.crawlDelayMs !== null) {
      crawlDelayMs =
        crawlDelayMs === null ? group.crawlDelayMs : Math.max(crawlDelayMs, group.crawlDelayMs);
    }
  }

  return { rules, crawlDelayMs };
}

function compileRobotsPattern(pattern: string): RegExp {
  const endAnchored = pattern.endsWith('$');
  const body = endAnchored ? pattern.slice(0, -1) : pattern;
  const escaped = body.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
  return new RegExp(`^${escaped}${endAnchored ? '$' : ''}`);
}

/**
 * Evaluates whether a path+query (`e.g. /api/places?city=ankara`) is allowed under `ParsedRobotsTxt`.
 * Follows RFC 9309 longest-match precedence, preferring `Allow` on equal-length ties.
 */
export function isPathAllowed(parsed: ParsedRobotsTxt, pathAndQuery: string): boolean {
  const normalizedPath = pathAndQuery.startsWith('/') ? pathAndQuery : `/${pathAndQuery}`;

  let bestRule: RobotsRule | null = null;
  let bestLen = -1;

  for (const rule of parsed.rules) {
    const regex = compileRobotsPattern(rule.pattern);
    if (!regex.test(normalizedPath)) continue;

    const len = rule.pattern.length;
    if (len > bestLen || (len === bestLen && rule.allow && bestRule && !bestRule.allow)) {
      bestLen = len;
      bestRule = rule;
    }
  }

  return bestRule ? bestRule.allow : true;
}
