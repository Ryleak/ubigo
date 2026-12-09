# ADR 0003 — Harita: MapLibre GL + OpenFreeMap

**Durum:** Kabul edildi (2026-12-08)

## Bağlam
Elle çizilmiş SVG şemada sokak yoktu; mekanların yeri anlaşılmıyor, semt adları üst üste biniyordu.

## Karar
- Harita MapLibre GL ile çizilir, karolar OpenFreeMap'ten gelir (ücretsiz, anahtarsız).
- Kitaplık yalnız "Harita" görünümü açılınca yüklenir.
- CSP'de `img-src` ve `connect-src` listesine yalnız `https://tiles.openfreemap.org` eklenir.

## Sonuçlar
- Harita açıldığında kullanıcının IP adresi ve baktığı bölge OpenFreeMap'e görünür.
- Harita çevrimdışı çalışmaz; liste görünümü çalışmaya devam eder.
- Dış hizmet kesilirse seçenek, Ankara PMTiles dosyasını repoda barındırmaktır.
