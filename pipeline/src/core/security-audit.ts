import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

export interface AuditFinding {
  scope: string;
  message: string;
}

const PINNED_SHA_ACTION_RE = /uses:\s*([^\s#]+)\s*(?:#.*)?$/;
const FULL_SHA_RE = /@[0-9a-f]{40}$/;
const UNTRUSTED_EXPR_RE = /\$\{\{\s*(github\.event\.|inputs\.)/;

/**
 * Audits a GitHub Actions workflow YAML file for supply-chain and injection safety:
 * - No `pull_request_target`
 * - Top-level `permissions:` defined cleanly
 * - Every external `uses:` is pinned to a 40-hex commit SHA
 * - Every `actions/checkout` disables `persist-credentials`
 * - No untrusted `${{ github.event.* }}` or `${{ inputs.* }}` interpolated inside `run:` blocks
 */
export function auditWorkflowContent(fileName: string, content: string): AuditFinding[] {
  const findings: AuditFinding[] = [];
  const lines = content.split(/\r?\n/);

  if (/^\s*pull_request_target\s*:/m.test(content)) {
    findings.push({
      scope: fileName,
      message: 'Forbidden trigger `pull_request_target` detected.',
    });
  }

  if (!/^permissions\s*:/m.test(content)) {
    findings.push({
      scope: fileName,
      message: 'Missing top-level `permissions:` declaration.',
    });
  }

  let inCheckout = false;
  let checkoutHasPersistFalse = false;
  let inRunBlock = false;
  let runIndent = 0;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? '';
    const lineNo = i + 1;

    if (inCheckout) {
      const trimmed = line.trim();
      if (trimmed.startsWith('persist-credentials: false')) {
        checkoutHasPersistFalse = true;
      } else if (
        trimmed.startsWith('- ') ||
        (/^\s*[a-z_-]+\s*:/i.test(line) && !/^\s{8,}/.test(line))
      ) {
        if (!checkoutHasPersistFalse) {
          findings.push({
            scope: `${fileName}:${lineNo}`,
            message: '`actions/checkout` must specify `persist-credentials: false`.',
          });
        }
        inCheckout = false;
      }
    }

    const usesMatch = PINNED_SHA_ACTION_RE.exec(line);
    if (usesMatch) {
      const ref = usesMatch[1] ?? '';
      if (!ref.startsWith('./')) {
        if (!FULL_SHA_RE.test(ref)) {
          findings.push({
            scope: `${fileName}:${lineNo}`,
            message: `Action "${ref}" is not pinned to a 40-character commit SHA.`,
          });
        }
        if (ref.startsWith('actions/checkout@')) {
          inCheckout = true;
          checkoutHasPersistFalse = false;
        }
      }
    }

    if (inRunBlock) {
      const indent = line.search(/\S/);
      if (indent !== -1 && indent <= runIndent && !line.trim().startsWith('#')) {
        inRunBlock = false;
      } else if (UNTRUSTED_EXPR_RE.test(line)) {
        findings.push({
          scope: `${fileName}:${lineNo}`,
          message:
            'Untrusted GitHub event/input expression interpolated directly inside `run:`. Pass via `env:` instead.',
        });
      }
    }

    const runMatch = /^(\s*)(?:-\s*)?run\s*:(.*)$/.exec(line);
    if (runMatch) {
      const indent = (runMatch[1] ?? '').length;
      const tail = (runMatch[2] ?? '').trim();
      if (tail === '|' || tail === '>' || tail === '|-' || tail === '>-') {
        inRunBlock = true;
        runIndent = indent;
      } else if (UNTRUSTED_EXPR_RE.test(tail)) {
        findings.push({
          scope: `${fileName}:${lineNo}`,
          message: 'Untrusted GitHub event/input expression interpolated directly inside `run:`.',
        });
      }
    }
  }

  if (inCheckout && !checkoutHasPersistFalse) {
    findings.push({
      scope: fileName,
      message: '`actions/checkout` at end of file must specify `persist-credentials: false`.',
    });
  }

  return findings;
}

const CSP_META_RE =
  /<meta\b[^>]*http-equiv=["']content-security-policy["'][^>]*content=(?:"([^"]+)"|'([^']+)')[^>]*>/i;
const CSP_META_ALT_RE =
  /<meta\b[^>]*content=(?:"([^"]+)"|'([^']+)')[^>]*http-equiv=["']content-security-policy["'][^>]*>/i;
const BLANK_ANCHOR_RE = /<a\b([^>]*\btarget=["']_blank["'][^>]*)>/gi;
const DANGEROUS_ATTR_URI_RE =
  /\b(?:href|src|action)\s*=\s*["']\s*(?:javascript|vbscript|data:text\/html)\s*:/i;
const INLINE_EVENT_HANDLER_RE = /\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*')/i;

/**
 * Audits a built HTML page for strict CSP directives, safe external links,
 * and absence of dangerous URI schemes or inline event handlers.
 */
export function auditBuiltHtmlContent(relPath: string, html: string): AuditFinding[] {
  const findings: AuditFinding[] = [];

  const cspMatch = CSP_META_RE.exec(html) ?? CSP_META_ALT_RE.exec(html);
  if (!cspMatch) {
    findings.push({
      scope: relPath,
      message: 'Missing `<meta http-equiv="content-security-policy">` tag.',
    });
  } else {
    const csp = cspMatch[1] ?? cspMatch[2] ?? '';
    if (csp.includes('unsafe-inline') || csp.includes('unsafe-eval')) {
      findings.push({
        scope: relPath,
        message: 'CSP meta tag contains forbidden `unsafe-inline` or `unsafe-eval`.',
      });
    }
    for (const required of ["object-src 'none'", "base-uri 'none'", "form-action 'none'"]) {
      if (!csp.includes(required)) {
        findings.push({
          scope: relPath,
          message: `CSP meta tag missing required directive "${required}".`,
        });
      }
    }
  }

  let anchorMatch: RegExpExecArray | null;
  BLANK_ANCHOR_RE.lastIndex = 0;
  while ((anchorMatch = BLANK_ANCHOR_RE.exec(html)) !== null) {
    const attrs = anchorMatch[1] ?? '';
    const relMatch = /\brel\s*=\s*["']([^"']+)["']/i.exec(attrs);
    const relTokens = new Set((relMatch?.[1] ?? '').toLowerCase().split(/\s+/).filter(Boolean));
    if (!relTokens.has('noopener') || !relTokens.has('noreferrer')) {
      findings.push({
        scope: relPath,
        message: 'External `target="_blank"` link is missing `rel="noopener noreferrer"`.',
      });
      break;
    }
  }

  if (DANGEROUS_ATTR_URI_RE.test(html)) {
    findings.push({
      scope: relPath,
      message:
        'Dangerous `javascript:`, `vbscript:`, or `data:text/html` URI found in HTML attribute.',
    });
  }

  // Strip JSON-LD script blocks before scanning for inline DOM event attributes
  const withoutJsonLd = html.replace(
    /<script\b[^>]*type=["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>/gi,
    '',
  );
  if (INLINE_EVENT_HANDLER_RE.test(withoutJsonLd)) {
    findings.push({
      scope: relPath,
      message: 'Inline DOM event handler attribute (`on*=`) detected in built HTML.',
    });
  }

  return findings;
}

const BANNED_SOURCE_SINKS: ReadonlyArray<{ name: string; re: RegExp }> = [
  { name: 'innerHTML', re: /\.innerHTML\b/ },
  { name: 'outerHTML', re: /\.outerHTML\b/ },
  { name: 'insertAdjacentHTML', re: /\.insertAdjacentHTML\b/ },
  { name: 'document.write', re: /\bdocument\.write(?:ln)?\b/ },
  { name: 'dangerouslySetInnerHTML', re: /\bdangerouslySetInnerHTML\b/ },
  { name: 'set:html', re: /\bset:html\b/ },
  { name: 'set:text', re: /\bset:text\b/ },
  { name: 'eval()', re: /\beval\s*\(/ },
  { name: 'new Function()', re: /\bnew\s+Function\s*\(/ },
];

async function walkFiles(dir: string, exts: ReadonlySet<string>): Promise<string[]> {
  const out: string[] = [];
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === '.astro') {
        continue;
      }
      out.push(...(await walkFiles(full, exts)));
    } else if (exts.has(path.extname(entry.name).toLowerCase())) {
      out.push(full);
    }
  }
  return out;
}

/**
 * Scans `apps/web/src` and `pipeline/src` (excluding test/security-audit self-references)
 * for any banned XSS or code-execution sinks.
 */
export async function auditSourceSinks(repoRoot: string): Promise<AuditFinding[]> {
  const findings: AuditFinding[] = [];
  const exts = new Set(['.ts', '.tsx', '.astro', '.js', '.mjs']);
  const roots = [path.join(repoRoot, 'apps', 'web', 'src'), path.join(repoRoot, 'pipeline', 'src')];

  for (const srcRoot of roots) {
    const files = await walkFiles(srcRoot, exts);
    for (const file of files) {
      const rel = path.relative(repoRoot, file).replace(/\\/g, '/');
      if (
        rel.endsWith('.test.ts') ||
        rel.endsWith('security-audit.ts') ||
        rel.endsWith('sanitize.ts')
      ) {
        continue;
      }
      const rawContent = await readFile(file, 'utf8');
      const contentWithoutComments = rawContent
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/\/\/.*$/gm, '');
      for (const sink of BANNED_SOURCE_SINKS) {
        if (sink.re.test(contentWithoutComments)) {
          findings.push({
            scope: rel,
            message: `Banned XSS/code-execution sink detected: ${sink.name}`,
          });
        }
      }
    }
  }

  return findings;
}

export async function runFullSecurityVerification(repoRoot: string): Promise<{
  workflowsChecked: number;
  htmlPagesChecked: number;
  findings: AuditFinding[];
}> {
  const findings: AuditFinding[] = [];

  const wfDir = path.join(repoRoot, '.github', 'workflows');
  const wfFiles = (await readdir(wfDir)).filter((f) => f.endsWith('.yml') || f.endsWith('.yaml'));
  for (const wf of wfFiles) {
    const content = await readFile(path.join(wfDir, wf), 'utf8');
    findings.push(...auditWorkflowContent(`.github/workflows/${wf}`, content));
  }

  const distDir = path.join(repoRoot, 'apps', 'web', 'dist');
  const htmlFiles = await walkFiles(distDir, new Set(['.html']));
  for (const htmlFile of htmlFiles) {
    const rel = path.relative(distDir, htmlFile).replace(/\\/g, '/');
    const content = await readFile(htmlFile, 'utf8');
    // Search Console doğrulama dosyası sayfa değildir; yalnız beklenen tek satırla kabul edilir.
    if (/^google[0-9a-f]{16}\.html$/.test(rel) && content === `google-site-verification: ${rel}`) {
      continue;
    }
    findings.push(...auditBuiltHtmlContent(rel, content));
  }

  findings.push(...(await auditSourceSinks(repoRoot)));

  return {
    workflowsChecked: wfFiles.length,
    htmlPagesChecked: htmlFiles.length,
    findings,
  };
}
