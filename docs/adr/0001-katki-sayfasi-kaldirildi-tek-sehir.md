# ADR 0001 — Katkı sayfası kaldırıldı, şimdilik yalnız Ankara

- Durum: Kabul edildi
- Tarih: 2026-12-08

## Bağlam

`/ankara/katki/` sayfası ziyaretçiye moderasyon süresi, SLA ve spam kırılımı gibi iç metrikleri gösteriyordu. Bu rakamlar gerçek bir Issue akışından değil, elle yazılmış örnek veriden (`data/ankara/community-metrics.json`) geliyordu. Sayfa mekan arayan kullanıcıya değer katmıyordu; PR ve küratörlük rehberinin yeri `CONTRIBUTING.md`'dir.

İstanbul ve İzmir yapılandırması Faz 11'den yarım kalmıştı; bu şehirlerin sayfaları yokken RSS, site haritası ve service worker onları listeliyordu.

## Karar

1. `/ankara/katki/` sayfası, menü ve alt bilgi bağlantısı, OG görseli, site haritası ve SW önbellek kaydı kaldırıldı.
2. Öneri ve hata bildirimi alt bilgideki ve mekan sayfalarındaki doğrudan GitHub Issue Form bağlantılarıyla sürer.
3. `community-metrics.json` boş başlangıç durumuna çekildi; yalnız gerçek kayıt içerir ve sitede yayınlanmaz. `pnpm community:triage` ve `pnpm community:metrics` yönetici aracı olarak kalır.
4. `data/cities.json` içinde İstanbul ve İzmir `enabled: false`. Şehir seçici yalnız birden çok açık şehir varsa görünür. Faz 11'de bu bayrak açılarak geri gelir.

## Sonuç

Sitede kullanıcıdan gelen hiçbir metin, yönetici onaylı bir PR olmadan görünmez.
