# Ubigo (Ankara) — Ürün & Teknik Yol Haritası

> Marka adı: **Ubigo** *(Latince `Ubi` = Nerede? + `Go`)*. Hedef: Ankara'da "nerede yesek / ne yapsak / nereye gitsek / misafiri nereye götürsek" sorusunu **10 saniyede** cevaplayan, sadece frontend + JSON ile çalışan, sıfır reklamlı, GitHub Actions ile yayınlanan statik site. Sonra diğer iller.

---

## 0. Temel İlkeler (pazarlık dışı)

1. **Backend yok, DB yok.** Tüm veri repo içindeki JSON dosyaları. Kullanıcıya özel veri (favoriler, planlar) sadece tarayıcıda (`localStorage`/IndexedDB).
1a. **Sıfır reklam, sıfır giriş duvarı.** Reklam ağı, sponsorlu karmaşa veya "bilet linkini görmek için üye ol" engeli asla yok.
2. **Güvenlik önce.** Kazınan (scraped) her veri *güvenilmez girdi*dir. Şema doğrulamasından geçmeyen veri yayına çıkmaz. Güvenlik testleri CI'da zorunlu kapıdır; atlanamaz.
3. **Yasal & etik veri.** Önce resmi API / açık veri / partner feed. `robots.txt` ve Kullanım Koşulları'na aykırı kazıma yapılmaz. Yorum metni kopyalanmaz, kaynağa link verilir. Atıflar (OSM, TMDB vb.) görünür.
4. **Performans bütçesi.** Mobil 4G'de LCP < 2 sn, ilk JS < 100 KB (gzip), Lighthouse ≥ 95 (tüm kategoriler).
5. **Çok kullanıcıya dayanıklı.** Statik dosyalar CDN'den servis edilir; sunucu yükü yok. İstemci tarafında 3. parti ücretli API çağrısı **yok** (kullanıcı sayısı arttıkça fatura artmasın, key sızmasın).
6. **Şehir boyutu ilk günden var.** URL ve veri yolları `/{sehir}/...` şeklinde; Ankara ilk şehir.
7. **Geçmiş korunur.** Hiçbir kayıt silinmez; `status` ve `lastSeen` güncellenir. Geçmiş etkinlikler arşive taşınır. Yeni eklenenler işaretlenir.

---

## 1. Ürün Kapsamı & Tam Kategori Haritası

### 1.1 Ana sayfa — "Ne yapmak istiyorsun?"
Niyet ve ruh haline göre ana kategoriler:
1. **Yeme & İçme** (mutfak, sokak lezzeti, kahvaltı, tatlı, gece açık)
2. **Kahve & Çalışma** (3. dalga kahve, çalışma/laptop kafeleri, kitap kafe, çay bahçesi, manzaralı)
3. **Gece Hayatı, İçki & Dans** (pub/bira, kokteyl bar, meyhane/fasıl, şarap evi, canlı müzik, club/elektronik/DJ, **dans geceleri — salsa/bachata/tango/kizomba/swing**, rooftop, after/gece açık)
4. **Kültür, Sanat & Etkinlik** (tiyatro, opera/bale, CSO/klasik müzik, konser, stand-up, sergi/galeri, festival, söyleşi, açık hava)
5. **Aktivite & Deneyim** (laser tag, paintball, kaçış odası, kutu oyunu kafesi, bowling, karting, VR/arcade, bilardo, tırmanış, buz pateni, okçuluk/poligon, atölyeler [seramik, resim, mum, kahve, yemek], dans kursları, spa/hamam/termal, binicilik, Eymir/Mogan kano-bisiklet)
6. **Sinema & Sahne** (vizyondaki filmler, bağımsız/sanat sinemaları — Büyülü Fener, Kızılırmak, kült gösterimler, açık hava sineması)
7. **Gezilecek Yerler & Gizli Cevherler** (müzeler, tarihi yapılar, park/piknik, manzara/gün batımı, doğa yürüyüşü/kamp, fotoğraf noktaları, antika/bit pazarı, az bilinen ilginç mekanlar)
8. **Günübirlik & Kaçamak** (Kızılcahamam, Beypazarı, Gölbaşı/Eymir/Mogan, Nallıhan, Çamlıdere, Haymana, Polatlı Gordion, Ayaş, Tuz Gölü, Elmadağ/Ilgaz, hafta sonu yakın şehirler)
9. **Hazır Rotalar & Misafir Modu** (1/2/3 günlük Ankara, Anıtkabir, müze, Kale/Hamamönü, lezzet, gece/Tunalı, doğa)
10. **Plan Yap (Duruma Göre Sihirbaz):** Date / İlk buluşma · Romantik akşam · Arkadaş grubu · Gece dışarı / Dans · Aile / Çocuklu · Şehir dışından misafir · Tek başına · Yağmurlu gün · Ekonomik / Öğrenci · Gece yarısı açık

- Üstte: konum çipi ("📍 Ayrancı" — GPS ya da semt seçici), zaman çipi ("Şimdi", "Bu akşam", "Hafta sonu").
- Öne çıkan şeritler: "Bu hafta yeni", "Bu akşam ne var?", "Bu gece dans & canlı müzik", "Gizli cevherler".
- Kararsızlar için **"Benim yerime seç"** (filtreye uyan sonuçlardan rastgele, animasyonlu çark).

