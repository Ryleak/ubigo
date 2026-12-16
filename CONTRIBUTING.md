# PR ile Küratörlük & Moderasyon Rehberi (`CONTRIBUTING.md`)

**Ubigo**, sıfır reklam, sıfır üyelik duvarı ve backend olmadan çalışan açık kaynaklı bir şehir keşif rehberidir. Sitede ayrı bir yönetim paneli veya veritabanı bulunmaz; tüm kürasyon ve topluluk katkıları şeffaf biçimde **GitHub Issue Formları → Otomatik Güvenlik & Spam Taraması → Pull Request** akışıyla yönetilir.

---

## 1. Katkı Sağlamanın İki Yolu

### A. Kod Yazmadan (Issue Formu ile)

1. **Yeni Mekan / Gizli Cevher / Rota Öner:** `.github/ISSUE_TEMPLATE/mekan-oner.yml` formunu doldur (reklamsız, gerçek deneyim özeti ve tercihen `https://` harita/resmi link ile).
2. **Hata, Kapanan Mekan veya Kaldırma Bildir:** `.github/ISSUE_TEMPLATE/hata-bildir.yml` formunu kullan (`docs/TAKEDOWN.md` kapsamındaki kaldırma talepleri en geç **48 saat** içinde işlenir).

### B. Doğrudan PR ile Küratörlük

Yeni mekan, aktivite, rota veya düzeltme eklemek için:

1. **Veriyi doğrula & hazırla:**
   - İlgili şehir dizinindeki küratör dosyasını düzenle (`data/ankara/curated/places.json`, `data/ankara/routes/ankara-routes.json` veya `data/ankara/curated/daytrips.json`).
   - Eğer bir topluluk Issue'sunu PR'a dönüştürüyorsan triage aracını çalıştır:
     ```bash
     pnpm community:triage -- --input=pipeline/review/community-issues.json --approve
     ```
2. **Topluluk rozeti ve yasal kaynak alanları:**
   - Topluluk önerisinden eklenen kayıtlarda `badges` içine `"topluluk-onerisi"` (ve yeni ise `"yeni"`), `sources` içine `source: "ubigo-community"` ile ilgili Issue URL'sini ekle.
   - `pipeline/src/core/score.ts` yalnızca onaylı topluluk önerilerini (`topluluk-onerisi`) ve yasal/açık kaynak sinyallerini (en fazla 5 onaylı öneri tavanıyla) Bayes ağırlıklı skora yansıtır.
3. **Moderasyon metriklerini güncelle:**
   - Yayınlanan Issue kaydını `data/ankara/community-metrics.json` içine `status: "published"`, `submittedAt`, `publishedAt` ve `targetSlug` ile ekle, ardından istatistikleri yeniden hesapla (yönetici aracı; sitede yayınlanmaz):
     ```bash
     pnpm community:metrics
     ```
4. **Tüm kalite & güvenlik kapılarını çalıştır:**
   ```bash
   pnpm data:validate
   pnpm check
   pnpm test:e2e
   ```
5. **PR aç:** `.github/PULL_REQUEST_TEMPLATE.md` kontrol listesini doldurarak PR aç.

---

## 2. Kaynak, Telif ve ToS Kuralları

- **Yalnızca olgusal (factual) veri:** Mekan adı, semt, koordinat (`lat`, `lng`), kategori, çalışma saati, fiyat düzeyi (`1–4`), kısa nesnel özet ve resmi/harita bağlantısı eklenir.
- **Kesinlikle yasak olanlar:**
  - Instagram, X (Twitter), TikTok ve Google Maps'ten otomatik veri toplanması; yorum, puan, gönderi metni ya da fotoğraf kopyalanması. Elle gezip yer adı öğrenmek serbesttir (`docs/adr/0008`).
  - Başka blog/rehber sitelerinden uzun telifli inceleme metni veya üçüncü parti görsel kopyalanması.
  - Ücretli 3. parti istemci API çağrıları veya takip/reklam/affiliate çerezleri.
- **Dış bağlantılar:** Yalnızca `https://` protokolü kabul edilir. Google Maps için sadece yol tarifi veya `"Google'da Gör"` dış bağlantısı verilir.

---

## 3. Spam Reddetme & Güvenlik Kriterleri

Otomatik `pipeline/src/community/spam-filter.ts` filtresi ve moderatörler şu içerikleri yayın sırasına almadan reddeder (`spam-reddedildi` / `gecersiz-oneri`):

1. **XSS / HTML / Zararlı Şema (`xss-or-html`):** `<script>`, `<iframe>`, `<svg>`, `onload=`, `onerror=`, `javascript:`, `vbscript:`, `data:text/html` veya HTML entity gizleme girişimleri.
2. **Güvensiz veya Kısaltılmış URL (`unsafe-url`):** `http://` (HTTPS olmayan), IP adresi içeren, kullanıcı kimlik bilgili (`user:pass@`), URL kısaltıcı (`bit.ly`, `tinyurl.com`, `t.co` vb.) veya Telegram/WhatsApp davet linkleri (`t.me`, `wa.me`).
3. **Reklam & Promosyon Spam'i (`advertisement-spam`):** İndirim/kupon kodu, sponsorlu tanıtım metni, bahis/kumar/kripto sinyali, SEO/backlink teklifi, aşırı büyük harf veya çoklu link spam'i.
4. **Eksik / Yinelenen Kayıt (`duplicate-or-incomplete`):** Semt/gerekçe eksikliği veya mevcut kayıtla yüksek benzerlik (`normalizedNameSimilarity ≥ 0.90`).

---

## 4. Moderasyon Yaşam Döngüsü ve SLA

| Aşama                | Etiket / Durum               | Açıklama                                                            |
| -------------------- | ---------------------------- | ------------------------------------------------------------------- |
| 1. Gönderim          | `öneri`, `inceleme-bekliyor` | Issue Form üzerinden düşer; PII saklanmaz.                          |
| 2. Otomatik Kontrol  | `spam-reddedildi` veya temiz | XSS, güvensiz link, reklam ve yinelenen kayıt taranır.              |
| 3. Haftalık Özet     | `community-digest.yml`       | Her Pazartesi 09:19 TR'de inceleme bekleyenleri raporlar.           |
| 4. Editör Onayı & PR | `onaylandi` → `published`    | `submittedAt` → `publishedAt` süresi ölçülür (hedef ≤ **48 saat**). |

Güvenlik açıkları için herkese açık Issue yerine [SECURITY.md](SECURITY.md) üzerindeki özel kanalı kullanın.
