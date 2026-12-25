# Silah dengesi

Sayıların tamamı `shared/constants.js` içindeki `WEAPONS`'tadır; istemci ve sunucu aynı işlevleri kullanır (`rangeMult`, `zoneMult`, `hitDamage`, `reloadMs`, `timeToKill`).
Bu dosyadaki tablolar elle yazılmaz: `node tools/denge.mjs --write` ile yeniden üretilir. `npm test` içindeki `balance.test.js` hedefleri korur.

## İlkeler

- 100 can. Otomatik silahlarda gövdeye öldürme süresi, silahın kendi mesafesinde **250-420 ms**.
- Her silahın bir rolü (`ROLE`) ve iyi olduğu mesafe (`BEST: [a, b]`, silah seçiminde görünür) vardır.
- Mesafe düşüşü `RANGE_FALL: [tam, sonra, çarpan]`: `tam` metreye kadar tam hasar, `sonra` metrede `hasar × çarpan`, arası doğrusal.
- Bölge çarpanları: kafa `HEADSHOT_MULT`, göğüs `CHEST_MULT` (yalnızca AWP ve SIXER), karın 1, bacak `DAMAGE_ZONE.LEG`.
- Hasarı yalnızca sunucu hesaplar (`Room.onShoot` → `castShot().zone` → `hitDamage`).

## Kullanım değerleri

| Alan | Anlamı |
| --- | --- |
| `RECOIL {up, side, pattern, recover}` | Atış başına derece; `recover` toparlanma hızı (derece/sn) |
| `HIP_SPREAD {base, move, run, air, grow, max}` | Dürbünsüz dağılma (radyan); `grow` atış başına büyüme, `max` üst sınır |
| `ADS_SPREAD {base, move, grow, max}` | Nişan alırken dağılma |
| `SPREAD_RECOVER` | Büyüyen dağılmanın kapanma hızı (radyan/sn) |
| `ADS_MS`, `SPRINT_OUT_MS` | Nişana geçme / koşudan ateşe geçme süresi |
| `MOVE_MULT` | Silah eldeyken yürüme hızı çarpanı |
| `RELOAD_MS`, `RELOAD_EMPTY_MS` | Şarjörde mermi varken / boşken doldurma. `reloadMs(w, ammo)` doğrusunu verir |

Eski adlar (`SPREAD_BASE`, `SPREAD_MOVE`, `SPREAD_RUN`, `SPREAD_AIR`, `SPEED_MULT`, `RELOAD_TIME`, `FALLOFF`, `MIN_FALLOFF`) bunlardan türetilir.

## Bıçak

Hafif vuruş 50, ağır vuruş 75 hasar. Arkadan vuruş `BACKSTAB` çarpanıyla tek vuruşta öldürür. `LUNGE`: en fazla 3.1 m'deki, nişangâhın önündeki rakibe 110 ms'lik kısa atılma.

## Tablolar

<!-- TABLO:BAŞ -->

### Gövdeye öldürme süresi, ms (atış sayısı)

| Silah | 2 m | 5 m | 10 m | 15 m | 20 m | 30 m | 40 m | 60 m |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| INK-47 | 336 (4) | 336 (4) | 336 (4) | 336 (4) | 336 (4) | 336 (4) | 448 (5) | 448 (5) |
| STREAK-4 | 328 (5) | 328 (5) | 328 (5) | 328 (5) | 328 (5) | 328 (5) | 328 (5) | 492 (7) |
| BUZZ-5 | 280 (5) | 280 (5) | 280 (5) | 350 (6) | 420 (7) | 560 (9) | 560 (9) | 560 (9) |
| THUNDER | 376 (5) | 376 (5) | 376 (5) | 376 (5) | 376 (5) | 376 (5) | 376 (5) | 376 (5) |
| KA-CHUNK | 0 (1) | 0 (1) | 850 (2) | 2550 (4) | 4250 (6) | 4250 (6) | 4250 (6) | – |
| BAZOOKA | 0 (1) | 0 (1) | 0 (1) | 0 (1) | 0 (1) | 0 (1) | 0 (1) | 0 (1) |
| AWP | 1450 (2) | 1450 (2) | 1450 (2) | 1450 (2) | 1450 (2) | 1450 (2) | 1450 (2) | 1450 (2) |
| DRAGON | 700 (8) | 800 (9) | – | – | – | – | – | – |
| BRRR-9 | 1900 (20) | 1900 (20) | – | – | – | – | – | – |
| HAND CANNON | 520 (3) | 520 (3) | 520 (3) | 520 (3) | 520 (3) | 780 (4) | 780 (4) | 780 (4) |
| POPGUN | 520 (5) | 520 (5) | 520 (5) | 520 (5) | 520 (5) | 780 (7) | 910 (8) | 910 (8) |
| SIXER | 760 (3) | 760 (3) | 760 (3) | 760 (3) | 760 (3) | 760 (3) | 760 (3) | 1140 (4) |