### 1.2 Mekan Keşfi (Yeme-İçme + Kahve + Gece Hayatı)
- **Konum:** Tarayıcı Geolocation (izin + HTTPS) *veya* semt seçici (Çankaya › Ayrancı, Tunalı, Kavaklıdere, Tunus/Bestekar, Bahçelievler, Kızılay, Çayyolu, Ümitköy, Balgat, Dikmen, Oran, Gaziosmanpaşa/Filistin, Ulus, Hamamönü, Etimesgut, Yenimahalle, Batıkent, İncek, Gölbaşı…). **Konum cihazdan çıkmaz**; mesafe hesabı istemcide (haversine).
- **Alt türler (örnekler):**
  - *Yemek:* Pide, Lahmacun, Kebap/Ocakbaşı, Döner, İskender, Ankara tava/yöresel, Mantı, Ev yemeği/esnaf lokantası, Kahvaltı/Serpme/Brunch, Burger, Pizza, İtalyan, Uzak Doğu/Sushi, Balık, Vegan/Vejetaryen, Tatlı/Baklava/Pastane, Kokoreç/Sokak lezzeti, Gece çorbacısı.
  - *Kahve:* 3. dalga nitelikli kahve, Laptop/çalışma dostu (priz+Wi-Fi), Sessiz/kitap kafe, Bahçeli/manzaralı, Çay bahçesi.
  - *Gece Hayatı & İçki & Dans:* Craft/Pub & Bira, Kokteyl Bar, Meyhane/Fasıl, Şarap Evi, Canlı Müzik (rock/jazz/akustik), Gece Kulübü / Club (elektronik/techno/pop/R&B), Sosyal Dans Geceleri (Salsa, Bachata, Kizomba, Tango, Swing — haftanın günlerine göre düzenli geceler + başlangıç workshop bilgisi), Rooftop/Manzaralı bar.
