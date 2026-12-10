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
- Haftalık mekan akışı kaynak sayfaları yeniden okur (`pnpm pipeline:offers`): teklifteki `match` ifadelerinden sonra gelen fiyatı alır. Bulamazsa ya da fiyat 2,5 kattan çok oynadıysa eskisini korur ve uyarı yazar.
- Fiyat tarihi 12 ayı geçerse sitede görünmez.
- `match` olmayan teklif (yılbaşı gibi tek seferlik) tazelenmez, süresi dolunca kalkar. Yeni mekan ve kampanya elle eklenir.
