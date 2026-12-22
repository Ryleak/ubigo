# Ubigo — Faz 0 Veri Kaynakları İncelemesi (`docs/SOURCES.md`)

> Tarih: 2026-12-07 · Şehir: **Ankara**  
> Yöntem: Aday sitelerin `robots.txt`, sitemap, SSR HTML, Schema.org JSON-LD (`application/ld+json`), API ve ToS durumları nazik HTTP kontrolleriyle doğrulandı (hiçbir anti-bot/WAF/CAPTCHA aşılmadı).

---

## Temel Çekim İlkeleri (Hukuki & Teknik)

1. **Sadece olgusal (factual) veri:** Etkinlik/mekan adı, tarih/saat, mekan/konum, kategori, fiyat aralığı ve kaynak linki çekilir. **Kullanıcı yorumları, telifli uzun inceleme metinleri ve üçüncü parti görseller kopyalanmaz** (TMDB gibi açık lisanslı poster API'leri hariç).
2. **`robots.txt` ve nazik tarama:** `Disallow` edilen hiçbir yola istek atılmaz. Kimliği açık `User-Agent`, istekler arası 1–2 sn gecikme + jitter, eşzamanlılık ≤ 2, `ETag`/`If-Modified-Since` ve kaynak başına günlük istek tavanı zorunludur.
3. **Kaynak atfı ve derin link:** Her kayıt orijinal kaynağına/bilet sayfasına doğrudan, üyeliksiz link verir (`rel="noopener noreferrer"`).
4. **Kaldırma talebi:** Herhangi bir site sahibi verisinin listelenmesini istemezse ilgili collector kapatılır (`docs/TAKEDOWN.md`).

---

## 🟢 Tier 1 — Resmi API, Açık Veri & Kamu Kurumları (Öncelikli Otomatik Çekim)

En düşük riskli, en istikrarlı ve ücretsiz ana veri omurgası.

| Kaynak | Kapsam | Teknik Durum (Doğrulandı) | Yöntem | Periyot |
|---|---|---|---|---|
| **OpenStreetMap (Overpass API)** | Yeme-içme, kahve, bar/pub/club, aktivite, park, müze, `opening_hours` | Resmi açık API (ODbL, atıf zorunlu) | Overpass QL | Haftalık |
| **TMDB API** | Vizyondaki & yakında filmler (`region=TR`), poster, süre, tür | Resmi ücretsiz API (atıf zorunlu) | REST JSON | Günlük |
| **MET Norway Locationforecast** | Ankara saatlik hava durumu (`weather.json`, ~8 gün) | Resmi ücretsiz API (CC-BY 4.0, key yok, atıf zorunlu); robots izinli. Open-Meteo `Disallow: /` koyduğu, MGM servisi isteği reddettiği için seçildi (2026-12-10). Yağış olasılığı vermez | REST JSON | 12 saatte 1 |
| **Devlet Tiyatroları** (`devtiyatro.gov.tr`) | Ankara sahneleri, oyunlar, seanslar | `robots: Allow /`, `Disallow: /api/`. Eski `/DevletTiyatrolari/...` yolu 404; bölge sayfası seansları `/api/` üzerinden çekiyor (yasak). Oyun sayfaları seans başına **TheaterEvent JSON-LD** veriyor (2026-12-09) | `plays-sitemap.xml` → `/oyunlar/{slug}` JSON-LD (≤300 sayfa, günlük tavan 320) | Günlük |
| **Devlet Opera ve Balesi** (`operabale.gov.tr`) | Ankara opera, bale, konser takvimi | `temsilprogrami.aspx` 404; site Next.js, temsil listesini herkese açık `apimain.operabale.gov.tr/v1/web/temsil/mudurluk/listele/1` JSON'undan alıyor (API alt alanında robots.txt yok, 404) (2026-12-09) | JSON (ad, tarih/saat, sahne, bilet linki; program metni ve afiş alınmaz) | 6 saatte 1 |
| **CSO Ada Ankara** (`csoadaankara.gov.tr`) | Klasik müzik, konser, çocuk etkinlikleri | `robots: Allow /`. `/etkinlikler` hata sayfasına yönleniyor; takvim `/tr/Event` sayfasında `data-date` + `data-events` (ad/saat/link) olarak duruyor; bu sayfa **yalnız içinde bulunulan ayı** verir, sonraki 6 ay takvimin kendi adresinden okunur: `/tr/Home/ReloadEvents?year=YYYY&month=A` (2026-12-10) | HTML takvim özniteliği, 7 sayfa | Günde 2 |
| **ABB Kültür Sanat** (`kultursanat.ankara.bel.tr`) | Belediye konser, tiyatro, söyleşi, çocuk | `robots: Disallow:` (açık). `/etkinlikler` 404; liste `/event?page=N` (eskiden yeniye). Salon alanı çoğu kayıtta yalnız "Kültür ve Sanat Merkezi" → semt atanmaz (2026-12-09) | HTML liste + sayfalama (≤12 sayfa) | Günlük |
| **Çankaya Bld. Kültür** (`cankaya.bel.tr/kultur-sanat`) | Çankaya kültür merkezleri, sergiler, atölyeler | `robots: Disallow:` (açık), sayfa 200 ama sunucu HTML'inde tarihli etkinlik yok (istemci tarafı yükleme) — collector 0 kayıt (2026-12-09) | — | Günlük |
| **CerModern** (`cermodern.org`) | Sergi, tiyatro, konser, atölye, söyleşi, CerÇocuk, pazar | `robots: Allow /` (`/kido`, `/livewire/` hariç). `etkinlikler.html` 404. `/etkinlikler` tüm kategorileri tek sayfada (sayfalama yok) veriyor; `/sergiler` filtreleri yalnız `current` ve `history` (varsayılan geçmiş), "yaklaşan" filtresi yok; FLOW Digital Theatre sayfasında yalnız geçmiş dijital sergiler. JSON-LD yalnız kurum bilgisi, herkese açık JSON/API yok. Tek günlük kartların saati detay sayfasındaki "Tarihi" satırından okunur, aralıklı ve saatsizler `allDay` (2026-12-09) | HTML kart + kart detayları (≤40) (`cermodern`, `cermodern-sergi`) | Günlük |
| **Başka Sinema** (`baskasinema.com`) | Bağımsız/sanat filmleri (Büyülü Fener vb.) | `robots: Allow /`, `sitemap.xml`, **JSON-LD var** (200) | JSON-LD + HTML | Günlük |
| **Institut français** (`ifturquie.org`) | Ankara Fransız Kültür sinema, sergi, söyleşi | `robots` yalnız WooCommerce/`wp-admin` yollarını yasaklar. Eski `/tr/etkinlikler/` başka sayfaya yönleniyor; `/ankara/` güncel etkinliklere bağlantı verir, tarih ve mekân `/etkinlik/{slug}/` sayfasında (2026-12-09). GitHub sunucularına zaman zaman 403/503 döndüğü için ev ağından okunur (2026-12-22) | HTML (`htmlLayout: 'ifturquie'`) | Günde 2 |
| **Erimtan Arkeoloji ve Sanat Müzesi** (`erimtanmuseum.org`) | Atölye, Salı konserleri, konferans, süreli sergi | `robots.txt` yok (404). `/tr/takvim` `<time datetime>` + başlık listesi; `/tr/sureli-sergiler` tarih aralığı (2026-12-09) | HTML (`erimtan`, `erimtan-sergi`) | Günlük |
| **UNITE Ortak Mekan** (`uniteankara.com`) | Atölye, söyleşi, sergi, market | `robots` yalnız yönetim/sepet yollarını kapatıyor, ayrı kullanım koşulu sayfası bulunamadı. `/program/?bx-ay=YYYY-MM` ay takvimi: gün, ad, saat; fiyat ve tür `ItemList` JSON-LD'den (2026-12-16) | HTML (`uniteankara`): bu ay + sonraki 3 ay; açıklama ve görsel alınmaz, saati yazılmayan güne seans üretilmez | Günlük |
| **Ankara Kış Festivali** (`ankarakisfestivali.com`) | Yılda bir, aralık | `robots: Allow /`; kullanıcı sözleşmesi metin/görsel kopyalamayı yasaklıyor, otomatik okuma yasağı yazmıyor (2026-12-16) | `Festival` JSON-LD (`ankarakisfestivali`): yalnız ad, tarih, yer + bağlantı | Günlük |
| **Goethe-Institut Ankara** (`goethe.de/ins/tr/tr/sta/ank`) | Film, konser, söyleşi | Etkinlik ve şube sayfaları collector UA'sına **403** dönüyor (2026-12-09) | Collector yok | — |
| **Instituto Cervantes Ankara** | Kurs ağırlıklı; ara sıra kültür etkinliği | Ankara, İstanbul merkezine bağlı bir uzantı (Başkent Üni.); `cervantes.org/tr/ankara` 404, `ankara.cervantes.es` DNS'te yok, Ankara'ya özel herkese açık ajanda yok (2026-12-09) | Collector yok | — |
| **İtalyan Kültür Merkezi (IIC Ankara)** | Film haftası, konser, söyleşi | `iicankara.esteri.it` DNS'te çözülmüyor; Büyükelçilik etkinlikleri yalnız PDF broşürde (2026-12-09) | Collector yok | — |
| **Türkiye Müzeleri** (`muze.gov.tr`) | Müze saatleri, giriş ücretleri, kapalı günler | `robots: Allow /`, `sitemap.xml` (200) | HTML + Sitemap | Aylık |
| **Kültür Portalı** (`kulturportali.gov.tr`) | Tarihi yerler, Devlet Resim ve Heykel Müzesi, yöresel | Kamu portalı, `robots` genel açık (200) | Kürasyon + HTML | Aylık |
| **GoTürkiye** (`goturkiye.com`) | Ankara rota & gezilecek yer ilhamı | `robots` genel açık (200) | Editör referansı | Manuel |
| **Eventbrite API** | Tech, workshop, topluluk buluşmaları | Resmi API | REST JSON | Günlük |
| **Foursquare Places API** | Mekan kategori & popülerlik sinyali | Opsiyonel modül (`pipeline/src/collectors/foursquare.ts`); kamusal git reposunda kalıcı saklama ToS kısıtı nedeniyle varsayılan olarak **kapalı** (`UBIGO_ENABLE_FOURSQUARE=1` + `FSQ_API_KEY` gerektirir; yorum metni çekilmez) | REST JSON | Opsiyonel / Haftalık |

---

## 🟡 Tier 2 — İzinli Web / JSON-LD / Dans & Bilet Kaynakları (Dikkatli Çekim + ToS Teyidi)

Teknik olarak temiz (`HTTP 200`, çoğu **Schema.org JSON-LD** yayınlıyor ve `robots.txt` genel listeleme sayfalarına izin veriyor). Yalnızca olgusal etkinlik listesi (ad, tarih, mekan, fiyat, link) alınır; partner/affiliate feed varsa ona geçilir.

| Kaynak | Kapsam | Teknik Durum (Doğrulandı) | Strateji |
|---|---|---|---|
| **Dansara** (`dansara.app`) | Ankara salsa/bachata/tango geceleri | `robots: Allow /` (`/admin`, `/davet/` hariç). `/ankara` 404; `/dans-gecesi/ankara` gece bağlantılarını listeler, `/gece/{slug}` sayfasında **DanceEvent JSON-LD** var (2026-12-09) | Bağlantı izleme + JSON-LD |
| **MAMBO Dance** (`mambo.dance`) | Ankara Latin dans geceleri & workshoplar | Kullanım şartları yazılı izin olmadan otomatik toplamayı ve listelerin başka takvime aktarılmasını yasaklıyor (2026-12-22) | **Çekilmez.** Kaynak kaldırıldı; izin için info@mambo.dance |
| **BachataHub** (`bachatahub.com/en/turkey/ankara`) | Ankara bachata/salsa etkinlikleri | `robots: Allow /`, **JSON-LD var** (200) | JSON-LD çek + direkt link |
| **Trio Dans / Latino Dans / ankaradansgeceleri.com** | Haftalık düzenli sosyal dans programları | `robots: Allow /` (200) | Haftalık kontrol / kürasyon + link |
| **Spotla** (`spotla.com.tr`) | Yerel kültür/sanat/atölye | Collector'a 403 dönüyor (2026-12-09) | Kapalı (`disabled`) |
| **Event.University** (`event.university`) | Üniversite, konser, gençlik etkinlikleri | `robots: Allow /`, `sitemap.xml` (200) | Sitemap / HTML |
| **u-concert** (`u-concert.com`) | Ankara senfonik/tribute büyük konserler | `robots` `/index*` ve izleme parametreleri hariç açık. `/ankara` 404; ana sayfa tüm şehirlerin **JSON-LD Event** listesini veriyor, şehri yazmayan/başka şehir kayıtları elenir (2026-12-09) | JSON-LD + direkt bilet linki |
| **Bubilet** (`bubilet.com.tr/ankara`) | Konser, tiyatro, stand-up, festival | `robots: Allow /` (`/_next/`, hesap yolları hariç). JSON-LD yalnız kurum; şehir sayfasının RSC yükündeki `citySlug:"ankara"` etkinlik listesi okunur (ad, seans tarihleri, salon, başlangıç fiyatı) (2026-12-09). Her sayfa en çok 24 etkinlik verdiği için 7 kategori sayfası da okunur; liste yine eksik olabileceğinden listede görünmeyen etkinlik kaldırılmış sayılmaz (2026-12-22) | Olgusal özet + bilet linki |
| **Biletinial** (`biletinial.com`) | Tiyatro, konser, opera | Şehir sayfası 404'e yönleniyor (2026-12-09); sinema seansları ayrı collector'da | Etkinlik collector'ı kapalı (`disabled`) |
| **Mobilet** (`mobilet.com`) | Konser, DJ/club, festival | Şehir sayfası 404, `?cities=` filtresi robots ile yasak (2026-12-09) | Kapalı (`disabled`), yalnız direkt link |
| **Biletmio** (`biletmio.com`) | Konser, gece hayatı/club, etkinlik | `robots: Allow /`. `/tr/Turkiye` RSC yükünde `CITY` alanı var ama Ankara'da yalnız geçmiş (Ağustos) kayıtlar; güncel Ankara etkinliği yok (2026-12-09) | Olgusal özet + bilet linki |
| **BUGECE** (`bugece.co`) | Ankara kulüp/elektronik müzik geceleri, konser, festival (Kite, Pixel vb.) | `robots: Allow /` + açıkça `Allow: /api/list`, `/api/event`, `/api/feeds`; herkese açık OpenAPI (`/api/openapi.json`, "public read APIs"); etkinlik sayfalarında `MusicEvent` JSON-LD (2026-12-09 doğrulandı) | `bugece` collector: `/api/list?city=ankara` JSON'u; yalnız ad, tarih, mekan, başlangıç fiyatı + `/tr/event/{slug}` bilet linki. `/ticket/`, `/pay/`, `/embed/`, checkout yasak yollar kullanılmaz. Günlük 8 istek |
| **Jolly Joker Ankara** (`ankara.jollyjoker.com.tr`) | Konser, parti | `robots`: `/sepet`, `/cuzdan`, `/profilim`, `/ara`, `/api/` hariç açık. Ankara şubesinin kendi alt alanındaki `/etkinlikler` kartları (tür, ad, mekân, gün · saat); başka şube alt alanları ve Ankara dışı mekânlar elenir (2026-12-09) | `jollyjoker` collector, günde 8 istek |
| **IF Performance Hall** (`ifperformance.com`) | Konser, bar programı, parti (Tunus + Tepe Prime) | `robots` açık (API alanında da boş `Disallow`). Site sayfası yalnız ilk 20 kaydı verdiği için sitenin kendi kullandığı herkese açık sayfalı liste okunur: `api.ifperformance.com/api/v1/event/calendars?page=N` (ad, tarih-saat, şube, tür); boş sayfada durulur. İstanbul şubesi elenir (2026-12-10) | `ifperformance` collector, günde en çok 32 istek |
| **Holly Stone Ankara** | Konser | `hollystone.com.tr` 502, `www` alt alanı DNS'te yok; bilet ortağı iTicket'ın mekân sayfası etkinlikleri istemcide yüklüyor, iTicket Ankara listesinde Holly Stone kaydı yok (2026-12-09) | Collector yok |
| **Bilkent Bilet** (`ticket.bilkent.edu.tr/live`) | Bilkent Konser Salonu: BSO sezonu, Bilkent Müzik Günleri, yeni yıl konserleri | `robots`: boş `Disallow` (tümü açık); sunucu HTML `<div class="concert">` blokları, JSON-LD yok (2026-12-09 doğrulandı) | `bilkent-ticket` collector (`htmlLayout: 'concert-blocks'`): yalnız ad, salon, tarih + `/bilet/{id}` linki; program metni alınmaz. Günlük 4 istek |
| **Biletino** (`biletino.com`) | Bağımsız konser, atölye, parti | `robots`: yalnız hesap/arama yolları yasak; Ankara şehir sayfası 200 ama JSON-LD/SSR verisi yok | Collector yok (ayrıştırılabilir yapı yok); kürasyon + direkt link |
| **etkinlik.io** (`etkinlik.io`) | Şehir etkinlik toplayıcısı | `robots: Allow /` (bilet yönlendirme yolları yasak); veriyi başka biletçilerden derliyor | Collector yok: birincil kaynak değil, ikincil toplayıcı; kaynak biletçiler tercih edilir |

**Ev ağından okunanlar (2026-12-19):** CSO Ada, ABB Kültür Sanat, Bubilet, IF Performance, Dansara, Cinemapink ve Biletiva GitHub sunucularını geri çeviriyor, ev ağından aynı kimlikle okunuyor ([ADR 0009](adr/0009-ev-agindan-toplama.md)). Büyülü Fener 17 Aralık'tan beri kendinden imzalı sertifika sunuyor; sertifika denetimi kapatılmaz. O sürede Kızılay ve Bahçelievler seansları `biletinial-salonlar` kaynağından gelir. Overpass sunucuları doluysa akış aynı çalışmada üç tur dener, yine olmazsa 6 saat sonra yeniden başlar.

**Sosyal medya keşif notu (2026-12-09):** Instagram ve TikTok elle gezilir, ad ve liste fikri alınır (ADR 0008); bilgi biletçinin/mekânın kendi sayfasından ya da OSM'den doğrulanır. Ankara kulüp gecelerinin önemli bir kısmı yukarıdaki BUGECE'de listeleniyor; Bubilet `/ankara` sayfası collector UA'sıyla 200 dönüyor ve RSC listesinden okunuyor; Biletinial şehir sayfası 404, mekân sayfaları JSON-LD veriyor ancak `startDate` değerleri seans saatiyle tutarsız (ör. 23:00) olduğundan collector'a alınmadı.

---

## 🔗 Tier 3 — Otomatik Kazıma YASAK / ToS Engelli (Sadece Derin Link veya Editör Kürasyonu)

Bu sitelerden **asla** otomatik kazıma yapılmaz. Kullanıcıya fayda sağlayanlarda temiz dış bağlantı ("Google'da Gör", "Parkuru Komoot'ta Aç" vb.) verilir.

| Kaynak | Neden Kazıma Yok? | Ubigo'da Nasıl Kullanılır? |
|---|---|---|
| **Event312** (`event312.com`) | Kullanım şartları madde 5 bot ve kazıyıcıyı yasaklıyor (2026-12-16); robots.txt açık olsa da collector yazılmaz | Otomatik çekim yok, elle bakılır |
| **Biletix** (`biletix.com`) | Ticketmaster/Biletix ToS otomatik kazımayı kısıtlar (JSON-LD olsa da hukuki risk yüksek) | Affiliate/resmi feed onayı yoksa **direkt Ankara etkinlik sayfasına link** |
| **Passo** (`passo.com.tr`) | Sıkı ToS (spor/konser biletleme) | Resmi iş birliği yoksa **direkt link** |
| **Google Maps / Google Travel** | ToS: veri/puan/yorum kalıcı saklama & kazıma kesin yasak | Her mekan/rota kartında **"Google'da Gör"** ve **"Yol Tarifi"** linki |
| **Instagram / TikTok** | ToS kesin yasak + anti-bot | Otomatik toplama YOK. Elle gezilip ad ve liste fikri alınır ([ADR 0008](adr/0008-sosyal-medyadan-elle-kesif.md)); ayrıca **kullanıcı önerisi + editör seçimi** |
| **Tripadvisor / Yelp / Zomato** | Yorum/puan kazıma ToS yasak (Zomato TR aktif değil) | Kullanılmaz / isteğe bağlı dış link |
| **Yemeksepeti / GetirYemek** | Paket servis odaklı + sıkı ToS/anti-bot | Kapsam dışı (Ubigo dışarı çıkma/mekan keşfi odaklı) |
| **Meetup** | Resmi API ücretli (Pro) | Topluluk etkinlikleri için manuel kürasyon / dış link |
| **Komoot / Wikiloc / AllTrails** | ToS kazıma yasak | Doğa yürüyüşü/günübirlik kartlarında **"Parkuru gör"** dış linki + kendi GPX/rota verimiz |
| **Rome2Rio** | Ulaşım planlayıcı, API ücretli | Günübirlik kaçamak kartlarında **"Nasıl gidilir?"** dış linki |
| **Michelin Guide** | Telifli rehber (ayrıca Ankara şu an listede yok) | İleride şehir genişleyince sadece "Michelin Rehberi'nde" rozeti + resmi link |
| **Lonely Planet** | Telifli editöryal içerik | Kullanılmaz |
| **Ankara TV** (`ankara.tv.tr`) | Haber/yayın sitesi, yapısal etkinlik verisi yok | Sadece editör takibi |

---

## ⚪ Tier 4 — Kapsam Dışı (v1'de Kullanılmayacak)

Ubigo'nun odağı **şehir içi mekan, yeme-içme, gece hayatı, kültür-sanat, aktivite, sinema ve günübirlik keşif**. Aşağıdakiler otel/uçak/otobüs ajansı veya Türkiye kapsamı zayıf rezervasyon siteleri:
- **Otel & Tur Ajansları:** `Jolly Tur`, `Etstur`, `Tatilbudur`, `Tatilsepeti`
- **Otobüs / Uçak Bileti:** `Obilet`, `Biletall`, `Bilet.com` *(sadece günübirlik/hafta sonu şehir dışı kaçamaklarda isteğe bağlı dış link)*
- **Yurt Dışı Restoran Rezervasyonu:** `OpenTable`, `TheFork` *(Ankara envanteri pratikte yok)*

---

## 🎬 Sinema Kaynakları — Salonlar, Seanslar, Festivaller (denetim: 2026-12-09)

Kural: yalnızca olgusal alanlar (film adı, özgün ad, tür, süre, vizyon tarihi, salon, seans saati, bilet bağlantısı) alınır. Dağıtımcı/salon özet metinleri ve afişleri saklanmaz (afiş yalnızca `image.tmdb.org`). Salon rehberi `data/ankara/movies/halls.json`, festivaller `data/ankara/movies/festivals.json`.

### Otomatik çekilenler (collector + ağsız fikstür testi)

| Kaynak | Sayfa | robots.txt / koşullar | Biçim | Kapsam |
|---|---|---|---|---|
| **Başka Sinema** (`baskasinema`) | `baskasinema.com/filmler?tab=vizyonda` → `/filmler/{slug}` (en çok 25) | `Disallow: /admin, /api, /dcp-indirme`; geri kalanı açık | `Movie` + `ScreeningEvent` JSON-LD (`workPresented` → `@id`) | Ankara seansları (Büyülü Fener, Arcadium, Gordion, Panora…); yalnız Ankara seansı olan filmler alınır |
| **Büyülü Fener** (`buyulu-fener`) | `buyulufener.com.tr/sinema/buyulu-fener-kizilay-sinemasi` + `/buyulu-fener-bahcelievler` | `Allow: /`. Sayfada `noindex, nofollow` meta var: arama dizini değil; günde 1–2 istek, yalnız olgusal seans | Next.js sunucu yükünde `seances` dizisi | Kızılay salonunun tüm seansları (ana akım filmler dahil). Bahçelievler sayfası seansları tarayıcıda yüklüyor, şu an boş dönüyor |
| **Kült Kavaklıdere** (`kult-kizilirmak`) | `etkinlik.kultkavaklidere.org/takvim` | `Allow: /` | SSR kartlar (`<h3>`, `<time dateTime>`, mekan, kategori); yalnız "Sinema" | Kavaklıdere salonu + Kült Teras gösterimleri. **biletinial `/kino/` engeli bu kaynakla kapandı** |
| **Paribu Cineverse** (`paribu-cineverse`) | `paribucineverse.com/vizyondakiler` | `Disallow: /biletleme/, /en/ticketing/`; geri kalanı açık | `WebPage > mainEntity > ItemList > Movie` JSON-LD | Ulusal vizyon listesi (vizyon tarihi, tür, süre) |
| **Paribu Cineverse salonları** (`paribu-salonlar`) | `paribucineverse.com/sinemalar/{salon}?tarih=GG-AA-YYYY` (9 Ankara salonu × 3 gün = 27 istek/gün, 3 sn aralık) | Aynı robots.txt; `/biletleme/` bilet adımı bağlantıları okunmaz, kullanıcı salon sayfasına yönlenir. Kullanım koşulları (kullanim-kosullari, m.6) yalnız sunucuyu zorlayan otomatik erişimi yasaklıyor; genel bir robot/kazıma yasağı yok. m.2 site içeriğinin izinsiz kopyalanmasını yasaklıyor: yalnız olgusal seans alanı (film, salon, saat, format) alınır, metin/görsel alınmaz; düşük istek, bilet için kullanıcı Paribu salon sayfasına yönlenir. Kaldırma talebinde TAKEDOWN.md uygulanır | Sunucuda işlenen salon sayfası (`movieRow`, `cinema-list-item title="HH:MM"`, format/dil etiketi) | Salon bazlı seanslar (IMAX, 4DX, Gold Class dahil) |
| **Cinemapink** (`cinemapink`) | `cinemapinkbymaximum.com.tr/placeevents/{ANKARA_365AVM_CINEMAPINK\|ANKARA_FORUM_CINEMAPINK}/{YYYY-MM-DD}` (2 salon × 3 gün) | robots.txt 404 (kısıt yok); sayfanın kendi kullandığı herkese açık JSON | JSON (`STAGE_EVENTS > SALONLAR > SEANSLAR`) | 365 AVM + Forum Ankara seansları; özet metni alınmaz |
| **Biletiva** (`biletiva`) | `biletiva.com/place/{ARCADIUM_SINEMALARI\|TAURUS_CINEMARINE\|BEYPAZARI_BELEDIYESI_CANKARA_SINEMASI}/{YYYY-MM-DD}?type=1` (3 salon × 3 gün) | robots.txt yalnız `/ebilet`, `/basket`, `/ticket/…`, `/member/` vb. yollarını yasaklar; `/place/` açık. Üyelik sözleşmesi bilet alımı içindir; yalnız olgusal seans alanı okunur | JSON (`events > SALONLAR > SEANSLAR`, Cinemapink ile aynı yapı) | Arcadium (AVM sitesi bu kanala yönlendiriyor), Cinemarine Taurus, Beypazarı Cankara Sineması |
| **biletinial salonları** (`biletinial-salonlar`) | `biletinial.com/tr-tr/sinema/ankara` → `/tr-tr/sinema/{film}` (`eventId`, vizyon tarihi, tür, süre) → `/dynamic/get_seances/{eventId}/3/{gün}/1/tr` (≈35 film × 3 gün ≈ 140 istek/gün, 2,5 sn aralık) | robots.txt yalnız `/kino/` ve `WebLogin` yasak; `/kino/` bağlantıları okunmaz/verilmez. Koşullar içerik kopyalamayı ve siteye müdahaleyi yasaklıyor → yalnız olgusal seans alanı, açıklama/yorum/görsel alınmaz, düşük istek | Film sayfasının kendi çağırdığı seans HTML parçası | A City Cinevizyon, Bilkent Center Cinevizyon, Avşar Optimum, D Vizyon Polatlı, Kalecik Belediye Sineması. Kendi resmi kaynağı olan salonlar (Büyülü Fener, Kült, Cinefora, WorldCineZone, Cinemapink, Paribu) buradan alınmaz. Prestige salonları program açtığında otomatik gelir |
| **WorldCineZone** (`worldcinezone`) | `worldcinezone.com.tr/assets/data.js` (1 istek/gün) | `Allow: /`; koşullar logo/metin/afişin kopyalanmasını yasaklıyor → yalnız olgusal seans alanı | Statik betikteki canlı seans nesnesi; kod çalıştırılmadan JSON olarak çözülür | Gordion (şube 37366) seansları, 3 gün |
| **Cinefora** (`cinefora`) | `cinefora.com.tr/api/movies/with-showtimes` + `/api/showtimes?branch_id=…&show_date=…` (1 + 3 istek/gün) | `Allow: /`; sitenin kendi kullandığı herkese açık API | JSON | Keçiören salonu seansları |
| **TMDB** (`tmdb`) | API | Resmi API, atıf zorunlu | JSON | `TMDB_API_KEY` yoksa atlanır |

Eski yapılandırmadaki `baskasinema.com/vizyondakiler/`, `buyulufener.com.tr/program`, `kultkavaklidere.org/program`, `paribucineverse.com/ankara-sinemalari` ve `cinemapink.com.tr/ankara` adresleri 404 / çözümsüz olduğu için kaldırıldı.

### Bağlantı + elle izleme (otomatik çekim yok)

| Kaynak | Durum | Karar |
|---|---|---|
| Prestige (Kentpark, Subayevleri Vega, Nata Vega) | Bilet kanalı biletinial; 9 Aralık 2026 itibarıyla üç salonda da program yok (0 film). Kentpark AVM sitesinde sinema menüsü kapalı | biletinial collector'ı program açıldığında otomatik alır |
| Göksu Sinemax (Etimesgut) | Resmi site yok, AVM sitesinde sinema yok; biletinial ve Biletiva'da kayıt yok | Rehberde bağlantısız; faal olduğu doğrulanamadı |
| Avşar sitesi (`avsarsinema.com.tr`) | robots.txt açık; seanslar oturum çerezi + CSRF'li form gönderimiyle açılıyor | Kullanılmıyor; Avşar Optimum seansları biletinial'dan |
| Beyazperde (`beyazperde.com`) | robots.txt genel yolları açık; ticari toplayıcı | **Kazıma yok**; yalnızca salon doğrulaması ve kullanıcıya bağlantı |
| biletinial `/tr-tr/sinema/{film}` | `*` için yalnız `/kino/` ve `WebLogin` yasak | Başka Sinema JSON-LD'deki bilet bağlantısı olarak kullanılır; `/kino/` bağlantıları atılır |
| CerModern, Institut français Ankara | Etkinlik collector'larıyla izleniyor | Rehberde kültür mekânı olarak |

### Festivaller ve film günleri

| Festival | Dönem | 2026–27 durumu | Kaynak |
|---|---|---|---|
| 16. AB İnsan Hakları Film Günleri | Aralık | 9–13 Aralık 2026, Kült Kavaklıdere, ücretsiz (seanslar Kült takviminden geliyor) | eeas.europa.eu (Türkiye Delegasyonu sayfası + gösterim programı PDF) |
| Ankara Film Festivali (37.) | Kasım | 12–20 Kasım 2026, Büyülü Fener Kızılay; sona erdi | filmfestankara.org.tr |
| 30. Uçan Süpürge Uluslararası Kadın Filmleri Festivali | Mayıs–Haziran | 4–11 Mayıs 2027 (başvuru 1 Ocak 2027'ye kadar) | ucansupurge.org.tr |
| Gezici Festival (Festival on Wheels) | Aralık başı (önceki yıllar) | 2026 tarihi doğrulanamadı; `festivalonwheels.org` alan adı artık festivale ait değil → **bağlantı verilmez** | — |
| ODTÜ Film Festivali, Ankara öğrenci/kısa film festivalleri, Avrupa Sinema Günleri (2026'da Ankara yok), Goethe/Cervantes film haftaları | — | Resmi 2026–27 tarihi bulunamadı; eklenmedi | — |

## Faz 5–7 Collector Uygulama Öncelik Sırası

1. **Faz 5 (Mekan & Hava Durumu):** `osm-overpass` + `met-norway` + (ToS onayıyla `foursquare`) + editör seed verisi
2. **Faz 6a (Kamu Kültür — Sıfır Risk):** `devtiyatro` (JSON-LD), `operabale`, `csoada`, `abb-kultur`, `cankaya-kultur`, `cermodern` (JSON-LD), `ifturquie`, `muze`
3. **Faz 6b (Dans & Gece Hayatı):** `dansara` (JSON-LD), `bachatahub` (JSON-LD) + haftalık kürasyon (club/bar/canlı müzik)
4. **Faz 6c (Bilet & Yerel Toplayıcılar):** `spotla` (JSON-LD), `u-concert` (JSON-LD), `bubilet` (JSON-LD/partner), `biletinial`, `mobilet`, `biletmio` — her biri için tek tek kontrat testi + anomali kapısı + dedupe
5. **Faz 7 (Sinema):** `tmdb` (API) + `baskasinema` (JSON-LD) + salon kürasyonu
