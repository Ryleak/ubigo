# Ubigo

**Ankara'da bugün ne yapsak?** sorusuna tek yerden cevap.

Nerede kahvaltı yapılır, date için nereye gidilir, yakında ne yenir, bu hafta sonu hangi etkinlik var, akşam hangi sinemada ne oynuyor... Bunlar için beş ayrı siteye bakmak yerine tek sayfa.

**Site:** https://ryleak.github.io/ubigo/

![Ubigo ana sayfa](docs/img/ana-sayfa.png)

## Neler var

- **Keşfet:** Ankara'nın her semtinden 5.000'den fazla mekân. Konuma göre yakındakiler, şu an açık olanlar, fiyat, kategori ve ruh haline göre filtre. Liste ya da harita.
- **Etkinlik:** Tiyatro, opera ve bale, CSO, konser, sergi, dans gecesi. Gün gün takvim, hava durumu, takvime ekleme, bilet bağlantısı.
- **Sinema:** Vizyondaki filmler ve Ankara salonlarının seansları. Gün seç, saate tıkla, bilete git.
- **Plan Yap:** Kiminle, ne zaman, bütçe ve semt seç; kahvaltıdan gece dansa kadar tam gün ya da hafta sonu planı çıkar. Planı linkle paylaş, arkadaşlarınla oyla.
- **Rotalar, Gezilecek Yerler, Günübirlik, Gizli Cevherler:** Hazır yürüyüş rotaları, şehir dışı kaçamaklar ve kamp yerleri, az bilinen mekânlar.
- **Favoriler:** Üyelik yok; favoriler yalnız senin tarayıcında durur.

Reklam yok, üyelik yok, giriş yok. Telefonda uygulama gibi kurulabilir ve çevrimdışı da açılır.

<img src="docs/img/plan-mobil.png" alt="Plan Yap mobil görünüm" width="300" />

## Veri nereden geliyor

Sunucu ve veritabanı yok. Veriler depodaki JSON dosyalarında durur ve GitHub Actions ile her gün kendiliğinden güncellenir:

- Mekânlar: OpenStreetMap ve elle derlenmiş listeler
- Etkinlikler: resmi kurum ve bilet sitelerinin herkese açık sayfaları
- Sinema: TMDB ve salonların kendi seans sayfaları
- Hava durumu: MET Norway (CC BY 4.0)

Yalnız olgusal bilgi alınır (ad, tarih, saat, yer, bilet bağlantısı). Yorum, açıklama metni ya da görsel kopyalanmaz. Kaynak listesi ve kuralları: [docs/SOURCES.md](docs/SOURCES.md). Kaldırma talebi: [docs/TAKEDOWN.md](docs/TAKEDOWN.md).

## Teknoloji

Astro, Preact, Tailwind CSS, Zod, TypeScript. Harita MapLibre GL ve OpenFreeMap. Testler Vitest ve Playwright. Yayın GitHub Pages.

Her sayfa sıkı CSP ile çalışır. Dışarıdan gelen her veri doğrulanıp temizlenir. CI'da erişilebilirlik (WCAG 2.2 AA), performans bütçesi ve güvenlik taramaları var.

## Yerelde çalıştırma

Node 22 ve pnpm gerekir.

```bash
pnpm install
pnpm dev          # http://localhost:4321
pnpm check        # lint, tür denetimi, testler, derleme ve güvenlik kapıları
```

Veriyi yeniden toplamak için `pnpm pipeline:places`, `pnpm pipeline:events`, `pnpm pipeline:cinema`.

## Katkı

Eksik mekân, yanlış bilgi ya da etkinlik önerisi için sitedeki **Öneri** butonunu kullan. Kod katkısı için [CONTRIBUTING.md](CONTRIBUTING.md).

Şimdilik yalnız Ankara var. Yapı şehir bazlı kuruldu; başka bir şehre uyarlamak isteyen olursa yolu açık.

## Lisans

[MIT](LICENSE)
