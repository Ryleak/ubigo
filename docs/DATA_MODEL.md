# Ubigo — Veri Modeli & Şema Sözleşmesi (`docs/DATA_MODEL.md`)

> Tek doğruluk kaynağı: [`pipeline/src/schemas/`](../pipeline/src/schemas/) (Zod 4).  
> Üretilen JSON Schema dosyaları: `pipeline/schemas/generated/*.schema.json` (`pnpm schemas:generate`).  
> CI doğrulaması: `pnpm data:validate` — tek bir hatalı kayıt, eksik semt referansı veya zararlı URL/HTML varsa build durur.

---

## 1. Ortak Varlık Yaşam Döngüsü (`BaseEntitySchema`)

Hiçbir kayıt kalıcı olarak silinmez; geçmiş korunur:

| Alan | Tip | Açıklama |
|---|---|---|
| `id` / `slug` | `SlugSchema` | Kararlı, kaynaktan bağımsız benzersiz kimlik (`a-z0-9-`) |
| `city` | `'ankara' \| 'istanbul' \| 'izmir'` | Şehir boyutu ilk günden zorunlu |
| `firstSeen` | ISO-8601 | İlk görüldüğü tarih; `≤ 7 gün` ise **YENİ** rozeti |
| `lastSeen` | ISO-8601 | Kaynakta son görüldüğü tarih |
| `updatedAt` | ISO-8601 | Son içerik güncellemesi |
| `status` | `'active' \| 'closed' \| 'past' \| 'cancelled' \| 'stale'` | Biten etkinlikler `past` olup `events/archive/YYYY-MM.json`'a taşınır |
| `sources[]` | `SourceRef[]` | Kaynak adı, harici ID, HTTPS URL, çekim zamanı |
| `tags[]` | `MoodTag[]` | Durum/ruh hali etiketleri (`date-uygun`, `grup-uygun`, `gizli-cevher`, `dans`, `gece-acik`…) |
| `verified` | `boolean` | Editör onayı |

---

## 2. Varlık Türleri

1. **Place / Activity / Sight (`place.ts`)**: Yeme-içme, kahve, gece hayatı/club/dans mekanları, aktiviteler (laser tag, kaçış odası, kutu oyunu…) ve gezilecek yerler / gizli cevherler.
   - `links.googleMaps`: Yalnızca `google.com`, `maps.google.com` veya `maps.app.goo.gl` HTTPS linki. **Google puan/yorum metni asla saklanmaz.**
   - `score` (`0–100`): OSM + (uygunsa Foursquare) + editör/topluluk kürasyon skoru.
   - `offers[]`: fix menü ve kampanyalar; kaynak bağlantısı ve fiyat tarihi zorunlu, yalnız `curated/` içinde elle yazılır (`docs/adr/0006`).
   - `highlights`: öne çıkan lezzetler (`dishes`, en çok 5), gitme nedeni (`why`, kendi cümlemiz), kaynak bağlantısı ve tarihi. Yalnız `curated/` içinde elle yazılır; bir yıldan eski kaynak eklenmez, eskiyen de sitede görünmez (`docs/adr/0008`).
2. **Event (`event.ts`)**: Tiyatro, opera/bale, CSO, konser, stand-up, sergi, dans gecesi, festival.
   - Çoklu seans (`sessions[]`) ve çoklu bilet satıcısı (`tickets[]`) tek kayıtta birleşir (kopya kayıt yok). Listede her gün ayrı karttır: `docs/adr/0004`.
   - Seansta `ticketUrls` yalnız o tarihin bilet sayfaları, `lastSeen` seansın kaynakta son görüldüğü andır; 4 gün görünmeyen gelecek seans düşer.
3. **Movie (`movie.ts`)**: TMDB (TR) + Başka Sinema + salon seansları (`posterUrl` yalnızca `image.tmdb.org`).
4. **Route (`route.ts`)**: Misafir ve keşif rotaları (`stops[]`, kalış süresi, ipucu). `buildGoogleMapsRouteUrls()` 10 duraktan uzun rotaları otomatik olarak ardışık Google Maps bacaklarına böler.
5. **Daytrip (`daytrip.ts`)**: Ankara çevresi günübirlik kaçamaklar (mesafe, sürüş süresi, en iyi mevsim, ne yenir, ne yapılır, Komoot/Wikiloc/AllTrails ve Rome2Rio dış linkleri).
6. **Neighborhood (`weather.ts`)**: Ankara'nın 25 ilçesini kapsayan 59 semt/ilçe merkezi ve komşuluk grafı.
   - Mekan shard'ları: `places/all.json` (kanonik, istemciye gitmez), `places/<semt>.json` + `categories/` + `index.json` (öne çıkan/kürasyon kayıtları), `places/explore/<kategori>-<n>.json` + `manifest.json` (OSM geniş kataloğu, kısa anahtarlı, ≤ 1500 kayıt/shard, istemcide tembel yüklenir; `/veri/<şehir>/kesif/*.json`).
   - Elle seçilmiş kaynaklar: `curated/places.json` ve `curated/places-*.json` birleştirilir; OSM ile eşleşince editoryal alanlar kürasyondan gelir.
7. **WeatherForecast (`weather.ts`)**: MET Norway yaklaşık 8 günlük saatlik Ankara hava durumu (`data/ankara/weather.json`).

---

## 3. Güvenlik Garantileri

- Her metin alanı `SafeTextSchema` üzerinden geçer (`<script>`, `<style>`, `<iframe>`, tüm HTML etiketleri ve kontrol karakterleri temizlenir).
- Her URL alanı `SafeHttpsUrlSchema` üzerinden geçer (`javascript:`, `data:`, `http:`, kimlik bilgili URL reddedilir; Google Maps, TMDB, Instagram, parkur/ulaşım sitelerinde ek **hostname allowlist** uygulanır).
