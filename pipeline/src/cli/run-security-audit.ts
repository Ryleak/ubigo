import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runFullSecurityVerification } from '../core/security-audit.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..', '..', '..');

async function main(): Promise<void> {
  const result = await runFullSecurityVerification(repoRoot);
  if (result.findings.length > 0) {
    console.error(`✗ Güvenlik doğrulaması ${result.findings.length} bulgu ile başarısız:`);
    for (const f of result.findings) {
      console.error(`  - [${f.scope}] ${f.message}`);
    }
    process.exit(1);
  }
  console.log(
    `✓ Güvenlik doğrulaması geçti: ${result.workflowsChecked} workflow SHA-pin/injection kontrolü, ${result.htmlPagesChecked} HTML sayfası CSP/link kontrolü, 0 kritik/yüksek bulgu.`,
  );
}

main().catch((err: unknown) => {
  console.error('✗ Güvenlik doğrulama hatası:', err);
  process.exit(1);
});