### Kafaya öldürme süresi, ms (atış sayısı)

| Silah | 2 m | 5 m | 10 m | 15 m | 20 m | 30 m | 40 m | 60 m |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| INK-47 | 224 (3) | 224 (3) | 224 (3) | 224 (3) | 224 (3) | 224 (3) | 224 (3) | 224 (3) |
| STREAK-4 | 164 (3) | 164 (3) | 164 (3) | 164 (3) | 164 (3) | 164 (3) | 246 (4) | 246 (4) |
| BUZZ-5 | 210 (4) | 210 (4) | 210 (4) | 210 (4) | 280 (5) | 350 (6) | 350 (6) | 350 (6) |
| THUNDER | 188 (3) | 188 (3) | 188 (3) | 188 (3) | 188 (3) | 188 (3) | 188 (3) | 188 (3) |
| KA-CHUNK | 0 (1) | 0 (1) | 850 (2) | 1700 (3) | 3400 (5) | 3400 (5) | 3400 (5) | – |
| BAZOOKA | 0 (1) | 0 (1) | 0 (1) | 0 (1) | 0 (1) | 0 (1) | 0 (1) | 0 (1) |
| AWP | 0 (1) | 0 (1) | 0 (1) | 0 (1) | 0 (1) | 0 (1) | 0 (1) | 0 (1) |
| DRAGON | 700 (8) | 800 (9) | – | – | – | – | – | – |
| BRRR-9 | 1900 (20) | 1900 (20) | – | – | – | – | – | – |
| HAND CANNON | 0 (1) | 0 (1) | 0 (1) | 260 (2) | 260 (2) | 260 (2) | 260 (2) | 260 (2) |
| POPGUN | 260 (3) | 260 (3) | 260 (3) | 260 (3) | 260 (3) | 390 (4) | 390 (4) | 390 (4) |
| SIXER | 0 (1) | 0 (1) | 0 (1) | 0 (1) | 0 (1) | 380 (2) | 380 (2) | 380 (2) |

### Kullanım değerleri

| Silah | Rol | En iyi (m) | Hasar | Kafa | Atış/dk | Düşüş | Nişan ms | Koşu→ateş ms | Hız | Doldurma (boş) sn | Geri tepme ° |
| --- | --- | --- | ---: | ---: | ---: | --- | ---: | ---: | ---: | ---: | ---: |
| INK-47 | TAARRUZ | 12–35 | 26 | ×1.7 | 536 | 30→70 m: ×0.7 | 240 | 200 | ×0.97 | 1.9 (2.4) | 0.52 |
| STREAK-4 | TAARRUZ | 12–32 | 23 | ×1.6 | 732 | 26→62 m: ×0.7 | 220 | 180 | ×0.98 | 1.8 (2.3) | 0.36 |
| BUZZ-5 | YAKIN MESAFE | 0–12 | 22 | ×1.5 | 857 | 10→26 m: ×0.55 | 190 | 130 | ×1.06 | 1.6 (2.05) | 0.32 |
| THUNDER | BASTIRMA | 30–60 | 24 | ×1.5 | 638 | 48→90 m: ×0.8 | 390 | 310 | ×0.82 | 4.2 (5.2) | 0.44 |
| KA-CHUNK | BASKIN | 0–5 | 9×13 | ×1.3 | 71 | 4.5→16 m: ×0.15 | 230 | 190 | ×0.98 | 2.5 (2.9) | 2.6 |
| BAZOOKA | PATLAYICI | 10–40 | 130 | ×1 | 50 | patlama | 400 | 320 | ×0.8 | 3 (3) | 3 |
| AWP | KESKİN NİŞANCI | 30–150 | 90 | ×2 | 41 | 200→300 m: ×0.9 | 420 | 280 | ×0.86 | 2.6 (3.3) | 1.6 |
| DRAGON | ALAN KONTROLÜ | 0–5 | 13 | ×1 | 600 | 4.5→8 m: ×0.5 | 260 | 220 | ×0.92 | 2.6 (2.9) | 0.05 |
| BRRR-9 | ALAN KONTROLÜ | 0–6 | 5 | ×1 | 600 | 6→9 m: ×0.6 | 260 | 220 | ×0.95 | 2.6 (2.9) | 0.04 |
| HAND CANNON | YEDEK SİLAH | 0–13 | 42 | ×2.4 | 231 | 13→38 m: ×0.6 | 190 | 140 | ×1.02 | 1.7 (2.2) | 2.1 |
| POPGUN | YEDEK SİLAH | 0–14 | 24 | ×1.75 | 462 | 12→34 m: ×0.6 | 150 | 110 | ×1.05 | 1.3 (1.7) | 0.75 |
| SIXER | YEDEK SİLAH | 0–22 | 46 | ×2.2 | 158 | 22→50 m: ×0.65 | 200 | 150 | ×1.03 | 2.3 (2.6) | 1.9 |

<!-- TABLO:SON -->
