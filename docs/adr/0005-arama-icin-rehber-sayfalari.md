# ADR 0005 — Arama için rehber sayfaları

**Durum:** Önerildi (2026-12-10)

## Bağlam
Liste sayfaları filtreleri tarayıcıda çalıştırıyor ve ilk 12 kaydı basıyor. Arama motoru "Ankara date mekanları", "bu hafta sonu Ankara etkinlikleri" gibi aramalara karşılık gelen bir sayfa bulamıyor; detay sayfalarının çoğuna site içinden bağlantı da yok.

## Karar
- `/ankara/rehber/[slug]/` altında konu ve semt sayfaları mevcut veriden derleme sırasında üretilir (`apps/web/src/lib/guides.ts`).
- Semt sayfası yalnız en az 8 öne çıkan mekanı olan semt için açılır.
- Ana adres (`/`) arama motoruna `/ankara/` olarak bildirilir; Favoriler dizine alınmaz.
- Search Console sahipliği `apps/web/public/` altındaki doğrulama dosyasıyla kanıtlanır; dosya silinmez.

## Sonuçlar
- Veri değiştikçe sayfalar kendiliğinden güncellenir; elle metin yazılmaz.
- Yeni konu eklemek `guides.ts` içine bir tanım eklemektir.
