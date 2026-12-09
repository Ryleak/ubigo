# Ubigo — Teknoloji Seçimi & Performans/Güvenlik Gerekçesi (`docs/STACK.md`)

> Güncelleme: 2026-12-07 · Tüm sürümler canlı npm registry üzerinden doğrulanmıştır.

## Neden Bu Yığın En Mantıklısı? (Karşılaştırma)

Ubigo'nun 4 zorunlu özelliği var: **backend yok (sadece statik JSON)**, **GitHub Pages yayını**, **mobil 4G'de anlık açılış (LCP < 2 sn, ilk JS ≤ 100 KB)** ve **katı CSP / sıfır XSS**.

| Seçenek | İlk Yükleme JS (gzip) | GitHub Pages SEO & Routing | Katı `<meta>` CSP Uyumu | Karar |
|---|---|---|---|---|
| **Astro 7 + Preact 11 (Islands)** | **0 KB** (statik) / **~4–12 KB** (etkileşimli adalar) | Her sayfa/rota saf HTML — mükemmel SEO, 404 hilesi yok | **Mükemmel** — harici script, sıfır inline hydration hilesi | ✅ **SEÇİLDİ** |
| Next.js (`output: 'export'`) + React | ~95–140 KB (her sayfada) | İyi, ama statik içerikte bile ağır hidrasyon (düşük telefonda yavaş INP) | Zor — inline hydration script'leri `script-src 'self'` ile çatışır | ❌ Gereksiz ağır |
| SvelteKit (`adapter-static`) | ~18–25 KB | İyi, SPA olarak tam sayfa hidrate olur | Orta — inline bootstrap için özel hash ayarı gerekir | ⚠️ 2. en iyi alternatif |
| Saf Vite + React/Vue SPA | ~50–80 KB | Zayıf — GitHub Pages'te dinamik yollar için 404.html hilesi gerekir, ilk HTML boş | İyi | ❌ SEO & ilk açılış zayıf |

### Arayüz & Stil Neden Tailwind CSS v4?
- **Tailwind CSS v4 (`@tailwindcss/vite`)**: Rust tabanlı Oxide motoru ile milisaniyelik derleme, çalışma zamanı (runtime) JS yükü **sıfır**, üretim CSS'i yalnızca kullanılan sınıfları içerir (~8–15 KB gzip).
- `@theme` ile doğal CSS değişkenleri üzerinden açık/koyu tema ve Ankara tasarım token'ları sıfır ekstra kütüphaneyle yönetilir; `style-src 'self'` CSP politikasıyla tam uyumludur.

### Harita, Arama, Doğrulama & İstatistik
- **Preact 11:** React ile neredeyse aynı geliştirici deneyimi, ama **~10× daha küçük** (~4 KB). Sadece filtre, arama, harita ve plan sihirbazı gibi etkileşimli adalarda yüklenir.
- **Zod 4:** Hem veri çekme pipeline'ında hem de paylaşılan plan URL'lerini çözerken tek doğruluk kaynağı; yerel JSON Schema üretimi (`z.toJSONSchema`) dahili.
- **MapLibre GL + OpenFreeMap/PMTiles (Faz 3):** Yalnızca kullanıcı "Harita" sekmesine dokununca tembel (lazy) yüklenir; API key yok, 100.000 kullanıcı girse bile fatura ₺0.
- **MiniSearch (Faz 3):** Türkçe normalizasyonlu (`ı/i, ş/s, ğ/g, ç/c, ö/o, ü/u`) anlık istemci araması (~7 KB).
- **GoatCounter:** Çerezsiz, ~3 KB, ücretsiz, canlı ziyaretçi sayacı destekli.

---

## Doğrulanmış Kararlı Sürümler (Faz 1)

| Paket / Araç | Sürüm | Not |
|---|---|---|
| Node.js | `>=22.23.4` (yerel `26.13.0`, CI `22` LTS) | Astro 7 minimum gereksinimi `>=22.23.4` |
| pnpm | `12.26.0` | Katı node_modules (hayalet bağımlılık yok — tedarik zinciri güvenliği) |
| `astro` | `7.4.14` | En güncel kararlı Astro |
| `@astrojs/preact` | `6.1.6` | Astro 7 + Preact 11 uyumlu |
| `preact` | `11.3.0` | En güncel kararlı Preact |
| `tailwindcss` + `@tailwindcss/vite` | `4.3.5` | Tailwind v4 Oxide motoru |
| `typescript` | `6.0.3` | `typescript-eslint@8.74.0` (`<6.1.0`) ile tam uyumlu en güncel sürüm* |
| `zod` | `4.6.7` | Pipeline + istemci URL doğrulama |
| `vitest` | `5.1.2` | Birim & XSS/şema testleri |
| `@playwright/test` + `@axe-core/playwright` | `1.65.2` / `4.14.1` | E2E, CSP ihlal testi, WCAG erişilebilirlik |
| `eslint` + `eslint-plugin-astro` + `typescript-eslint` | `10.16.0` / `3.2.3` / `8.74.0` | Yasak API (`innerHTML`, `set:html`, `eval`) güvenlik kuralları |
| `prettier` + `prettier-plugin-astro` | `3.10.2` / `1.1.2` | Kod biçimlendirme |

*\*Not: npm'de `typescript@7.0.2` çıkmış olsa da `typescript-eslint@8.74.0` henüz `<6.1.0` peer aralığını destekliyor. Güvenlik lint kurallarından taviz vermemek için uyumlu en yeni kararlı `6.0.3` seçildi; `typescript-eslint` TS 7 desteği eklediğinde yükseltilecektir.*
