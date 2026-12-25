# Mimari

## Genel bakış
```
 Tarayıcı (client)                         Node.js (server)
 ┌──────────────────────────┐   Socket.IO   ┌──────────────────────────┐
 │ Menu / Lobby (DOM)       │ ◄───────────► │ RoomManager              │
 │ Game                     │   websocket   │  └─ Room (oda başına)     │
 │  ├─ LocalPlayer (Rapier) │               │      ├─ Player            │
 │  ├─ RemotePlayer (interp)│               │      ├─ 20 Hz tick        │
 │  ├─ Weapon (viewmodel)   │               │      └─ HitScan           │
 │  ├─ Effects              │               └──────────────────────────┘
 │  └─ HUD (DOM)            │                         ▲
 │ Renderer (Three.js)      │                         │
 └──────────────────────────┘                         │
              ▲            shared/ (constants, protocol, map)
              └───────────────────────────────────────┘
```

## Kim neye karar verir?
| Konu | Karar veren |
|---|---|
| Kendi hareketin | İstemci hesaplar; sunucu hız/sınır kontrolü yapar, şüpheliyse `correction` ile geri çeker |
| Atış yönü | İstemci gönderir |
| İsabet, hasar, ölüm, skor | **Sunucu** |
| Mühimmat, reload süresi, ateş hızı | **Sunucu** (istemci sadece tahmin eder) |
| Doğma yeri ve zamanı | **Sunucu** |
| Maç süresi ve bitişi | **Sunucu** |

## Akıcılık teknikleri
- **Client prediction:** Yerel oyuncu Rapier ile anında hareket eder, sunucuyu beklemez.
- **Interpolation:** Diğer oyuncular `INTERP_DELAY` (100 ms) geriden, iki snapshot arasında yumuşatılarak gösterilir.
- **Lag compensation:** Sunucu her oyuncunun son 1 saniyelik pozisyon geçmişini tutar. Atış gelince hedefleri `şimdi − (ping + 100 ms)` anına geri sarar ve ışını orada test eder. Böylece ekranda vurduğun yere isabet edersin.

## Grafik

Hedef: elle boyanmış, yumuşak bir çizgi film. Her şey açılışta canvas ve kodla üretilir; harici model, resim ya da ses dosyası yoktur.

- **Boyalı dokular** (`fx/Textures.js`): her yüzey (tuğla, sıva, ahşap, taş, asfalt, buz...) canvas'a fırça ve mürekkeple boyanır, tek bir `sampler2DArray` içinde katman olur. Böylece bütün harita tek materyalle çizilir.
- **Toon materyali** (`fx/Toon.js`): `MeshToonMaterial` üstüne kurulu; yumuşak iki tonlu gölge, dünya koordinatından doku, titrek kenar mürekkebi, köşe aşınması. Seçenekler `#define` ile açılır (`SK_MAP` harita, `SK_PARTS` birleştirilmiş model, `SK_VIEW` eldeki silah).
- **Kontur:** birleştirilmiş modelin hafif şişirilmiş arka yüzü ("inverted hull"), kalınlığı titrek; haritada kutu kenarları shader'da çizilir.
- **Işık hacmi** (`world/LightVolume.js`): harita yüklenirken köşe karartması ve lamba / neon ışığı küçük bir 3B dokuya hesaplanır. Gölge haritası da bir kez çizilir.
- **Yüzey tarifleri ve hava** (`world/materials.js`): haritanın palet adları (`wall`, `crate`, `palm`...) doku, renk ve biçime çevrilir (kutu, yuvarlak, silindir, kaya, yaprak kümesi, araba); `MOODS` güneş, sis ve gökyüzünü seçer. **Çarpışma kutuları değişmez**, yalnızca görünen biçim değişir.
- **Süsler** (`world/Dressing.js`, resimleri `world/decalArt.js`): duvar resimleri, sarmaşık, buz sarkıtı, rögar, ayak izi... Haritanın süsleri tek dokuda ve tek çizimdedir, yerleri harita kimliğinden türediği için herkes aynısını görür.
- **Karakterler** (`player/character/`) ve **silahlar** (`player/weapon/`): kodla kurulan, tek geometriye birleştirilen modeller; karakter gövdesi 2 çizimdir. Hareketler kodla canlandırılır (`Animator.js`, `weapon/anim.js`).
- **Biçim kuralları** (`world/Shapes.js`): harita dosyalarında kutu olarak duran eşyalar (koltuk, konteyner, şezlong, otomat...) çarpışması değişmeden elle kurulmuş modellerle çizilir. `world/Clutter.js` ortalığa çarpışmasız ufak eşyalar serpiştirir, `world/Robots.js` ve `world/Train.js` hareketli olanları kurar.
- **Kamuflaj** (`fx/Camo.js`): her desen kodla boyanmış tekrar eden bir karodur; silahın parlaklığını, ışımasını ve kaymasını da değiştirir.
- **Son öldürme tekrarı** (`FinalCam.js`): ağdan ek kayıt istemez; son birkaç saniyenin konum, atış ve ölüm mesajları saklanır, maç bitince aynı karakter modelleri bu kayıttan sürülür.
- **Isınma** (`fx/Warmup.js`): bütün shader'lar yükleme ekranında gerçek canvas'a bir kez çizilir; maç sırasında derleme takılması olmaz.
- **Kalite** (`core/Renderer.js`): `otomatik` ayar kare süresine göre çözünürlüğü yükseltir / düşürür.
- Silah ayrı bir sahnede, derinlik temizlenerek çizilir (duvara girmez).
- Sesler WebAudio ile anlık üretilir (`core/Audio.js`).

