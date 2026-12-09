import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { benchmarkShardsAndQueries } from './perf-budget.js';
import { auditBuiltHtmlContent, auditSourceSinks, auditWorkflowContent } from './security-audit.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..', '..', '..');

describe('Security & Performance Audit Gates', () => {
  it('flags insecure GitHub Actions workflow patterns', () => {
    const badWorkflow = `
name: Bad
on:
  pull_request_target:
jobs:
  run:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: echo "\${{ github.event.issue.title }}"
`;
    const findings = auditWorkflowContent('bad.yml', badWorkflow);
    expect(findings.length).toBeGreaterThanOrEqual(4);
    expect(findings.some((f) => f.message.includes('pull_request_target'))).toBe(true);
    expect(findings.some((f) => f.message.includes('40-character commit SHA'))).toBe(true);
    expect(findings.some((f) => f.message.includes('permissions'))).toBe(true);
    expect(findings.some((f) => f.message.includes('Untrusted'))).toBe(true);
  });

  it('flags unsafe HTML CSP, links, and inline handlers', () => {
    const scheme = ['java', 'script:alert(1)'].join('');
    const badHtml = `
<html><head><meta http-equiv="content-security-policy" content="default-src 'self' 'unsafe-inline'"></head>
<body><a href="${scheme}" target="_blank" onload="evil()">Click</a></body></html>
`;
    const findings = auditBuiltHtmlContent('bad.html', badHtml);
    expect(findings.some((f) => f.message.includes('unsafe-inline'))).toBe(true);
    expect(findings.some((f) => f.message.includes('noopener noreferrer'))).toBe(true);
    expect(findings.some((f) => f.message.includes('Dangerous'))).toBe(true);
    expect(findings.some((f) => f.message.includes('Inline DOM event handler'))).toBe(true);
  });

  it('passes all real repository workflows, source sinks, and shard/2000-place performance budgets', async () => {
    const wfDir = path.join(repoRoot, '.github', 'workflows');
    const wfFiles = (await readdir(wfDir)).filter((f) => f.endsWith('.yml'));
    expect(wfFiles.length).toBeGreaterThanOrEqual(8);

    for (const wf of wfFiles) {
      const content = await readFile(path.join(wfDir, wf), 'utf8');
      expect(auditWorkflowContent(wf, content)).toEqual([]);
    }

    const sinkFindings = await auditSourceSinks(repoRoot);
    expect(sinkFindings).toEqual([]);

    const bench = await benchmarkShardsAndQueries(path.join(repoRoot, 'data', 'ankara'));
    expect(bench.oversizedShards).toEqual([]);
    expect(bench.shardsChecked).toBeGreaterThanOrEqual(28);
    expect(bench.synthetic2000PlacesMs).toBeLessThan(250);
  });
});
