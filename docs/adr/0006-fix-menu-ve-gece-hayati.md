# ADR 0006 — Fix menü, kampanya ve gece hayatı

**Durum:** Önerildi (2026-12-10)

## Bağlam
Ziyaretçi fix menü fiyatı, kulüp ve canlı müzik yeri arıyor. Fiyatlar çabuk eskiyor; Instagram'dan veri toplanmıyor.

## Karar
- Yeni kategori açılmaz. "Gece & Dans" seçilince Meyhane, Fix menü, Canlı müzik ve Dans süzgeçleri görünür; son üçünün rehber sayfası da vardır.
- Fix menü ve kampanya mekan kaydının `offers[]` alanındadır. Kaynak bağlantısı ve fiyatın tarihi olmadan yazılmaz; tarih sitede görünür.
- Süresi (`validUntil`) geçen kampanya gösterilmez.
- İçki markası ve içki kampanyası yazılmaz; yalnız menünün içkili olup olmadığı belirtilir.

## Sonuçlar
- Fiyatlar kendiliğinden güncellenmez; `data/ankara/curated/` içinde elle yenilenir. Haftalık mekan akışı bu bilgiyi korur.
