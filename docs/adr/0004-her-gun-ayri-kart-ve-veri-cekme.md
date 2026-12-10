# ADR 0004 — Her gün ayrı kart ve veri çekme kuralları

**Durum:** Kabul edildi (2026-12-10)

## Bağlam
Aynı etkinlik birden çok günde oynuyor. Liste etkinliği tek kartta ilk tarihiyle gösterdiği için 12 Aralık seçiliyken kartta 10 Aralık yazıyordu. Site bundan sonra elle geliştirilmeden, kendi kendine güncellenecek.

## Karar
**Gösterim**
- Veride etkinlik tek kayıttır, tarihleri `sessions[]` içindedir. Listede oynandığı **her gün ayrı karttır** (`eventDays`); kartın tarihi, saati, bileti ve takvim dosyası o günündür. Aynı günün seansları tek kartta "15:00 ve 20:00" diye yazılır.
- Gün boyu kayıt (sergi) günlere bölünmez; açık olduğu her gün seçildiğinde görünür.

**Çekme**
- Kaynağın yalnız ilk sayfası ya da içinde bulunulan ayı yetmez: ileri tarihlerin nasıl alındığı bulunur ve `morePages` / `followLinks` ile tanımlanır. Her kaynak için son tarih kontrol edilir; liste birkaç gün sonra kesiliyorsa eksik okunuyordur.
- Tek tarihe ait bilet sayfası seansın `ticketUrls` alanına yazılır; başka günün kartına düşmez.
- Seans kaynakta görüldükçe `lastSeen` yenilenir. Kaynak okunduğu halde 4 gündür görünmeyen gelecek tarih düşer. Kaynak okunamadıysa hiçbir şey silinmez.
- Aynı ad, mekân ve dakika tek etkinliktir; kaynaklar türünü farklı yazsa da birleşir.

**Otomasyon**
- Veri akışları birim testi çalıştırmaz; şema doğrulaması, anomali kapısı ve derleme çalışır. Testler kod değişince `ci.yml`'de çalışır.
- Bir kaynağın bozulması öbürlerini durdurmaz. Uyarı GitHub'da tek kayıtta tutulur, düzelince kendiliğinden kapanır.

## Sonuçlar
- "Tüm tarihler" listesindeki kart sayısı etkinlik sayısından fazladır; filtre sayıları kartları sayar.
- Bir kaynağın sayfa yapısı değişirse o kaynak güncellenmez, son verisi günü geçene kadar kalır; ayrıştırıcı elle düzeltilir.
