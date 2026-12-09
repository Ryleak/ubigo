# Ubigo v1.0 — Güvenlik Denetimi, Tehdit Modeli ve Performans Raporu

> **Faz 9 Sertleştirme Çıktısı** · Doğrulama tarihi: 2026-12-08  
> Otomatik kapılar: `pnpm audit --audit-level=high`, `pnpm security:verify`, `pnpm perf:budget`, `pnpm check`, `pnpm test:e2e`.

---

## 1. Revize Edilmiş Tehdit Modeli (v1.0)

| # | Tehdit | Vektör | Uygulanan Önlem | Doğrulama |
|---|---|---|---|---|
| T1 | **Stored XSS / HTML Injection** | Kazınan veri, RSS/Atom, JSON-LD `</script>` kaçışı | `sanitizeText()` döngüsel entity+tag temizliği (`xss-payloads.json`), ESLint yasaklı sink kuralları, `serializeSafeJsonLd()` (`\u003c`/`\u003e`/`\u0026`), `escapeXml()` | `sanitize.test.ts`, `seo.test.ts`, `security:verify` |
| T2 | **DOM XSS / URL Token Zehirlemesi** | `?p=` / `?k=` Plan Yap paylaşım URL'leri, favori JSON içe aktarımı | `share-url.ts` Zod 4 tuple doğrulaması + katalog slug allowlist + `UNSAFE_SCHEME_RE` + `MAX_TOKEN_LENGTH`; `favorites.ts` katı JSON şeması | `share-url.test.ts` (500 fuzz/XSS), `phase8.spec.ts`, `explore.spec.ts` |
| T3 | **Zararlı Dış Bağlantı & Tabnabbing** | `javascript:`, `vbscript:`, `data:`, açık yönlendirme, `window.opener` | `sanitizeHttpsUrl()` + domain allowlist (Google Maps, TMDB, parkur/ulaşım), tüm `target="_blank"` linklerde `rel="noopener noreferrer"` | `security:verify` (tüm 160 HTML sayfası), `smoke`/`phase*` E2E |
| T4 | **CSP Atlatma / Inline Script** | `<script>` enjeksiyonu, `eval`, inline event handler | Astro 7.4 SHA-256 `<meta http-equiv="content-security-policy">` (`script-src 'self'`, `object-src 'none'`, `base-uri 'none'`, `form-action 'none'`, `worker-src 'self' blob:`) | `security:verify`, tüm Playwright testlerinde `securitypolicyviolation` = 0 |
| T5 | **Service Worker Önbellek Zehirleme** | Çapraz kaynak önbellekleme, bayat veri, kapsam dışı ele geçirme | `sw.js` yalnızca aynı kök (`origin`) + taban yol (`BASE_URL`) + `GET` + `res.type === 'basic'` önbellekler; `CACHE_NAME` sürüm hash'i ile eski önbellek silme; `?v=` önbellek anahtarı ayrımı | `pwa.test.ts`, `phase9.spec.ts` (çevrimdışı & SW kontrol testi) |
| T6 | **Tedarik Zinciri & CI Token Sızıntısı** | Güvensiz npm paketi, sabitlenmemiş Action, `pull_request_target`, `run:` enjeksiyonu | `pnpm install --frozen-lockfile`, `pnpm audit --audit-level=high`, 40-hex SHA-pin'li Action'lar, `persist-credentials: false`, en az `permissions`, `harden-runner`, CodeQL, Gitleaks, `zizmor`, OSV-Scanner | `security-audit.test.ts`, `security:verify`, `.github/workflows/security.yml` |
| T7 | **Veri Zehirleme / Anomali** | Bozuk kaynak yanıtı, >%40 kayıt düşüşü, boş kritik alan | `anomaly.ts`, `event-anomaly.ts`, `movie-anomaly.ts` sert kapıları son geçerli veriyi korur ve Alert Issue açar | `anomaly.test.ts`, `event-pipeline.test.ts`, `movie-pipeline.test.ts` |
| T8 | **Veri / Konum Gizliliği** | GPS koordinatlarının sızdırılması, üçüncü parti izleyici | Konum cihazda (`geo.ts`) kalır; çerez, reklam ağı ve istemcide 3. parti ücretli API çağrısı yoktur | `BaseLayout.astro`, `astro.config.mjs` (`connect-src 'self'`) |