## Dosyalar

| Dosya | Görev |
|---|---|
| `shared/constants.js` | Tüm denge değerleri |
| `shared/protocol.js` | Mesaj isimleri |
| `shared/map.js`, `maps.js`, `funmaps.js`, `office.js`, `toyroom.js`, `neoist.js`, `archery.js`, `tunnel.js` | Haritalar: kutular, doğuş noktaları, pedler |
| `shared/collision.js` | Oyuncuların birbirini itmesi (istemci ve sunucu aynı kod) |
| `shared/looks.js`, `shared/ranks.js` | Görünüm (cinsiyet, renkler) · XP, seviye, rütbe |
| `server/src/RoomManager.js` | Oda oluşturma/katılma, olay yönlendirme, hız sınırı |
| `server/src/Room.js` | Lobi, maç durumu, girdi doğrulama, hasar, skor, snapshot |
| `server/src/Movement.js` | Hareket denetimi: hız, duvar, havada kalma, zıplama pedi uçuşları |
| `server/src/Streaks.js`, `Duck.js` | Öldürme serisi ödülleri · altın ördek |
| `server/src/StatsStore.js` | Nick bazlı istatistik ve sıralama (dosyaya yazar) |
| `server/src/HitScan.js` | Işın-kutu / ışın-küre testleri |
| `server/src/Bot.js` | Botlar: yol bulma, nişan, davranış |
| `client/src/main.js` | Açılış (font ve fizik birlikte yüklenir, harita kurulur, boya programları topluca derlenir), ana döngü |
| `client/src/Game.js` | Maç içi istemci mantığı ve ağ olayları |
| `client/src/FinalCam.js` | Son öldürme tekrarı ve kazananların dansı |
| `client/src/ui/Menu.js`, `ui/menu.css` | Menüler, lobi, silah seçimi |
| `client/src/ui/HUD.js`, `ui/hud.css` | Can, mühimmat, skor, süre, kill feed, skor tablosu |
| `client/src/ui/Commands.js`, `Chat.js`, `Leaderboard.js` | Sohbet komutları, sohbet, sıralama ekranı |
| `client/src/world/MapBuilder.js` | Haritayı görsel + fizik olarak kurar |
| `client/src/world/Shapes.js`, `Robots.js`, `Train.js`, `Motion.js` | Elle kurulmuş eşya biçimleri · mech, robot, drone, uçan araba, taret, otomat, hack terminali · oyuncak tren · dönen yel değirmeni, su çarkı ve kamp ateşi |
| `client/src/world/Scenery.js`, `Foliage.js`, `Dressing.js`, `Clutter.js` | Gökyüzü ve ufuk · otlar · boyalı süsler · ufak eşyalar |
| `client/src/player/LocalPlayer.js`, `CameraFeel.js` | Kendi hareketin (kayma, tırmanma, kanca) · kamera sallanması ve tepmesi |
| `client/src/player/RemotePlayer.js`, `character/*` | Diğer oyuncular ve karakter modelleri |
| `client/src/player/Weapon.js`, `weapon/*` | Eldeki silah: model, eller, şarjör ve çekme canlandırmaları |
| `client/src/fx/*` | Doku ve materyaller, efektler, yörünge önizlemesi, ok halkası |
| `tools/harita-denetim.mjs` | Haritaları otomatik denetler |
