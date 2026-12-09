# ADR 0002 — Öneri kanalı Google Form

- Durum: Kabul edildi
- Tarih: 2026-12-08
- Önceki karar: AGENTS.md "Öneri sistemi: GitHub Issue Forms" (bu ADR ile değişti)

## Bağlam

GitHub Issue Forms öneri göndermek için GitHub hesabı istiyordu ve öneriler herkese açık repoda görünüyordu; küfür ve hakaret de görünür kalırdı. Sitede kendi formumuz için bir sunucu aracı (ör. Cloudflare Worker) gerekirdi; ek sunucu istenmedi.

## Karar

1. Öneri ve hata bildirimi tek bir Google Form'dan alınır. Hesap istemez, e-posta toplamaz; yanıtlar yalnız yöneticinin erişebildiği bir Google E-Tablosuna düşer.
2. Formun soruları `pipeline/src/oneri/form-spec.ts` içinde tanımlıdır; seçenekler veriden gelir (semtler, alt türler, etkinlik türleri, rota temaları). Formu kuran Apps Script bu tanımdan üretilir: `pnpm oneri:form-script` → `tools/google-form/oneri-formu.gs`.
3. Yanıtlar CSV olarak alınır ve `pnpm oneri:ice-aktar -- --csv=...` ile incelemeye girer. Her yanıt moderasyondan geçer (HTML/script, küfür ve hakaret listesi `data/moderation/yasakli-kelimeler.json`, reklam, güvensiz bağlantı); reddedilenin içeriği saklanmaz. Kalanlar türüne göre mekan, etkinlik, rota ya da günübirlik taslağına çevrilir ve eksik alanları şemadan listelenir.
4. Yayına yalnız yönetici onayıyla girer: `pnpm oneri:onayla -- --id=...` taslağı Zod şemasıyla doğrular ve ilgili veri dosyasına ekler (mekanlarda semt ve kategori dosyaları yeniden üretilir). Kayıt `topluluk-onerisi` rozeti ve `verified: false` ile girer.
5. Form adresi koda gömülmez: `data/site.json`. Adres boşken sitede öneri bağlantısı görünmez. Alt bilgide öneri bağlantısı yoktur; sayfa içi "öner" ve "hata bildir" bağlantıları forma gider.
6. GitHub Issue Forms şablonları geliştiriciler için repoda kalır; siteden bağlantı verilmez.

## Sonuç

- Ek sunucu, ek hesap ve veritabanı yok; CSP değişmez (form yalnız dış bağlantıdır).
- Yanıtlar Google'da tutulur; formda kişisel veri istenmez.
- İçe aktarma otomatik değildir: CSV'yi yönetici indirir ya da oturumda çeker.
