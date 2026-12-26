# Ubigo Tasarım Sistemi

Bu dosya bağlayıcıdır. Her yeni sayfa ve bileşen bu kurallara uyar; tasarım her sayfada aynıdır. Bir kural değişecekse önce bu dosya güncellenir.

## 1. İlke: önce mobil

- Ziyaretlerin çoğu telefondan gelir. Her ekran önce **375 px** genişlikte tasarlanır, sonra `sm:` (640 px) ve `lg:` (1024 px) için genişletilir.
- Tailwind sınıfları mobil değerle yazılır, büyük ekran farkı `sm:`/`lg:` önekiyle eklenir. Masaüstü sınıfını yazıp mobili sonradan düzeltmek yok.
- Teslimden önce her değişiklik **375 px ve 1280 px**'te gözle kontrol edilir. Yatay taşma (`scrollWidth > clientWidth`) olmamalı.

## 2. Kimlik

Ankara'ya özgü: nötr siyah mürekkep, Kızılay kırmızısı vurgu, bozkır okru. Font, Cumhuriyet dönemi tabelalarını andıran geometrik **Jost**.

### Renkler (`apps/web/src/styles/global.css`)

| Token | Açık | Koyu | Kullanım |
|---|---|---|---|
| `--color-canvas` | `#ffffff` | `#0f0f0f` | Sayfa zemini |
| `--color-surface` | `#ffffff` | `#181818` | Kart, giriş alanı |
| `--color-surface-alt` | `#f4f4f4` | `#222222` | Basılı/hover zemin, nötr rozet |
| `--color-ink` | `#171717` | `#f2f2f2` | Metin, **seçili durum** dolgusu |
| `--color-muted` | `#5c5c5c` | `#a8a8a8` | İkincil metin |
| `--color-border` | `#e5e5e5` | `#2e2e2e` | Çerçeve, ayraç |
| `--color-accent` | `#cf2530` | `#ff5a65` | **Ana eylem** butonu, simge vurgusu, aktif alt menü |
| `--color-gem-*` | okr | okr | Yalnız gizli cevher |
| `--color-free-*` | yeşil | yeşil | Ücretsiz, şimdi açık |
| `--color-new-*` | mavi | mavi | Yeni rozeti |

Kurallar:
- Kod içinde sabit renk (`#...`) yazılmaz; yalnız token.
- Kırmızı sayfa başına **tek ana eylem** içindir (Ara, Takvime ekle, Yol tarifi gibi). Seçili filtre/çip kırmızı değil **mürekkep (siyah/beyaz) dolgu**dur.
- Pembe (`accent-soft`) ikincil buton yok; ikincil buton çerçevelidir.

### Tipografi

- Tek aile: `Jost Variable` (`@fontsource-variable/jost`, kendi sunucumuzdan; dış font isteği yok).
- Ağırlıklar: gövde 400, vurgu 500, başlık 600, yalnız ana sayfa büyük başlığı 700. `font-extrabold` kullanılmaz.
- Ölçek: gövde 16 px (`text-base`), ikincil 14 px (`text-sm`), etiket/meta en az 12 px (`text-xs`, yalnız meta). Buton metni en az `text-sm`.
- Sayfa başlığı (`PageHeader`): mobil 32 px, masaüstü 48 px, `tracking-[-0.02em]`.
- BÜYÜK HARF etiket, `tracking-wider`, başlıkta tek kelimeyi renklendirme yok.
- Satır uzunluğu en fazla ~70 karakter (`max-w-xl`/`max-w-2xl`).

## 3. Bileşen kuralları

