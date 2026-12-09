## Özet

<!-- Değişikliğin amacını 1–2 cümlede açıklayın -->

## Değişiklik Türü

- [ ] Yeni mekan / gizli cevher / aktivite (`data/<sehir>/curated/places.json`)
- [ ] Hazır rota / günübirlik / düzeltme (`data/<sehir>/...`)
- [ ] Etkinlik / sinema / kaynak güncellemesi (`pipeline/src/...`)
- [ ] İçerik kaldırma talebi / düzeltme (`docs/TAKEDOWN.md`)
- [ ] Arayüz, güvenlik, test veya dokümantasyon iyileştirmesi

## İlgili Issue

- İlgili Issue: #

<!-- Öneri/bildirim Issue numarasını bağlayın (örn: Closes #142) -->

## Küratörlük & Kaynak Kontrol Listesi

- [ ] Reklam, sponsorlu tanıtım metni, kupon veya promosyon dili **içermez**; olgusal ve nesnel özet yazıldı.
- [ ] Instagram, X (Twitter), Google yorumları veya telifli incelemeler **kazınmadı / kopyalanmadı**.
- [ ] Tüm dış bağlantılar `https://` protokolündedir; kaynak/harita atfı ve gerekiyorsa `robots.txt`/ToS uyumu doğrulandı.
- [ ] Yeni veya güncellenen kayıtlarda `slug`, `neighborhood` ve `geo` (lat/lng) doğrulandı; `topluluk-onerisi` rozeti/kaynağı eklendi.
- [ ] Kişisel veri (PII), gizli anahtar (secret) veya doğrulanmamış HTML/SVG içeriği eklenmedi.

## Yerel Doğrulama

- [ ] `pnpm data:validate` geçti
- [ ] `pnpm check` (`lint`, `format:check`, `typecheck`, `test`, `build`, `perf:budget`, `security:verify`) geçti
- [ ] Arayüz değişikliği varsa `pnpm test:e2e` (açık + koyu tema WCAG 2.2 AA ve 0 CSP ihlali) geçti