---

## 2. Bağımlılık ve Tedarik Zinciri Denetimi

- `pnpm audit --audit-level=high`: **0 açık bulgu** (No known vulnerabilities found).
- Tüm GitHub Actions workflow dosyaları (`.github/workflows/*.yml`, 8 dosya) `pnpm security:verify` ile denetlenir:
  - Tüm harici `uses:` referansları 40 karakterlik tam commit SHA ile sabitlidir.
  - `pull_request_target` kullanımı **0**.
  - Tüm `actions/checkout` adımlarında `persist-credentials: false` zorunludur.
  - `run:` bloklarında ham `${{ github.event.* }}` veya `${{ inputs.* }}` interpolasyonu **0**.
- Ek görüntü/SEO kütüphanesi (harici OG/sitemap/PNG native eklentisi) eklenmeden saf Node `zlib` ve standart Web API'ler kullanıldığı için tedarik zinciri yüzeyi genişletilmemiştir.

---

## 3. Manuel Sızma Testi & OWASP ZAP Kontrol Listesi

Her sürüm ve önizleme derlemesi (`pnpm preview`) için doğrulanan maddeler:

- [x] **CSP & Başlıklar:** Tüm 160 statik sayfada `'unsafe-inline'` ve `'unsafe-eval'` bulunmadığı, `object-src 'none'`, `base-uri 'none'`, `form-action 'none'` bulunduğu `security:verify` ve Playwright `securitypolicyviolation` dinleyicisi ile doğrulandı. GitHub Pages dışı CDN/proxy kurulumu için `apps/web/public/_headers` şablonu hazırlandı (`HSTS`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, `COOP`).
- [x] **XSS & Enjeksiyon:** Arama kutuları (`#mekan-ara`, `#etkinlik-ara`, `#film-ara`), URL paylaşım parametreleri (`?p=`, `?k=`), JSON favori içe aktarma ve JSON-LD `<script type="application/ld+json">` çıktıları zararlı yüklerle (`<script>`, `javascript:`, `</script>`) test edildi; yansıtma/yürütme **0**.
- [x] **Bağlantı Güvenliği:** Tüm harici bağlantılar HTTPS ve `rel="noopener noreferrer"` kurallarına uyuyor.
- [x] **Bilgi Sızıntısı:** İstemci paketinde API anahtarı, token veya gizli veri yok; `robots.txt`, `sitemap-index.xml`, `sitemap.xml`, `rss.xml`, `atom.xml` sadece herkese açık statik rehber verilerini içeriyor (`/ankara/cevrimdisi/` `noindex`).
- [x] **Açık High / Critical Bulgu:** **0**.

---

## 4. Performans, Shard ve Düşük Uçlu Cihaz Ölçümleri

- **İlk JS Bütçesi (≤ 100 KB gz):** Tüm 160 sayfada doğrulandı — en ağır sayfa (`/ankara/plan/index.html`) dahil **≤ 55 KB gz** (`apps/web/src/lib/labels.ts` ayrımıyla `data.js` istemci paketinden tamamen çıkarıldı).
- **CSS Bütçesi (≤ 30 KB gz):** Tek paylaşımlı stil dosyası **~7 KB gz**.
- **Veri Shard Bütçesi (≤ 150 KB gz):** Tüm 30 semt/kategori/etkinlik/film/rota JSON dosyası sınırın altında.
- **Düşük Uçlu Cihaz Ölçümü:** 2.000 mekanlık sentetik JSON parse + Türkçe normalizasyonlu filtre + skor sıralama testi Node'da ~13 ms; Playwright 4× CPU kısıtlama profili altında `/ankara/kesfet/` ve `/ankara/plan/` etkileşimleri gecikmesiz çalışır.
