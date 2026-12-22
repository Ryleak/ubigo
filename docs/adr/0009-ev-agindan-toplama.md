# ADR 0009 — Bulut sunucularını geri çeviren kaynaklar ev ağından okunur

**Durum:** Önerildi (2026-12-19)

## Bağlam
CSO Ada, ABB Kültür Sanat, Bubilet, IF Performance, Dansara, Institut français, Cinemapink ve Biletiva GitHub'ın bulut sunucularından okunamıyor: kimisi 403 dönüyor, kimisi bağlantıyı düşürüyor. Aynı istemci, aynı açık kimlikle (`UbigoBot`) ev ağından 19 Aralık 2026'da yedisini de okudu. Yedisinin de robots.txt'si okuduğumuz sayfaları yasaklamıyor. Eski hata iletisi ("robots.txt tarafından engellendi") yanlıştı; istemci robots.txt'ye gelen 403'ü yasak sayıyordu.

## Karar
- Bu kaynaklar `network: 'home'` ile işaretlenir. GitHub akışı onlara hiç istek atmaz; evdeki bir bilgisayar (Windows: `kur.ps1`/`topla.ps1`, macOS: `kur.sh`/`topla.sh`) günde üç kez okur (`scripts/ev/`), doğrular, ana dala yazar; site kendiliğinden yayına girer.
- Kimlik gizlenmez: tarayıcı taklidi, vekil sunucu (proxy) ya da adres değiştirme, CAPTCHA aşma ve sertifika denetimini kapatma yoktur.
- Site ev ağından da geri çevirirse ya da robots.txt yasaklarsa o kaynak okunmaz; bağlantı ve elle kürasyon kalır.
- Ev sunucusunda kendi barındırılan GitHub çalıştırıcısı (self-hosted runner) kullanılmaz: depo herkese açık, dışarıdan gelen bir PR o makinede kod çalıştırabilir.

- CSO Ada ve Cinemapink sertifika zincirinin ara halkasını göndermiyor (22 Aralık 2026). Eksik halkalar `pipeline/certs/ara-sertifikalar.pem` dosyasından tamamlanır; hepsi Node'un zaten güvendiği köklere bağlanır (testle doğrulanır), denetim açık kalır. İlk süre sonu Eylül 2028.

## Sonuçlar
- Ev sunucusu kapalı kalırsa bu sekiz kaynak eskir; sağlık denetimi bunu "Bayat kaynak" diye bildirir, sitenin geri kalanı etkilenmez.
- Ev sunucusunun depoya yazma anahtarı olur. macOS'ta anahtar yalnız bu depoya tanımlı olmalıdır (deploy key); Windows'ta PC sahibinin GitHub girişi kullanılır ve Windows kimlik kasasında durur.
- Aynı anda tek bilgisayarda kurulu olmalıdır; ikisi birden kurulursa siteler gereksiz yere iki kat istek alır.
- Büyülü Fener bu çözümün dışındadır: site 17 Aralık 2026'dan beri geçersiz sertifika sunuyor. O sürede iki salonun seansı izinli biletinial sayfalarından gelir (`backup`); site düzelince kendiliğinden yine asıl kaynaktan okunur.
