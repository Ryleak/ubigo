# Güvenlik Politikası — Ubigo

Ubigo, sıfır reklam ve sıfır arka uç prensibiyle çalışan statik bir şehir keşif platformudur. Dış kaynaklardan toplanan tüm veriler ve paylaşılan URL parametreleri güvenilmez girdi olarak ele alınır.

## Güvenlik Açığı Bildirimi

Bir güvenlik açığı (XSS, CSP zafiyeti, workflow injection, veri zehirleme, zararlı bağlantı vb.) tespit ederseniz:

- **Lütfen herkese açık Issue açmayın.**
- GitHub deposundaki **Security → Advisories → Report a vulnerability** (Private Vulnerability Reporting) kanalı üzerinden bildirin.
- Bildirimler en geç **72 saat** içinde değerlendirilir ve düzeltme önceliklendirilir.

## Uygulanan Güvenlik Önlemleri (v1.0)

- **Katı CSP:** Tüm sayfalarda `'unsafe-inline'` ve `'unsafe-eval'` içermeyen Astro 7 SHA-256 `<meta http-equiv="content-security-policy">` politikası (`worker-src 'self' blob:`, `object-src 'none'`, `base-uri 'none'`, `form-action 'none'`); Playwright E2E testlerinde `securitypolicyviolation` sıfır toleransla doğrulanır. Opsiyonel CDN/proxy katmanı için `apps/web/public/_headers` şablonu sağlanır.
- **XSS ve JSON-LD Koruması:** `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `dangerouslySetInnerHTML`, Astro `set:html`/`set:text`, `eval` ve `new Function` ESLint ve `pnpm security:verify` ile yasaklanmıştır. Tüm harici metin ve URL'ler `pipeline/src/sanitize.ts` ve Zod 4 şemalarından geçirilir; yalnızca `https:` protokolü kabul edilir. Schema.org JSON-LD çıktıları `<`, `>`, `&`, `\u2028` ve `\u2029` karakterleri kaçırılarak gömülür.
- **PWA & Service Worker Güvenliği:** `sw.js` yalnızca aynı kök (`self.location.origin`) ve yapılandırılan alt yol kapsamındaki `GET` isteklerini işler; üçüncü parti kaynakları önbelleğe almaz ve her sürümde eski önbellekleri temizler.
- **CI/CD & Tedarik Zinciri:** Tüm GitHub Actions adımları tam 40 karakterlik commit SHA ile sabitlenmiştir; `permissions` en az yetki ilkesiyle tanımlanır; `pull_request_target` kullanılmaz; `persist-credentials: false` zorunludur; CodeQL, Gitleaks, `zizmor`, OSV-Scanner, `pnpm audit --audit-level=high`, `pnpm perf:budget`, `pnpm security:verify` ve `harden-runner` etkindir.
- **Gizlilik:** Konum bilgisi cihazdan çıkmaz; favoriler ve plan URL'leri istemcide Zod doğrulamasından geçer; çerez, reklam ağı ve üçüncü parti izleme yoktur.
- **Denetim Raporu:** Tehdit modeli, bağımlılık incelemesi ve sızma testi kontrol listesi için [docs/SECURITY_AUDIT.md](docs/SECURITY_AUDIT.md) dosyasına bakın.
