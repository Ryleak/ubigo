# ADR 0008: Sosyal medyadan elle keşif ve "en iyi" listeleri

**Durum:** Kabul edildi (2026-12-16)

## Bağlam
"Instagram'dan veri alınmaz" kuralı, sayfalara bakmayı da engelliyor gibi okunuyordu. Oysa Ankara'nın yeni ve iyi yerleri önce şehir sayfalarının listelerinde görünüyor. OpenStreetMap'te bunların çoğu yok; seçmelerde bu yüzden büyük boşluk vardı.

## Karar
- Instagram ve TikTok sayfaları elle gezilir. Oradan mekan adı ve liste fikri alınır.
- İşletmenin kendi profilinde ya da sitesinde yazan adres ve kapalı olduğu gün kullanılabilir. Konum OpenStreetMap'ten bulunur.
- Otomatik ya da toplu toplama yoktur. Gönderi metni, fotoğraf, yorum ve puan kopyalanmaz; özetler kendi cümlemizdir.
- Yalnız reklam ya da iş birliği paylaşımında geçen yer listeye girmez. Adresi ve konumu bulunamayan da girmez.
- Kayıtta adın görüldüğü gönderi (`instagram-listesi`), işletme profili (`isletme-profili`) ve konumun nereden geldiği yazılır: kapı numarası ya da yakını `openstreetmap-bina`, yalnız cadde biliniyorsa `openstreetmap-cadde`.
- Her yer için öne çıkan lezzetler ve "neden gitmeli" yazılır (`highlights`). Kaynak son bir yıl içinde yayımlanmış bir rehber, gönderi ya da işletme profilidir; bağlantısı ve tarihi kayıtta durur. Güncel kaynak bulunamazsa alan boş bırakılır, tahmin yazılmaz.
- Yeme içme rehberleri (yemek.com, Oggusto, MICHELIN gibi) elle okunur: ad, adres ve yemek adı alınır, cümle bizimdir. Başka sitenin puanı ve yorum sayısı yazılmaz.
- "En iyi" listeleri `data/ankara/listeler.json` dosyasındadır. Seçim ve sıra bizimdir, başka bir sayfanın sıralaması aktarılmaz.

## Sonuçlar
- Yeni liste eklemek ya da sırayı değiştirmek için kod değişmez; rehber sayfası ve yemek sayfasındaki kısayol dosyadan çıkar.
- Listedeki bir yer kapanırsa `pnpm data:validate` hata verir, liste düzeltilir.
- `openstreetmap-cadde` kayıtlarında mesafe birkaç yüz metre sapabilir; kapı numarası OpenStreetMap'e girince düzeltilir.