- **Filtreler:** Mesafe, Şimdi açık (OSM `opening_hours` ayrıştırma), Fiyat (₺–₺₺₺₺), Önerilen/Skor, Date'e uygun, Grup'a uygun, Sessiz/çalışma, Bahçe/teras, Manzara, Otopark, Çocuk dostu, Evcil hayvan dostu, Alkol var/yok, Gece geç saate açık (02:00+), Giriş ücreti/damsız-kıyafet notu (club/bar).
- **Sıralama:** Akıllı skor (bkz. §4.4), mesafe, editör seçimi, yeni.
- **Görünümler:** Liste ⇄ Harita (harita sadece açılınca yüklenir).
- **Mekan kartı:** Ad, tür, semt, mesafe, skor + rozetler (Editör Seçimi / Mahalle Favorisi / Topluluk Önerisi / YENİ), fiyat, açık/kapalı, etiketler, **"Google'da Gör"** (yorum/puanı direkt Google Maps'te açar), "Yol tarifi" (Google Maps / Apple Maps / Yandex), "Paylaş" (Web Share API), "Favori".

### 1.3 Etkinlikler
- **Türler:** Tiyatro, Opera & Bale, Klasik müzik (CSO Ada Ankara), Konser, Stand-up, Festival, Sergi, Atölye/Workshop, Dans gecesi/Dans dersi (tek seferlik), Çocuk, Spor müsabakası, Söyleşi.
- **Zaman filtreleri:** 7 günlük yatay tarih şeridi (her günün altında etkinlik sayısı, örn. `Cmt 42`), Bugün · Bu akşam (18:00+) · Yarın · Bu hafta sonu · Tarih aralığı.
- **Akıllı mikro-özellikler:** Etkinlik saatine özel hava durumu (`☁️ 4°` / yağmur uyarısı — cron ile MET Norway'den `data/ankara/weather.json`'a çekilir, istemcide 3. parti çağrı yok); "Bugünün / Hafta Sonunun Afişi" (tarayıcıda tek tıkla WhatsApp/Story paylaşım görseli); Mekan sayfasında (`/ankara/mekan/[slug]`) mekanın kronolojik etkinlik programı.
- Fiyat aralığı, mekan, semt, "bilet tükenmek üzere" (kaynak verirse), ücretsiz.
- Kart: tarih/saat + hava durumu, mekan, fiyat, **aynı etkinlik tek kartta birleşik çoklu bilet linkleri** (Bubilet/Biletinial/Biletix/Passo/resmi site — login engeli yok), **Takvime ekle (.ics + Google Takvim)**, paylaş, "Etkinlik öncesi yakında yemek" önerisi.
- **Arşiv:** Geçmiş etkinlikler ayrı sayfa (ay ay).

### 1.4 Aktiviteler (sürekli açık deneyimler)
Laser tag, Paintball, Kaçış odası (escape room), Bowling, Karting, Kutu oyunu kafeleri, VR merkezleri, Bilardo, Tırmanış duvarı, Buz pateni, Seramik/resim atölyesi, Dans kursları (deneme dersi), Okçuluk, Atıcılık poligonu. → Mekan modeliyle aynı yapı, `kind: "activity"`.

### 1.5 Sinema
- Vizyondaki filmler (TMDB, `region=TR`), poster, tür, süre, yaş sınırı, puan.
- Salonlar (Paribu Cineverse, Cinemapink, Büyülü Fener, Kızılırmak, AVM salonları…), mümkünse seanslar.
- "Bu hafta vizyona girenler" (Cuma) rozeti; "Yakında".

### 1.6 Gezilecek Yerler & Gizli Cevherler
- Müzeler, parklar, tarihi yapılar, manzara noktaları, ilginç/bilinmeyen yerler.
- **Gizli cevher** tanımı: yüksek puan + düşük/orta yorum sayısı + zincir değil + editör/topluluk onayı.
- **Trend:** topluluk önerileri + editör küratörlüğü (sosyal medya için bkz. §3, kısıt notları).

### 1.7 Şehir Dışı / Günübirlik
Kızılcahamam (Soğuksu Milli Parkı, kaplıcalar, yöresel yemek), Beypazarı, Gölbaşı (Mogan, Eymir), Nallıhan Kuş Cenneti, Çamlıdere, Haymana kaplıcaları, Ayaş, Polatlı Gordion. Kart: mesafe/süre, ne yenir, ne yapılır, en iyi mevsim.

### 1.8 Rotalar (misafir & turist modu)
Her rota: süre, ulaşım tipi, sıralı duraklar (her durakta ne kadar kalınır, ipucu, ücret), **tek tıkla Google Maps çok duraklı link**, Apple Maps alternatifi, paylaş, QR kod, yazdırılabilir görünüm.
- Anıtkabir & Cumhuriyet rotası (Anıtkabir → TBMM I/Kurtuluş Savaşı Müzesi → Cumhuriyet Müzesi → Ulus)
- Müze rotası (Anadolu Medeniyetleri → Erimtan → Çengelhan Rahmi Koç → Etnografya)
- Kale & Hamamönü rotası
- Lezzet rotası (Ankara tava, İskender, Ankara simidi, baklava, Beypazarı kurusu…)
- Gölbaşı rotası (Mogan + Eymir + yemek)
- Akşam rotası (Kuğulu Park → Tunalı → Atakule/ manzara)
- Kızılcahamam doğa rotası, Beypazarı günübirlik
> Google Maps URL formatı: `https://www.google.com/maps/dir/?api=1&origin=..&destination=..&waypoints=a|b|c&travelmode=driving` (en fazla ~9 ara durak; fazlası rota bölünerek verilir).

### 1.9 Plan Yap Sihirbazı (Date / Arkadaş / Aile / Misafir)
Adımlar: **Kiminle? → Ne zaman? → Bütçe? → Nerede (semt)? → İlgi (etkinlik/aktivite/sadece yemek)**
Çıktı: zaman çizelgeli plan → *19:00 yemek (etkinlik mekânına 800 m) → 20:30 tiyatro → 22:45 tatlı/kahve*. Her blok "değiştir" ile alternatife çevrilebilir.
- **Paylaşım:** Plan URL'e sıkıştırılmış şekilde kodlanır (backend yok) → WhatsApp'a gönder. Karşı taraf aynı planı görür.
- **Arkadaş grubu oylaması:** "Kısa liste" linki paylaşılır; oylar backend gerektirdiği için v1'de WhatsApp üzerinden; ileride opsiyonel.
- Planı .ics olarak takvime ekle.

### 1.10 Kişisel (cihazda)
Favoriler, kendi listelerim ("Date yerleri", "Misafir"), gittiklerim, gizle. Dışa/içe aktar (JSON dosyası). Hesap yok.

### 1.11 Diğer
"Yeni eklenenler" akışı, RSS/Atom feed, karanlık mod, PWA (ana ekrana ekle, çevrimdışı son veri), TR arayüz (EN sonra), erişilebilirlik (WCAG 2.2 AA), "Hata bildir / mekan öner" (GitHub Issue Forms).

---

## 2. Teknik Mimari

```mermaid
flowchart LR
  subgraph Sources["Veri Kaynakları"]
    OSM[OpenStreetMap Overpass]
    TMDB[TMDB API]
    OFF["Resmi siteler: DT, DOB, CSO, Belediyeler, Müzeler"]
    TIX["Bilet platformları: Biletix, Bubilet, Biletinial, Passo"]
    CUR["Editör + Topluluk (Issue Forms -> PR)"]
  end
  subgraph Actions["GitHub Actions (cron)"]
    COL[Collectors] --> NORM[Normalize + Sanitize] --> VAL[Zod şema doğrulama] --> DEDUP[Dedupe + Skor] --> DIFF[Diff + Geçmiş + YENİ] --> IDX[Shard + Arama indeksi]
  end
  Sources --> COL
  IDX --> COMMIT["[data] commit"] --> BUILD[Astro build + testler] --> DEPLOY["Pages deploy (CDN)"]
  DEPLOY --> USER["Tarayıcı: filtre, mesafe, arama istemcide"]
```

### 2.1 Teknoloji seçimi (öneri)
| Katman | Seçim | Neden |
|---|---|---|
| Framework | **Astro 7 (`7.4.14`)** (statik çıktı) + **Preact 11 (`11.3.0`)** adaları | Varsayılan sıfır JS, sadece etkileşimli parçalar hidrate olur (~4 KB vs React ~45 KB) → en yüksek performans & katı CSP uyumu (detay: `docs/STACK.md`) |
| Stil | **Tailwind CSS v4 (`4.3.5`)** + kendi tasarım token'ları (`@theme`) | Rust/Oxide motoru, çalışma zamanı JS yok, küçük CSS (~13.8 KB), WCAG 2.2 AA kontrastlı açık/koyu tema |
| Harita | **MapLibre GL** + **PMTiles** (Ankara kesiti, statik dosya) / OpenFreeMap | API key yok, ücret yok, CSP dostu; tembel yükleme |
| Arama | MiniSearch/FlexSearch + Türkçe normalizasyon (ı/i, ş/s, ğ/g, ç/c, ö/o, ü/u) | İstemci tarafı, anlık |
| Açılış saatleri | `opening_hours.js` | OSM formatını çözer, "şimdi açık" |
| Doğrulama | **Zod** → JSON Schema üretimi | Pipeline + test + tip güvenliği tek kaynaktan |
| Pipeline | Node 22 + TypeScript, `undici` fetch, `cheerio` (yalnızca izinli HTML) | |
| Test | Vitest, Playwright, axe-core, Lighthouse CI, OWASP ZAP | |
| Paket | pnpm + lockfile, `--frozen-lockfile` | Tekrarlanabilir build |

### 2.2 Barındırma — KARARLAŞTIRILDI (K1)
- **GitHub Pages (GitHub Actions ile yayın)** seçildi. Public repo, ücretsiz, sıfır ekstra servis.
- **Güvenlik telafisi:** GitHub Pages özel HTTP response başlığı ayarlatmadığı için:
  - Katı `<meta http-equiv="Content-Security-Policy" ...>` tüm sayfalara gömülür (inline script yok, `img-src`/`connect-src` kısıtlı, XSS koruması tam).
  - İstemcide sıfır `innerHTML`/`set:html` + Trusted Types + pipeline'da Zod & HTML sanitize (kazınan veri ve URL parametreleri de güvenilmez girdi olarak işlenir).
  - İleride özel domain alınırsa önüne ücretsiz Cloudflare proxy koyularak `HSTS`, `frame-ancestors`, `X-Content-Type-Options` başlıkları sıfır kod değişikliğiyle eklenebilir.

### 2.2.1 Ziyaretçi İstatistiği — KARARLAŞTIRILDI (K6)
- **GoatCounter** (ücretsiz, açık kaynak, çerezsiz, ~3 KB script). Hem toplam/sayfa bazlı analiz verir hem de sitede herkese açık **"Şu kadar kişi ziyaret etti"** sayacı göstermeyi destekler. CSP'de sadece GoatCounter endpoint'ine izin verilir.

### 2.3 Repo yapısı
```
/
├─ apps/web/                 # Astro sitesi
│  ├─ src/pages/[city]/...   # /ankara/yemek, /ankara/etkinlik, /ankara/rota/[slug]...
│  ├─ src/components/        # Kart, Filtre, Harita, PlanWizard...
│  ├─ src/lib/               # geo, search-tr, score, hours, share-url, ics
│  └─ public/                # _headers, robots.txt, manifest, pmtiles
├─ pipeline/
│  ├─ collectors/<kaynak>.ts # Her kaynak bir adapter (tek arayüz)
│  ├─ core/                  # normalize, sanitize, dedupe, score, diff, shard
│  ├─ schemas/               # Zod şemaları (tek doğruluk kaynağı)
│  └─ fixtures/              # Kaydedilmiş örnek yanıtlar (testler ağa çıkmaz)
├─ data/
│  └─ ankara/
│     ├─ places/<semt>.json  # Semt bazlı shard
│     ├─ events/current.json
│     ├─ events/archive/2026-12.json
│     ├─ movies/current.json
│     ├─ routes/*.json       # Elle küratörlü
│     ├─ curated/*.json      # Gizli cevher, günübirlik, editör notları
│     ├─ changelog/2026-12-07.json
│     └─ meta.json           # Kaynak başına son başarılı çekim, sayaçlar
├─ .github/workflows/
├─ .github/ISSUE_TEMPLATE/   # mekan-oner.yml, hata-bildir.yml
└─ docs/                     # PLAN.md, SOURCES.md, SECURITY.md, DATA_MODEL.md
```

---

## 3. Veri Kaynakları Matrisi

> ⚠️ Her kaynağın ToS/robots durumu **Faz 0'da tek tek doğrulanacak** ve `docs/SOURCES.md`'ye yazılacak. Aşağısı başlangıç değerlendirmesidir.

| Kaynak | Veri | Yöntem | Risk / Not | Sıklık |
|---|---|---|---|---|
| OpenStreetMap (Overpass) | Mekan, konum, tür, açılış saati, web | Resmi API, ODbL | Atıf zorunlu; bazı mekanlar eksik → küratörle tamamla | Haftalık |
| Google Maps / Places | Harita / yorum bağlantısı | Sadece "Google'da Gör" & yol tarifi linki (API/saklama YOK) | ToS'a %100 uyumlu; sıralama OSM + Foursquare + editör/topluluk skoru ile yapılır | — |
| Foursquare Places API | Kategori, popülerlik, puan | Resmi API (free tier) | Türkiye kapsamı ve ToS saklama koşulları Faz 0'da test edilecek | Haftalık |
| Dans geceleri & gece hayatı | Salsa/bachata/tango/club programları | Dans okulu/takvim siteleri (robots/ToS uygunsa) + haftalık kürasyon | `ankaradansgeceleri.com`, `dansara.app`, `getbailar.com`, IF/6:45/Pixel/Kite takvimleri Faz 0'da incelenecek | Haftalık / 6 saatte 1 |
| Yerel kültür & rehber siteleri | Keşif, sergi, atölye, gizli mekanlar | Resmi kültür portalları + izinli RSS/takvimler + editör kürasyonu | `kultursanat.ankara.bel.tr`, `cankaya.bel.tr`, `cermodern.org`, `congresium.com`, `seffaf.ankara.bel.tr`; blog/rehber siteleri (`oggusto`, `lavarla`, `mekanlar` vb.) **kopyalanmaz**, sadece editör keşfi için referans | Günlük / Manuel |
| TMDB | Vizyondaki/yakında filmler (TR) | Resmi API, ücretsiz, atıf zorunlu | Seans vermez | Günlük |
| Sinema zincirleri | Seanslar | Kamuya açık sayfa (robots/ToS uygunsa) | Yapı sık değişir → kontrat testleri | Günlük |
| Devlet Tiyatroları | Oyun, sahne, seans | Resmi site | Kamu verisi; nazik tarama | 6 saatte 1 |
| Devlet Opera ve Balesi | Opera/bale programı | Resmi site | 〃 | 6 saatte 1 |
| CSO Ada Ankara | Konser programı | Resmi site | 〃 | 6 saatte 1 |
| Ankara BB / Çankaya Bld. | Ücretsiz kültür etkinlikleri | Resmi site / açık veri portalı | Açık veri varsa öncelik | Günlük |
| Biletix / Bubilet / Biletinial / Passo | Konser, stand-up, festival | **Önce affiliate/partner feed**; yoksa ToS izin veriyorsa kamuya açık liste; izin yoksa **sadece derin link** | Hukuki risk en yüksek kalem | 6 saatte 1 |
| Müzeler (muze.gov.tr vb.) | Saat, ücret, kapalı gün | Resmi site / küratör | Az değişir | Aylık |
| Instagram / X (Twitter) | Trend/gizli yer sinyali | Resmi API'ler çok kısıtlı/ücretli; **kazıma ToS ihlali → yapılmayacak** | Elle gezilir, ad ve liste fikri alınır (ADR 0008); topluluk önerisi + editör | Manuel |
| Topluluk | Mekan önerisi, düzeltme | GitHub Issue Forms → moderasyon → PR | Spam/zararlı içerik → manuel onay | Sürekli |

**Nazik tarama kuralları:** Kimliği belli `User-Agent` (site adı + iletişim), istekler arası gecikme + jitter, `ETag/If-Modified-Since`, eşzamanlılık ≤ 2, robots.txt'e uyum, hata durumunda üstel geri çekilme, kaynak başına günlük istek tavanı.

---

## 4. Veri Modeli & Algoritmalar

### 4.1 Ortak alanlar (tüm varlıklar)
```ts
id: string            // kararlı: slug + kısa hash (kaynaktan bağımsız)
city: "ankara"
kind: "place" | "activity" | "event" | "movie" | "sight" | "daytrip" | "route"
name, slug
sources: { source: string; externalId: string; url: string; fetchedAt: string }[]
firstSeen: string     // ISO tarih — "YENİ" rozeti buradan
lastSeen: string
updatedAt: string
status: "active" | "closed" | "past" | "cancelled" | "stale"
tags: string[]        // date-uygun, grup-uygun, sessiz, bahce, manzara...
verified: boolean     // editör onayı
```

### 4.2 Place / Activity
`categories[]`, `cuisine[]`, `geo{lat,lng}`, `district`, `neighborhood`, `address`, `priceLevel 1-4`, `openingHours` (OSM string), `ratings[{source,value,count,fetchedAt}]`, `score`, `links{maps,website,instagram,menu,phone}`, `features{outdoor,parking,kids,pets,alcohol,lateNight}`.

### 4.3 Event / Movie / Route
- **Event:** `startsAt`, `endsAt`, `venue{name,placeId?,geo}`, `type`, `priceMin/Max`, `ticketUrl`, `soldOut?`, `announcedAt`.
- **Movie:** `tmdbId`, `title`, `originalTitle`, `releaseDateTR`, `genres`, `runtime`, `poster`, `rating`, `showtimes[{cinemaId,startsAt,format,lang}]`.
- **Route:** `stops[{refId|name,geo,stayMin,tip}]`, `durationMin`, `mode`, `bestTime`, `mapsUrl` (build sırasında üretilir).

### 4.4 Akıllı skor (Bayes ağırlıklı)
\[ S = \frac{v}{v+m}R + \frac{m}{v+m}C \]
`R` = mekan puanı, `v` = yorum sayısı, `C` = kategori ortalaması, `m` = güven eşiği (ör. 50). Çok kaynak varsa yorum sayısıyla ağırlıklı ortalama. Üstüne küçük bonuslar: editör onayı, tazelik; ceza: `stale` veri. Formül `score.ts`'te, birim testli.

### 4.5 Dedupe
Aynı mekan farklı kaynaklardan gelir → **ad benzerliği (Türkçe normalize + Jaro-Winkler) ≥ 0.88 VE mesafe ≤ 60 m** ise birleştir; çakışmalar `pipeline/review/conflicts.json`'a düşer.

### 4.6 Geçmiş & "YENİ" mantığı
- Her çalıştırmada önceki veriyle **diff** → `changelog/YYYY-MM-DD.json` (`added`, `updated`, `removed→status`).
- `firstSeen` ≤ 7 gün → **YENİ**; etkinlik `announcedAt` ≤ 48 saat → **Yeni duyuruldu**; film Cuma vizyonu → **Bu hafta vizyonda**.
- Kaynaktan kaybolan mekan hemen silinmez: 3 ardışık çekimde yoksa `stale`, 30 gün sonra `closed` adayı (editör onayı).
- Biten etkinlikler gece arşiv işiyle `events/archive/YYYY-MM.json`'a taşınır.
- Git geçmişi zaten tam denetim kaydıdır.

### 4.7 Performans için veri bölme
- Mekanlar **semt bazlı shard** (+ komşu semt listesi) → kullanıcı Ayrancı'daysa sadece Ayrancı + komşular indirilir.
- Hafif `index.json` (id, ad, kategori, semt, geo, skor) arama için; detay tıklanınca yüklenir.
- Hedef: bir sayfa için veri ≤ 150 KB (sıkıştırılmış).

---

## 5. Cron İşleri (GitHub Actions — UTC; TR = UTC+3)

> Dakikalar kasıtlı olarak `:00` değil (GitHub saat başı yoğunluğunda gecikme yaşanır). Scheduled iş gecikebilir; kritik değil.

| Workflow | Cron (UTC) | TR saati | İş |
|---|---|---|---|
| `data-tick.yml` | `47 * * * *` | saat başı | Vakti gelen veri akışını başlatır (ADR 0005) |
| `data-events.yml` | `data-tick.yml` başlatır | 9 saatte bir | Tiyatro/opera/konser/bilet kaynakları + MET Norway saatlik hava durumu (`weather.json`) |
| `data-cinema.yml` | `data-tick.yml` başlatır | 20 saatte bir | TMDB + seanslar |
| `data-places.yml` | `data-tick.yml` başlatır | haftada bir | OSM (+Foursquare) mekanlar |
| `data-archive.yml` | `data-tick.yml` başlatır | 20 saatte bir | Biten etkinlikleri arşivle, `stale` işaretle |
| `health.yml` | `37 4 * * *` | 07:37 | Kırık link, bayat kaynak (son başarı > 2× periyot) → otomatik Issue |
| `security.yml` | `29 2 * * 0` | Pzr 05:29 | CodeQL, OSV, zizmor, ZAP (prod'a pasif tarama) |

**Akış (her veri işi):** `collect` (izinsiz, salt-okuma) → `validate` (şema + boyut + anomali kapısı) → `commit` (yalnız bu job `contents: write`) → `deploy` (yalnız bu job `pages/id-token: write`).
- **Anomali kapısı:** Yeni veri öncekinden %40'tan fazla azalırsa veya alan dolulukları çökerse **yayın durur**, Issue açılır (kaynak yapısı değişti / zehirleme şüphesi).
- **Kaynak bağımsızlığı:** Bir collector düşerse diğerleri devam eder; o kaynağın son iyi verisi korunur.
- `concurrency: data-${{ github.workflow }}` ile commit yarışları engellenir; veri commit'leri `[data]` önekli.
- ⚠️ `GITHUB_TOKEN` ile yapılan commit başka workflow'u tetiklemez → deploy, aynı workflow içinde `workflow_call` ile çağrılır.
- Public repoda 60 gün aktivite yoksa cron'lar durur; bot commit'leri aktivite sayılır, `health.yml` ayrıca kontrol eder.

---

## 6. Güvenlik (sıfır taviz)

### 6.1 Tehdit modeli
| Tehdit | Vektör | Önlem |
|---|---|---|
| Stored XSS | Kazınan ad/açıklama/URL içinde HTML/JS | Ingest'te HTML strip + Zod; render'da sadece metin (`set:html`/`innerHTML`/`dangerouslySetInnerHTML` **yasak**, ESLint kuralı); URL'ler sadece `https:` + alan adı allowlist; Trusted Types |
| Zararlı link | `javascript:`, phishing domain | URL allowlist, `rel="noopener noreferrer"`, dış link işareti |
| Veri zehirleme | Kaynak sitenin ele geçirilmesi / topluluk spam | Anomali kapısı, boyut limitleri, topluluk girdisi manuel onay |
| Tedarik zinciri | npm paketi / Action ele geçirilmesi | Lockfile, `pnpm audit`, OSV-Scanner, Renovate (gecikmeli), Action'lar **commit SHA ile pin**, `harden-runner` (egress allowlist) |
| CI token sızıntısı | Workflow injection, aşırı izin | Varsayılan `permissions: contents: read`; job başına minimum izin; `pull_request_target` yasak; `${{ }}` girdileri `run:` içinde doğrudan kullanılmaz (env üzerinden); `persist-credentials: false`; **zizmor** + **actionlint** CI'da |
| Secret sızıntısı | Key commit'lenmesi | gitleaks (pre-commit + CI), GitHub secret scanning + push protection, secret'lar sadece ihtiyaç duyan job'da, Environment koruması |
| Clickjacking / sniffing | iframe, MIME | `frame-ancestors 'none'`, `X-Content-Type-Options: nosniff` (başlıklar → §2.2 kararı) |
| Gizlilik | Konum, takip | Konum cihazda kalır; çerez yok; 3. parti script yok (fontlar self-host); analitik gerekirse çerezsiz & self-host; KVKK aydınlatma sayfası |
| Repo ele geçirme | Doğrudan push | Branch protection, zorunlu review + status check'ler, 2FA, CODEOWNERS |

### 6.2 Güvenlik başlıkları (hedef)
```
Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: https://image.tmdb.org https://tiles.openfreemap.org; connect-src 'self' https://tiles.openfreemap.org; font-src 'self'; worker-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'; upgrade-insecure-requests; require-trusted-types-for 'script'
Strict-Transport-Security: max-age=63072000; includeSubDomains; preload
X-Content-Type-Options: nosniff
Referrer-Policy: strict-origin-when-cross-origin
Permissions-Policy: geolocation=(self), camera=(), microphone=(), payment=(), usb=()
Cross-Origin-Opener-Policy: same-origin
```
> Inline script olmaması için Astro build'i hash'li/harici script üretecek şekilde ayarlanır; gerekiyorsa CSP hash'leri build'de otomatik eklenir.

### 6.3 Güvenlik test kapıları (PR'da zorunlu, kırmızıysa merge yok)
1. ESLint güvenlik kuralları (no-unsanitized, yasak API'ler) + TypeScript strict
2. Zod şema testleri + **XSS payload fixture'ları** (pipeline'a `<script>`, `javascript:`, `"><img onerror>` vb. besleyip temizlendiğini doğrula)
3. gitleaks, OSV-Scanner, `pnpm audit --audit-level=high`
4. CodeQL (JS/TS)
5. zizmor + actionlint (workflow güvenliği)
6. Preview build'e **OWASP ZAP baseline** + güvenlik başlığı testi + CSP Evaluator
7. Playwright: CSP ihlali olursa test düşer (`securitypolicyviolation` dinleyicisi)

### 6.4 Çok kullanıcı / dayanıklılık
- Statik + CDN: binlerce eşzamanlı kullanıcı sunucu maliyeti doğurmaz.
- Ağır iş (filtre, mesafe, arama) istemcide; shard'lar sayesinde düşük uçlu telefonda da hızlı.
- Service Worker: stale-while-revalidate, veri dosyaları sürümlü (`?v=hash`) → anlık cache invalidation.
- İstemcide ücretli API yok → kötüye kullanım/fatura riski yok.

---

## 7. Kalite & Performans

- **Test piramidi:** Vitest (skor, dedupe, mesafe, açılış saati, Türkçe arama, URL kodlama, .ics üretimi) → kontrat testleri (her collector kaydedilmiş fixture ile, ağsız) → Playwright e2e (mobil 375px, tablet 768px, masaüstü 1440px; Chromium + WebKit + Firefox).
- **Erişilebilirlik:** axe-core e2e içinde, klavye ile tam gezinme, kontrast AA, `prefers-reduced-motion`.
- **Lighthouse CI bütçeleri:** Perf ≥ 95, A11y = 100, Best Practices = 100, SEO = 100; LCP < 2 s, CLS < 0.05, INP < 200 ms; JS ≤ 100 KB, CSS ≤ 30 KB.
- **Görseller:** Kendi görsellerimiz AVIF/WebP + `srcset`; harici poster sadece TMDB CDN; lazy-load; boyutlar sabit (CLS yok).
- **SEO:** Her mekan/rota/etkinlik için statik sayfa, `schema.org` (Restaurant, Event, TouristTrip, Movie), sitemap, OG görselleri (build'de üretilir).

---

## 8. Tasarım Sistemi

- **Mobil öncelikli**, başparmak bölgesi: alt navigasyon (Keşfet · Etkinlik · Plan · Rotalar · Favoriler).
- Filtreler alt sayfa (bottom sheet) içinde, aktif filtreler çip olarak üstte, tek dokunuşla kaldırılabilir.
- Kart tabanlı liste, iskelet yükleyiciler, boş durum ekranları ("Bu filtrede sonuç yok — mesafeyi 3 km'ye çıkar?").
- Renk: Ankara'dan ilham (Anıtkabir taşı nötrleri + canlı vurgu rengi); açık/koyu tema token'ları.
- Tipografi: tek değişken font, self-host, `font-display: swap`.
- Mikro etkileşimler hafif ve `prefers-reduced-motion`'a saygılı.

---

## 9. FAZLAR (İş Akışı)

Her faz: **Hedef → Görevler → Çıktı → Bitti Tanımı (DoD)**. Hiçbir faz güvenlik kapıları yeşil olmadan kapanmaz.

### Faz 0 — Keşif & Kararlar *(S)*
- Görevler: Kaynak matrisini doğrula (ToS, robots, API koşulları, ücretler) → `docs/SOURCES.md`; barındırma kararı (§2.2); Google Places kararı; isim/domain; repo public mi; KVKK metni taslağı; 3 rakip/benzer ürün incelemesi.
- DoD: Tüm "KARAR GEREKİYOR" maddeleri kapandı, her kaynak için ✅/⚠️/❌ etiketi var.

### Faz 1 — Temel & Güvenlik İskeleti *(M)*
- Görevler: Monorepo (pnpm), Astro + Preact + Tailwind, TS strict, ESLint/Prettier, Vitest, Playwright; `ci.yml`, `deploy.yml`, `security.yml`; SHA-pin'li action'lar, minimum izinler, harden-runner, gitleaks, CodeQL, zizmor, OSV; güvenlik başlıkları; branch protection; `SECURITY.md`; "Merhaba Ankara" sayfası canlıda.
- DoD: Boş site canlı, tüm güvenlik kapıları CI'da çalışıyor ve kasıtlı hatalı PR'ı **engelliyor** (test edilmiş), securityheaders.com A+.

### Faz 2 — Veri Modeli, Şemalar & Tasarım Sistemi *(M)*
- Görevler: Zod şemaları + JSON Schema çıktısı; `DATA_MODEL.md`; semt listesi + komşuluk + merkez koordinatları; **elle küratörlü seed**: ~100 mekan (yemek/kahve), 8 rota, 10 günübirlik, 20 gizli cevher; tasarım token'ları, temel bileşenler (Kart, Çip, BottomSheet, Navigasyon), karanlık mod.
- DoD: Seed veri şemadan geçiyor; bileşenler a11y testli; Lighthouse bütçeleri yeşil.

### Faz 3 — Mekan Keşfi MVP *(L)*
- Görevler: Konum (GPS + semt seçici), mesafe, kategori/filtre/sıralama, "şimdi açık", Türkçe arama, liste ⇄ harita (MapLibre + PMTiles, tembel), mekan detay sayfası, yol tarifi linkleri, paylaş, favoriler, "Benim yerime seç".
- DoD: "Ayrancı'dayım, pide" senaryosu 3 dokunuşta sonuç veriyor; e2e 3 tarayıcı × 3 ekran yeşil; INP < 200 ms düşük uçlu cihaz profilinde.

### Faz 4 — Rotalar, Gezilecek Yerler, Günübirlik, Gizli Cevherler *(M)*
- Görevler: Rota sayfaları, çok duraklı Maps link üretici (+9 durak bölme), QR, yazdırma görünümü, günübirlik kartları, gizli cevher şeridi, Issue Forms ile "mekan öner".
- DoD: Her rota Google Maps'te tek tıkla açılıyor (otomatik link testi), mobilde paylaşılabiliyor.
- 🚀 **İlk halka açık sürüm (v0.1)** burada çıkabilir — tamamen küratörlü veriyle bile değerli.

### Faz 5 — Veri Pipeline Altyapısı + Mekan Toplama *(L)*
- Görevler: Collector arayüzü, nazik HTTP istemcisi, sanitize, dedupe, skor, diff/changelog, `firstSeen/lastSeen`, shard üretimi, anomali kapısı, `data-places.yml`, `data-archive.yml`, `health.yml`; OSM collector (+ karar verildiyse Foursquare/Google).
- DoD: Haftalık cron uçtan uca otomatik yayınlıyor; "YENİ" rozetleri doğru; kasıtlı bozuk veri yayını durduruyor (test edilmiş); XSS fixture'ları temizleniyor.

### Faz 6 — Etkinlikler & Aktiviteler *(L)*
- Görevler: DT, DOB, CSO, belediye collector'ları; izin durumuna göre bilet platformları (feed/derin link); etkinlik listesi + zaman filtreleri + .ics; arşiv sayfası; aktivite kategorileri (laser tag, escape room…) — küratör + OSM; "etkinlik öncesi yakında yemek".
- DoD: "Bu akşam ne var?" doğru ve ≤ 6 saat taze; biten etkinlik gece arşivde; her collector'ın fixture'lı kontrat testi var.

### Faz 7 — Sinema *(M)*
- Görevler: TMDB collector (vizyon/yakında, TR), salon verisi, mümkünse seans collector'ları, film sayfaları, "Bu hafta vizyonda".
- DoD: Cuma vizyon değişimi aynı gün yansıyor; TMDB atfı görünür.

### Faz 8 — Plan Yap Sihirbazı *(L)*
- Görevler: Sihirbaz akışı, plan üretme algoritması (zaman pencereleri + mesafe + bütçe + açık saat uyumu), blok değiştirme, URL'e sıkıştırılmış plan (kısa ve güvenli şekilde doğrulanarak çözülür — URL'den gelen veri de güvenilmez girdi), WhatsApp paylaşımı, .ics, kısa liste paylaşımı.
- DoD: "Bu akşam sevgilimle, Kızılay civarı, orta bütçe" → 3 adımlı mantıklı plan < 1 sn; bozuk/zararlı plan URL'si güvenle reddediliyor (fuzz testi).

### Faz 9 — Sertleştirme: PWA, Performans, A11y, SEO, Güvenlik Denetimi *(M)*
- Görevler: Service Worker + çevrimdışı, OG görselleri, schema.org, sitemap, RSS; tam güvenlik denetimi (ZAP full scan preview'a, bağımlılık incelemesi, tehdit modeli revizyonu, manuel pen-test kontrol listesi); yük senaryosu (CDN cache-hit oranı, büyük shard'ların düşük cihazda ölçümü).
- DoD: Tüm bütçeler yeşil; açık "high/critical" bulgu = 0; 🚀 **v1.0**.

### Faz 10 — Topluluk & Sosyal Sinyaller *(M)*
- Görevler: Öneri/düzeltme moderasyon akışı (Issue → etiket → PR şablonu), editör paneli yerine "PR ile küratörlük" rehberi, haftalık otomatik "inceleme bekleyenler" Issue'su; trend sinyalleri için yasal yollar (resmi API izinleri, iş birlikleri).
- DoD: Topluluk önerisinden yayına ortalama süre ölçülüyor; spam yayına sızmıyor.

### Faz 11 — Çoklu Şehir *(M)*
- Görevler: `data/{city}` şablonu, şehir seçici, şehir başına cron matrisi (`strategy.matrix.city`), İstanbul/İzmir pilot.
- DoD: Yeni şehir eklemek = konfigürasyon + küratör seed'i, kod değişikliği yok.

```mermaid
flowchart LR
  F0[Faz 0 Keşif] --> F1[Faz 1 Temel+Güvenlik] --> F2[Faz 2 Model+Tasarım] --> F3[Faz 3 Mekan MVP] --> F4["Faz 4 Rotalar (v0.1)"]
  F4 --> F5[Faz 5 Pipeline] --> F6[Faz 6 Etkinlik] --> F7[Faz 7 Sinema] --> F8[Faz 8 Plan Sihirbazı] --> F9["Faz 9 Sertleştirme (v1.0)"] --> F10[Faz 10 Topluluk] --> F11[Faz 11 Çoklu Şehir]
```

---

## 10. Kararlar (K1–K6)

| # | Karar | Durum / Seçim |
|---|---|---|
| K1 | Barındırma | ✅ **GitHub Pages + GitHub Actions** (`<meta>` CSP + tam pipeline/CI güvenlik kapıları) |
| K2 | Google Places API | ✅ **Kullanılmıyor** — puan/yorum saklanmaz, "Google'da Gör" linki; sıralama OSM + Foursquare + editör/topluluk skoruyla |
| K3 | Bilet & rehber siteleri | ✅ **Faz 0'da tek tek kontrol** — resmi/açık/izinli kaynaklardan çekilir, izin vermeyenler için küratör özeti + direkt link |
| K4 | Repo görünürlüğü | ✅ **Public repo** |
| K5 | İsim & domain | ✅ **Ubigo** (`Ubi` = Nerede? + `Go`) |
| K6 | Ziyaretçi istatistiği | ✅ **GoatCounter** (çerezsiz, ücretsiz, sitede canlı ziyaretçi sayacı gösterilebilir) |

---

## 11. Rakip & İlham İncelemeleri (Faz 0)
- **`yapilacaklar.com/ankara`:**
  - *Alınacaklar:* 7 günlük şeritte gün başına etkinlik sayısı; etkinlik saatine göre hava durumu (`weather.json` via MET Norway cron); `.ics` + Google Takvim; paylaşılabilir "Bugünün afişi"; mekan bazlı program sayfası; çoklu bilet satıcısını tek kartta toplama.
  - *Aşılacaklar:* Agresif AdSense → **sıfır reklam**; bilet butonunda login engeli → **sıfır üyelik duvarı**; yemek/kahve/gece/aktivite/semt/rota/plan yok → **tam şehir rehberi**; saklı filtre & kopya kayıtlar → **üstte temiz filtre + sıkı dedupe**.
- **`u-concert.com`:**
  - *Alınacaklar:* Kartta doğrudan fiyat aralığı (`250 – 850 ₺` / `Ücretsiz`); detay üst bandında afişin CSS bulanıklaştırılmış (blurred) koyu arka planı; çoklu tarihli oyun/konserleri tek kartta gruplama ("4 seans") + detayda seans tablosu; yaklaşan etkinlikte hafif geri sayım ("3 saat kaldı").
  - *Aşılacaklar:* Arama/şehir/tarih filtresi yok; yoğun takip script'leri ve kırpılan başlıklar → **sıfır takipçi + hızlı statik site**. (Ankara senfonik/konser etkinlikleri için `u-concert.com` da Faz 0 kaynak listesine eklendi.)

## 12. Riskler

- **Kaynak yapısı değişir** → kontrat testleri + health Issue + son iyi veriyi koru.
- **Hukuki (ToS/telif)** → sadece izinli kaynak, link ver kopyalama, atıf, kaldırma talebi süreci (`docs/TAKEDOWN.md`).
- **Veri bayatlığı** → kartta "son güncelleme" göster, `stale` durumu.
- **Repo şişmesi** → changelog diff tabanlı, arşiv aylık, büyük ikili dosyalar (PMTiles) Release asset/LFS veya ayrı depolama.
- **GitHub cron gecikmesi** → kritik zamanlama yok; health ile izle.
