# ADR 0005 — Veri akışlarını saat başı kontrol başlatır

**Durum:** Kabul edildi (2026-12-10). ADR 0004'ün çekme kuralları geçerlidir; yalnız başlatma biçimi değişir.

## Bağlam
Depo kurulduktan sonraki ilk günde GitHub'ın zamanlayıcısı hiçbir akışı başlatmadı. Aynı hesabın öteki depolarında işler saatlerce geç başlıyor, bir kısmı hiç başlamıyor. Günde bir iki sabit saat bu yüzden güvenilir değil. Ayrıca kuyrukta bekleyen akış deponun eski haliyle çalışıp kayıtta çakışıyordu.

## Karar
- `data-tick.yml` saat başı çalışır; akışların son çalışmasına bakar, bekleme süresi dolanı başlatır. Kaynak sitelere bağlanmaz.
- Hatalı çalışmadan sonra en az 6 saat beklenir: kaynak siteler art arda istek almaz.
- Bir akış çalışırken yenisi başlatılmaz; bir seferde en çok iki akış başlar.
- Veri akışı dalın son halini alır; sonraki işleri aynı commit üstünde sürer.
- Kaydetme adımı başarısız olursa da uyarı açılır.

## Sonuçlar
- Çekme saatleri sabit değildir; etkinlikler en iyi durumda 9–10 saatte bir yenilenir.
- GitHub'ın zamanlayıcısı bu depoda hiç çalışmazsa bu çözüm de yetmez; o zaman `data-tick.yml` dışarıdan (ev sunucusu) başlatılır.
