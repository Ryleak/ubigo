# ADR 0007: Ayrı yemek sayfası, doğrulanmış seçmeler ve etkinlik türleri

**Durum:** Kabul edildi (2026-12-16)

## Bağlam
Yemek yeri arayan ziyaretçi sonuç bulamıyordu. Seçme listesinin en üstünde, gerçek bir işletmeyle eşleşmeyen genel adlı kayıtlar ve konumu kilometrelerce kaymış yerler vardı. Yemek, Keşfet içinde bir kategoriydi. Etkinliklerde de parti, stand-up ve tiyatro kayıtlarının çoğu "konser" görünüyordu.

## Karar
- Yemek yerlerinin kendi sayfası vardır: `/ankara/yemek/`. Semte, cihaz konumuna ya da haritada dokunulan noktaya göre sıralar.
- Aynı sayfanın Kahve sekmesi (`?tur=kahve`) kahveci ve kafeleri kendi türleri ve kendi "en iyi" listeleriyle gösterir; semt, konum ve harita iki sekmede ortaktır (2026-12-16).
- Sayfa bütün kayıtlı yerlerle açılır; seçme liste "Önerilenler" adıyla durur (2026-12-16).
- Seçme listesine (`data/ankara/curated/`) ancak adı, adresi ve konumu bir kaynakla gösterilebilen yer girer. Gösterilemeyen kayıt silinmez, `closed` olur.
- Michelin Rehberi'nde yer alan mekan `michelin` rozeti taşır. Puan ve yorum metni alınmaz.
- Etkinlik türü kaynaktan geldiği gibi bırakılmaz; ad ve mekana göre düzeltilir (`pipeline/src/core/event-classify.ts`). Adından anlaşılmayanlar `data/ankara/events/type-overrides.json` listesindedir. Kulüp ve DJ geceleri `parti` türüdür.

## Sonuçlar
- Bir yerin kapandığı ya da yanlış olduğu görülünce kayıt `closed` yapılır; rotada kullanılıyorsa durak da değiştirilir.
- Yeni bir etkinlik yanlış türde görünürse listeye tek satır eklenir, kod değişmez.
- Google Haritalar'dan veri çekilmez, yalnız bağlantı verilir. Instagram için [ADR 0008](0008-sosyal-medyadan-elle-kesif.md) geçerlidir.