### Dokunma hedefi
- Tıklanabilir her öğe en az **40 px**, birincil eylemler **44 px** (`h-11`) yükseklik.
- Form alanları en az 16 px yazı boyutu (iOS'ta yakınlaştırmayı önler, `global.css` zorlar).

### Butonlar
| Tür | Sınıf özeti |
|---|---|
| Ana eylem | `h-11 rounded-xl bg-[var(--color-accent)] px-5 text-sm font-semibold text-[var(--color-on-accent)]` |
| İkincil | `h-10 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] px-4 text-sm font-medium hover:border-[var(--color-ink)]` |
| Metin bağlantısı | `text-sm font-medium text-[var(--color-accent-ink)] hover:underline` |
| Seçili çip/filtre | `bg-[var(--color-ink)] text-[var(--color-canvas)]` |

Bağlantı ve buton metninin sonuna `→` eklenmez; dış bağlantıda `↗` kalır.

### Kartlar
- Kartın **tamamı** tıklanır (başlıktaki bağlantı `after:absolute after:inset-0` ile kartı kaplar). Kart başına 3 buton yok; ikincil eylemler detay sayfasındadır.
- Yapı sabit: üstte meta satırı (`text-sm muted`), başlık (`text-lg font-semibold`, en fazla 2 satır), özet (`line-clamp-2`), altta `mt-auto` ile meta/rozet satırı.
- Mekan kartında "neden gitmeli" cümlesi varsa özetin yerine yazılır; öne çıkan lezzetler bilgi satırının hemen üstünde tek satırdır (`truncate`). Kaynak ve tarih detay sayfasındadır.
- Köşe `rounded-2xl`, iç boşluk `p-4`, çerçeve `border-[var(--color-border)]`, gölge yok.
- **En/boy:** kartlar içerikle büyür, `aspect-*` ile kare zorlanmaz. Izgara kartları aynı satırda eşit yükseklikte durur (`flex h-full flex-col`). Kutucuk tipi kısayollar sabit yüksekliktedir (mobil `h-[5.5rem]` dikey, `sm:` üstü `h-14` yatay).
- Rozet kart başına en fazla 2.
- **Kayma yasak:** aynı satırdaki kartlarda tarih, başlık, mekan, bilgi ve düğme satırları aynı hizada durur. Etkinlik kartında üst bilgi ve mekan tek satırdır (sığmazsa `truncate`), başlığa her zaman 2 satırlık yer ayrılır, düğme satırı alta yaslı ve **tek bilet düğmesi + .ics**'tir; diğer biletler detay sayfasındadır. 375 ve 1280 px'te ölçülmeden teslim edilmez (`tests/e2e/event-calendar.spec.ts`).

### Izgara ve şeritler
- Liste ızgarası: mobil 1 sütun, `sm:` 2, `lg:` 3.
- Ana sayfa: solda başlık, anlık birleşik arama (mekan, kafe, etkinlik/atölye, rehber, sinema, rota) ve 6 günlük kısayol (Yemek, Kahve, Çalışma Kafesi, Workshop, Gece, Bugün Etkinlik); sağda yaklaşan 4 canlı etkinlik. Altta 4 açıklayıcı ana bölüm kartı ve ikincil bölümler şeridi; onun altında öne çıkan 6 rehber ve sade değer önerisi + öneri çağrısı.
- Yatay şerit (`components/FestivalRail.astro`): az sayıda ayrıntılı kart için; mobilde kart %85 genişlik ve parmakla kaydırma, `sm:` üstü 22rem ve ‹ › düğmeleri. Kendiliğinden kaymaz.
- Takvim şeridi (`components/EventCalendar.tsx`): etkinlik listesinin hemen üstünde, bugünden son etkinliğe kadar tek sıra gün. Telefonda parmakla, masaüstünde fareyle sürükleyerek ya da ‹ › ile kayar; alt satıra sarmaz. Ay adına basınca o aya gider; etkinliği olmayan gün soluktur. Çerçeve ve dolgu yalnız seçili gündedir; bugün yalnız "Bugün" yazısıyla belli olur.
- Sayfa genişliği `max-w-6xl`; içerik sola hizalı.

### Sayfa başlığı
- Tüm liste sayfaları `components/PageHeader.astro` kullanır: başlık + tek cümlelik açıklama + en fazla 2 metin bağlantısı. Rozet satırı, sayaç rozetleri ve uzun paragraf yok.

### Rehber sayfaları
- Arama motorundan gelenler için `/ankara/rehber/` altında hazır listeler (`lib/guides.ts`). Öteki liste sayfaları gibi arama, çip ve sayfalama vardır; uzun tek sayfa olmaz. Görünmeyen sayfaların kartları da gizli basılır ki arama motoru bağlantıları görsün.
- `/ankara/rehber/` arama ve konu çipleriyle açılır (sayfa başı 9 rehber). Menüdedir; ana sayfada öne çıkan 6 rehber, alt bilgide en çok arananlar listelenir.

### Filtreler
- Her liste sayfasında aynı parçalar (`components/FilterControls.tsx`): arama, çip sırası, açılır seçimler, sonuç satırı.
- En önemli ayrım çip sırasıdır (etkinlikte tür, yemekte yemek türü); birden çok çip birlikte seçilebilir ve her çip kaç kayıt olduğunu gösterir; az kullanılanlar (dil, format, mevsim, sıralama) adı içinde yazan açılır seçimdir ve mobilde "Filtreler" düğmesinin ardında durur.
- Sonuç satırı kaç kayıt kaldığını gösterir; filtre varsa "Filtreleri temizle" çıkar.

### Yemek sayfası
- `/ankara/yemek/` (`components/FoodApp.tsx`) yalnız yemek yerleri içindir: arama, semt ve "Yakınımdakiler" (tek ana eylem), yemek türü çipleri, hızlı seçimler.
- Başlığın altında "Ankara’nın en iyileri" şeridi durur: `data/ankara/listeler.json` içindeki her liste bir bağlantıdır ve rehber sayfasını açar. Filtre değildir; filtre çipleriyle karışmasın diye çip değil düz bağlantıdır.
- Açılışta "Tüm yerler" seçilidir; arama ya da konum yoksa önerilenler yine üstte durur. "Önerilenler" yalnız elle seçilmiş, adı ve adresi kaynaktan doğrulanmış yerleri gösterir. Altındaki satır hangi listeye bakıldığını söyler.
- Başlangıç noktası tektir: semt, cihaz konumu ya da haritada dokunulan yer. Biri seçilince öteki kalkar. Konum adres satırına yazılmaz.
- Harita görünümünde liste haritada görünen alanı izler.

### Harita
- Liste sayfalarında (Keşfet, Yemek, Etkinlik, Aktivite, Gezilecek, Gizli cevherler, Günübirlik, Rehber, Favoriler) sonuç satırının yanında "Liste / Harita" düğmesi durur (`components/ViewToggle.tsx`); seçim `?gorunum=harita` ile adreste kalır. Rota sayfasında harita, durakların üstündeki "Durakları haritada gör" düğmesiyle açılır; hiçbir sayfada kendiliğinden yüklenmez (ADR 0003). Hepsi aynı bileşendir (`components/PlacesMap.tsx`).
- Yer, türünün simgesi ve **adıyla** yazılır; sayı balonu yok. Yakınlaştıkça adlar tıklamadan açılır, sığmayan yer küçük nokta kalır. Uzakta yazı yoktur, yalnız noktalar.
- **Üst üste binme yasak:** simge, ad, nokta, harita düğmesi ve açık kart birbirinin üstüne gelmez; yer darsa listede önde olan yazılır (`lib/map-layout.ts`). `tests/e2e/map.spec.ts` her sayfada 375 ve 1280 px'te, yakın ve uzak görünümde ölçer.
- Seçilen yer haritanın alt kenarında küçük kartla açılır; aynı binadaki öteki yerler kartta sıralanır.
- Tür renkleri `--color-map-*` token'larıdır, yalnız haritada kullanılır.

### Gezinme
- Mobil alt menü: Keşfet, Yemek, Etkinlik, Plan, Aktiviteler. Favoriler üst çubuktaki kalptedir.
- Üst menü (`lg:` üstü): 5 ana bölüm (Yemek & Kahve, Etkinlik, Keşfet, Plan Yap, Rehber) + "Diğer" açılırı (Aktiviteler, Sinema, Rotalar, Gezilecek, Günübirlik, Gizli Cevherler) + "Öneri ↗". Mobilde gruplu "Menü" açılırı ve 5 sekmeli alt menü (`safe-area` boşluklu).
- Uzun listelerde numaralı sayfalama (`components/Pagination.tsx`, sayfa başı 12, `?s=` URL'de).

## 4. Hareket ve erişilebilirlik

- Kendiliğinden animasyon yok; yalnız kullanıcı eylemine yanıt (açılma, seçilme).
- `prefers-reduced-motion` saygı görür (`global.css`).
- Görünür klavye odağı (`:focus-visible`), WCAG 2.2 AA kontrast; açık ve koyu temada ayrı kontrol.
- Simgeler satır içi SVG, `aria-hidden="true"`; simgeli butonun `aria-label`'ı vardır.

## 5. Metin

- Kullanıcının dilinde, kısa, cümle düzeninde ("Tümünü gör", "Plan yap").
- Pazarlama cümlesi, "Sıfır Reklam · Sıfır Üyelik" türü tekrar eden rozet yok; bu bilgi alt bilgide bir kez geçer.
- Boş durum ne yapılacağını söyler ("Sonuç bulunamadı. Filtreleri temizle").
