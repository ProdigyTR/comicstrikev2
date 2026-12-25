# COMIC STRIKE WEB

Tarayıcıda oynanan, elle çizilmiş çizgi film görünümlü multiplayer FPS. Takım Savaşı, Bayrak Kap, Herkes Tek, Ölüm Yarışı ve Silah Yarışı modları; 10 harita, 22 silah ve bomba, öldürme serisi ödülleri, kalıcı istatistik ve sıralama, sohbet komutları, pratik botları, oda kodu ile lobi, sunucu doğrulamalı hasar ve skor.

![Şehir Arenası](docs/images/sehir-arenasi.jpg)

## Oyna

https://comicstrikev2.onrender.com/

Linke tıkla, tarayıcıdan oyuna gir. Kurulum gerekmez.

Sunucu bir süre kullanılmazsa uyku moduna geçebilir. İlk açılışta sayfa yüklenirken biraz bekleyebilirsin (yaklaşık 30-50 saniye).

Sunucunun ayakta olup olmadığını şuradan görebilirsin: https://comicstrikev2.onrender.com/api/health

## Ekran görüntüleri

| | |
| :---: | :---: |
| ![Ana menü](docs/images/menu.jpg) | ![Lobi](docs/images/lobi.jpg) |
| **Ana menü:** isim, karakter, açık odalar | **Lobi:** takımlar, mod, harita, maç sonu sınırları, botlar |
| ![Silah seçimi](docs/images/silah-secimi.jpg) | ![Havuz Partisi](docs/images/havuz-partisi.jpg) |
| **Silah seçimi:** dönen 3B önizleme ve değerler | **Havuz Partisi** |
| ![Sıfır Yerçekimi: cam koridor](docs/images/sifir-yercekimi-cam-koridor.jpg) | ![Sıfır Yerçekimi: reaktör](docs/images/sifir-yercekimi-reaktor.jpg) |
| **Sıfır Yerçekimi:** cam koridor | **Sıfır Yerçekimi:** B bölgesi, reaktör odası |
| ![Dev Oda](docs/images/dev-oda.jpg) | ![NEO-İST Fabrika](docs/images/neo-ist-fabrika.jpg) |
| **Dev Oda:** oyuncakların arasında çatışma | **NEO-İST Fabrika:** robot fabrikasının kapısı, hologram pano |
| ![NEO-İST Fabrika: içerisi](docs/images/neo-ist-fabrika-ici.jpg) | ![NEO-İST Fabrika: üretim hatası](docs/images/neo-ist-alarm.jpg) |
| **NEO-İST Fabrika:** yürüyen bantlar, robot kollar, uyuyan dev mech, portallar ve taret | **NEO-İST Fabrika:** üretim hatası alarmı, fabrikadan çıkan robotlar ve lazer kapı |
| ![NEO-İST Fabrika: çatılar](docs/images/neo-ist-cati.jpg) | ![NEO-İST Fabrika: gece](docs/images/neo-ist-gece.jpg) |
| **NEO-İST Fabrika:** kule çatısından cam köprü ve neon şehir | **NEO-İST Fabrika:** gece çökünce yanan sokak lambaları |
| ![Okçular Vadisi](docs/images/okcu-vadisi.jpg) | ![Sıfır Yerçekimi: mekik](docs/images/sifir-yercekimi-mekik.jpg) |
| **Okçular Vadisi:** ok ve yay, dönen yel değirmeni | **Sıfır Yerçekimi:** hangardaki mekik |

## Öne çıkanlar

- **Elle çizilmiş çizgi film görünümü:** 30'dan fazla boyalı yüzey dokusu (tuğla, sıva, ahşap, taş, buz, kum...), titrek mürekkep konturları, yumuşak gölgeler, köşe karartması ve lamba ışığı, boyalı gökyüzü ve bulutlar, rüzgârda sallanan otlar, duvar resimleri, sarmaşıklar, buz sarkıtları, ayak izleri. Hepsi kodla çizilir: harici model, resim ya da ses dosyası yoktur.
- **5 oyun modu:** Takım Savaşı, Bayrak Kap, Herkes Tek, Ölüm Yarışı, Silah Yarışı.
- **10 harita:** şehirden uzay istasyonuna, havuz partisinden dev bir çocuk odasına ve neon bir robot fabrikasına.
- **Akıcı hareket:** koşarken çömelince **kayma**, zıplarken kenara **tırmanma**, kanca, zıplama pedleri. Karakterler birbirinin içinden geçemez.
- **Vuruş hissi:** isabet ve öldürme işareti, hasar yönü, geri tepme deseni, nişan alırken gerçek gez ve arpacık, iki aşamalı şarjör değiştirme (dolu / boş şarjör), hızlı bıçak (V) ve hızlı bomba (G).
- **Öldürme serisi ödülleri (X):** 3 seride radar, 5 seride cephane, 7 seride hava desteği.
- **Altın ördek:** haritanın en sakin köşesinde ışık sütunuyla çıkar; kapan canını, mermisini ve bombalarını doldurur, üstüne bir seri ödülü kazanır.
- **Son öldürme tekrarı:** maçın son vuruşu ağır çekimde, vuranın omzunun üstünden yeniden oynatılır; ardından kazananlar dans eder.
- **Silah kamuflajları:** ormandan kaplana, lavdan galaksiye 15 desen; silah ekranından ya da `/kamo lav` yazarak, herkes görür.
- **Kız / erkek karakterler:** 4 karakterin iki hâli, kıyafet, saç ve ten rengi; menüden ya da `/kız`, `/erkek`, `/renk mavi` yazarak.
- **İstatistik ve sıralama:** her nick'in öldürme, ölüm, isabet, kafa, seri, en uzun atış, silah ve rütbe kaydı kalıcıdır; `/rank` ve `/top`.
- **NEO-İST Fabrika (bilim kurgu):** iki katlı neon mahalle; yürüyen bantlar, inen robot kollar, maçın son dakikasında uyanan dev mech, asansörler, kargo drone'ları, çatılar arası uçan arabalar, çatıya ışınlayan portallar, lazer kapılar, hacklenebilir taret ve hologram panolar, bombayla kırılan cam köprüler, can kutusu düşüren otomatlar ve ışıkları söndüren EMP. Maç ilerledikçe gece çöker; arada bir **üretim hatası alarmı** çalar ve fabrikadan herkese ateş eden robotlar çıkar (vurulunca mermi kutusu düşürürler).
- **Pratik botları:** sunucuda çalışır, yol bulur, ateş eder, bomba atar, zıplama pedi kullanır, Bayrak Kap'ta saldırır ve savunur.
- **Sunucu doğrulamalı:** hasar, ölüm, skor ve atışlar sunucuda hesaplanır (gecikme telafisiyle).

## Gereksinimler

- Node.js 20 veya üstü (`node -v`)
- Chrome / Edge / Opera

## Hızlı başlangıç (PowerShell, proje klasöründe)

```powershell
npm install
npm run dev
```

Tarayıcıda **http://localhost:5173** aç → isim yaz → **CREATE ROOM** → **START MATCH** → **CLICK TO FIGHT**.

### Odalar

Ana menünün yanında **AÇIK ODALAR** listesi var: aktif odalar (mod, harita, oyuncu sayısı, lobide / maçta) görünür, tıklayınca girilir. 🔒 olan odalar şifrelidir, girerken şifre sorulur. **PLAY** seni uygun bir açık odaya yerleştirir.

**CREATE ROOM** ile oda kurarken **herkese açık** ya da **şifreli** seçilir; **takım ateşi** (takım arkadaşını da vurabilme, arkadaş öldürmek −3 puan) açılıp kapatılabilir. Host lobide modu, haritayı, maç sonu sınırlarını ve takım ateşini seçer; botları **sürükleyip** diğer takıma bırakabilir.

**Maçı baştan başlatma:** host maç sırasında Esc menüsündeki **↺ MAÇI BAŞTAN BAŞLAT** ile oylama açar (sonradan gelenler puanda geride kalmasın diye). Herkesin ekranına oylama çıkar; **F1 = EVET, F2 = HAYIR** (menüdeyken düğmelerle de oy verilir). Oyuncuların (botlar hariç) yarısından fazlası EVET derse puanlar sıfırlanır ve herkes yeniden doğar. 20 saniyede çoğunluk çıkmazsa oylama reddedilir; reddedilen oylama 45 saniye geçmeden yeniden açılamaz.

### Tek başına pratik (botlarla)

Lobide host olarak **+ BOT EKLE** düğmesine bas; her basışta az kalabalık takıma bir bot eklenir (en fazla 8 oyuncu). **DOLDUR** boş yerlerin hepsine tek tıkla bot koyar. **− BOT ÇIKAR** ile çıkarırsın.
Botlar sunucuda çalışır: haritada yol bulur (A\*), gördüğü rakibe ateş eder; Bayrak Kap modunda bir kısmı saldırır, bir kısmı üssü korur. Her bot rastgele silahlarla gelir, silahına göre mesafe ayarlar (pompalıyla yaklaşır, AWP ile uzak durur), arada bomba ya da sahte kopya atar, zıplama pediyle yukarı çıkıp çatıdan aşağı atlayabilir.

Eski yöntem (ayrı süreçte basit test botları) hâlâ çalışır: `npm run bots -- ODAKODU 3`

### Aynı ağdaki arkadaşlarla oynamak

```powershell
npm run build
npm start
```

Sen **http://localhost:3000**, arkadaşların **http://BILGISAYAR_IP:3000** adresini açar (`ipconfig` → IPv4). Windows Güvenlik Duvarı izin isterse “Özel ağlar”a izin ver.

İnternet üzerinden yayınlamak için: [docs/DEPLOY.md](docs/DEPLOY.md)

## Komutlar

| Komut                                | Ne yapar                                                           |
| ------------------------------------ | ------------------------------------------------------------------ |
| `npm install`                        | Tüm paketleri kurar                                                |
| `npm run dev`                        | Geliştirme: sunucu (3000) + Vite (5173), dosya değişince yenilenir |
| `npm run build`                      | İstemciyi `client/dist` içine derler                               |
| `npm start`                          | Production: oyun ve sunucu tek adreste (3000)                      |
| `npm run bots -- KOD [sayı] [adres]` | Test botları                                                       |
| `npm test` | Oyun kuralları testleri |
| `node tools/harita-denetim.mjs` | Bütün haritalarda sıkışma, üst üste binen yüz, ulaşılmaz yer denetimi |
| `node tools/denge.mjs --write` | docs/BALANCE.md tablolarını yeniden üretir |

## Kontroller

| Tuş | Eylem |
| --- | --- |
| WASD | Hareket |
| Fare | Bakış |
| Shift | Hızlı koş (stamina harcar) |
| Space | Zıpla · havadayken basılı tut: bel ve göğüs hizasındaki kenara **tırman** |
| Ctrl / C | Çömel · **koşarken: kay** (alçak deliklerin, yatak ve kanepe altının içinden geçilir) |
| Sol tık | Ateş · bombada basılı tut (ne kadar uzun, o kadar uzağa), bırakınca atar |
| Sağ tık | Nişan al · AWP dürbünü (tekerle 2 seviye; ayarlardan basılı tut / aç-kapa) · bıçakta ağır saldırı |
| 1 / 2 / 3 / 4 | Ana silah / tabanca / bıçak / bomba |
| Q · fare tekeri | Son iki silah arasında hızlı geçiş · silah değiştir |
| R | Şarjör değiştir (şarjörde mermi varken daha kısa) |
| V | **Hızlı bıçak:** elindeki silahı bırakmadan savur |
| G | **Hızlı bomba:** basılı tut, bırakınca atar, silahına döner |
| X | **Seri ödülünü kullan** (radar, cephane, hava desteği) |
| H | Silahını incele |
| B | Silah seçimi (ana silah + tabanca + bomba) |
| F | Kanca: baktığın yüzeye at (en fazla 28 m, 5 sn'de bir); tekrar F ya da Space bırakır |
| T | Karakterine özel sticker'ı duvara yapıştır |
| E / orta tık | Takıma işaret ("BURADA!", rakibe bakıyorsan "DÜŞMAN!") |
| Tab | Skor tablosu (öldürme / asist / ölüm / puan) |
| Enter · Y · / | Sohbet (herkese) · takım sohbeti · komut yaz |
| F1 / F2 | Baştan başlatma oylamasında EVET / HAYIR |
| Esc | Menü (duraklat) |

**Ayarlar:** fare ve nişan hassasiyeti, görüş açısı (FOV), ses, silahın tutulduğu el (sağ / sol), dürbün tuşu, grafik kalitesi (otomatik / düşük / orta / yüksek; otomatik olan kare hızına göre çözünürlüğü ayarlar) ve oyuna tıklayınca otomatik tam ekran.

### Sohbet komutları

Enter'a (ya da doğrudan `/` tuşuna) basıp yaz; yazarken öneriler çıkar, Tab tamamlar. Türkçe ve İngilizce adları çalışır, Türkçe harf şart değildir (`/kiz` olur).

| Komut | Ne yapar |
| --- | --- |
| `/kız` · `/erkek` · `/cinsiyet kız` | Karakterini kız / erkek yapar (maç sırasında da) |
| `/renk <ad veya #kod>` | Kıyafet rengi: `/renk mavi`, `/renk #ff8800`, takım rengine dönmek için `/renk takım`. Gövdenin takım rengi kalır, rakibi hep tanırsın |
| `/saç <ad veya #kod>` · `/ten 1-6` | Saç ve ten rengi |
| `/karakter <isim>` | MAX, ZIGGY, ROXY ya da BONES |
| `/kamo <ad>` | Silah kamuflajı: `/kamo kaplan`, düz boyaya dönmek için `/kamo yok`; adsız yazınca liste çıkar |
| `/rank [nick]` | İstatistik kartın (ya da başkasının) |
| `/top [sıralama]` | Sıralama tablosu: seviye, öldürme, kd, kafa, isabet, galibiyet, seri, mesafe |
| `/selam` · `/dans` | El salla · dans et (herkes görür) |
| `/zar` · `/me <eylem>` | 1-100 zar at · eylem yaz |
| `/isim <yeni>` | İsmini değiştir (maç dışında) |
| `/fov` · `/hassasiyet` · `/ping` | Görüş açısı · fare hassasiyeti · gecikme |
| `/intihar` · `/temizle` · `/yardım` | Yeniden doğ (ölüm sayılır) · sohbeti temizle · bütün komutlar |

## Oyun modları

| Mod | Nasıl kazanılır |
| --- | --- |
| **Takım Savaşı** (varsayılan) | Takım puanı seçilen bitiş puanına (varsayılan 100) ilk ulaşan takım kazanır. Öldürme +3, asist +1, ölüm −1. |
| **Bayrak Kap** | Rakip bayrağını kendi üssündeki halkaya getir; seçilen sayıda (varsayılan 3) bayrak getiren kazanır. Taşıyan ölürse bayrak düşer, sahibi dokunursa üsse döner (20 sn sonra kendiliğinden döner). |
| **Herkes Tek** (FFA) | Takım yok, herkes herkese rakip; oyuncu puanı bitiş puanına ilk ulaşan kazanır. Her öldürmede **+25 can** (100'ü geçmez) ve öldürdüğün silaha **+1 şarjör**. Şarjör hiç tamamen bitmez. |
| **Ölüm Yarışı** | Seçilen öldürme sayısına (varsayılan 30, 10–100 arası) ilk ulaşan takım kazanır. Sadece rakip öldürmek sayılır; takım arkadaşını öldürmek takımdan 1 öldürme düşer. |
| **Silah Yarışı** | Takım yok. Herkes aynı silahla başlar; o silahla her öldürmede sıradaki silaha geçilir (12 seviye: INK-47 → STREAK-4 → BUZZ-5 → THUNDER → KA-CHUNK → BAZOOKA → AWP → DRAGON → SIXER → HAND CANNON → POPGUN → bıçak). Son seviyede bıçakla öldüren kazanır. Bıçakla vurulan **bir seviye geri düşer**. Silah seçimi yoktur, yedek mermi bitmez. Süre dolarsa en yüksek seviyedeki kazanır. |

Lobide host maç sonu sınırını (puan / bayrak / öldürme sayısı) ve **süreyi** (varsayılan 8 dk) seçer; hangisine önce ulaşılırsa maç biter (Silah Yarışı'nda puan sınırı yerine 12 seviye vardır).

## Haritalar

| Harita | Modlar | Öne çıkanlar |
| --- | --- | --- |
| **ŞEHİR ARENASI** | Hepsi | Evler, ara sokaklar, çatılar, yer altı tünelleri |
| **HAVUZ PARTİSİ** | Hepsi | Ortada havuz (suda kalan saniyede 3 can kaybeder), kaydırak kuleleri, çit labirenti, havuz evlerinin çatıları |
| **BUZ ARENASI** | Hepsi | Kaygan buz zemin, igluler, tüneller |
| **HURDALIK** | Hepsi | En büyük klasik harita: yüksek platform ve köprüler, depo, iskele, konteyner sahası, boru rafı, iki katlı ofis, basamaklı hurda tepesi |
| **NİŞANCI DÜELLOSU** | Hepsi | **Sadece AWP**, uzun menzil: doğuş noktalarını koruyan taş siper duvarları, kum torbası hatları, çatılı kuleler, çatısına çıkılan yıkık ev, basamaklı tepe |
| **SIFIR YERÇEKİMİ** | Hepsi | Düşük yerçekimli uzay istasyonu (zıplama ~2 kat yüksek). **A:** kontrol merkezi, **B:** reaktör odası (reaktörün etrafında halka iskele), **orta:** kurşun geçirmez cam koridor; yaşam modülü, laboratuvar, itme pedleri |
| **OFİS** | Hepsi | Gerçek bir ofisten esinli: iki takımın açık ofis salonu (masa adaları, bölme panolar, tuğla duvar ve perdeli pencereler, arkada arşiv odası ve cam toplantı odalı asma kat). İki salonun arasındaki geçidin iki yanında cam duvarlı toplantı odaları. Salon kapıları uzun koridora açılır; karşıda tek kapılı ortak mutfak (tezgâh, langırt, masa tenisi, PS5 bağlı TV ve kanepeler). Mutfaktan gri tenteli verandaya ve binayı çevreleyen beton bahçeye çıkılır; koridor binadan dışarı uzayıp danışmalı geniş giriş holüne ulaşır (tek giriş kapısı, holde boydan boya turnike), kapının önünde, binanın doğusu boyunca tek sıra park edilmiş arabalar ve ağaç sırasıyla geniş beton otopark; dış yolların hepsi beton. Ofis duvarlarında kırılabilir cam pencereler (mermi ve patlamayla kırılır), mutfağın ucundaki dış merdivenle çıkılan klima üniteli çatı; maç ilerledikçe gece çöker, ara ara elektrik kesilir (lambalar ve monitörler söner, acil durum ışıkları yanar); koridorun kapalı ucunda kahve ve yiyecek otomatı |
| **OKÇULAR VADİSİ** | Silah Yarışı hariç hepsi | **Sadece YAY + bıçak, bomba yok.** Sonbaharda ortaçağ vadisi: her takımın üssünde arkadan merdivenle çıkılan iki taş kule (tepedeki siper bel hizasında, 1 m: kuleden dibe yakın yerler de görünür), kuleler arasında mazgallı sur, çadırlı okçu kampı, nişan tahtaları; ortada tepecikler, yıkık kemer, ahşap gözcü iskelesi, devrik araba ve sonbahar ağaçları; vadiyi kesen sığ dere (içinde az az can kaybedilir) ve üç köprü |
| **DEV ODA** | Sadece Herkes Tek ve Silah Yarışı | Minicik oyuncular dev bir çocuk odasında: masa, iki katlı kitaplık, altına saklanılan yatak ve kanepe, oyuncak kale, karton kutu kalesi, **hareket eden oyuncak tren**, trambolinler |

**Oyuncak tren:** dev masanın altındaki düz rayda iki durak arasında gidip gelir, uçlarda 5 sn bekler. Yan kapılardan vagona binilir; tren seni taşır. Ayakta pencereden görüp ateş edebilirsin (vurulabilirsin de), çömelince duvarın arkasında tamamen saklanırsın. Mayın ve sahte kopya trenin üstünde durmaz.

Sadece AWP olan haritalarda ve Okçular Vadisi'nde maç başında silah seçme ekranı açılmaz. Takımlı bir moddayken Dev Oda seçilince mod kendiliğinden Herkes Tek olur.

- **Zıplama pedleri / trambolinler** (yeşil oklu diskler): üstüne basınca seni çatılara, platformlara, rafa ya da yatağa fırlatır; pedden inişte düşme hasarı yok.
- **Eğilerek geçilen yerler:** tır dorsesinin altı, çit kemerleri, kale duvarındaki gizli delik, boru rafı, havada duran konteyner, havalandırma deliği, yatak ve kanepe altı… Ayakta geçilmez, **Ctrl / C** ile çömelince geçilir.
- **Yer altı tünelleri** (`shared/tunnel.js`): sarı korkuluklu merdivenle inilir, aydınlatmalı koridordan karşı tarafa geçilir. Şehir: köşe evi ↔ köşe evi ve yol ↔ yol; Havuz Partisi: havuzun iki yanındaki yollar; Buz: iglu ↔ iglu; Hurdalık: iskele ↔ depo ve ofis ↔ konteyner sahası.

## Silahlar

Her oyuncu bir ana silah, bir tabanca ve bir bomba seçer (**B** tuşu ya da maç başı); bıçak herkeste var. Doğduktan sonra **10 saniye** içinde (ateş etmeden) seçim hemen uygulanır, sonra bir sonraki doğuşta.

**Vuruş bölgeleri:** kafa silahın kafa çarpanı kadar, gövde normal, bacak gövde hasarının %80'i. Her silahın iyi olduğu bir mesafe vardır; ötesinde hasar düşer. Sağ tıkla nişan alınca sapma azalır. Otomatik silahlar kendi mesafesinde 250-420 ms'de öldürür. Ayrıntılı tablolar: [docs/BALANCE.md](docs/BALANCE.md).

### Ana silah

| Silah | Tür | Gövde / Kafa / Bacak | En iyi mesafe | Şarjör + yedek | Doldurma (dolu / boş) | Not |
| --- | --- | --- | --- | --- | --- | --- |
| **INK-47** | Otomatik tüfek | 26 / 44 / 21 | 12-35 m | 30 + 90 | 1,9 / 2,4 sn | Güçlü, çok yönlü |
| **STREAK-4** | Karabina | 23 / 37 / 18 | 12-32 m | 30 + 90 | 1,8 / 2,3 sn | İsabetli, geri tepmesi az |
| **BUZZ-5** | Hafif makineli | 22 / 33 / 18 | 0-12 m | 32 + 128 | 1,6 / 2,0 sn | Çok hızlı ateş, hızlı koşu, uzakta zayıf |
| **THUNDER** | Ağır makineli | 24 / 36 / 19 | 30-60 m | 100 + 200 | 4,2 / 5,2 sn | Uzun şarjör, yavaş |
| **KA-CHUNK** | Pompalı | 9 saçma × 13 | 0-5 m | 6 + 24 | 2,5 / 2,9 sn | Dibinde öldürür, fişek fişek dolar |
| **BAZOOKA** | Roketatar | 130 patlama, 4,5 m | 10-40 m | 1 + 3 | 3,0 / 3,0 sn | Sağ tık lazerle roketi yönlendirir; atana da zarar verir |
| **AWP** | Keskin nişancı | 90 / 180 / 72 | 30-150 m | 5 + 20 | 2,6 / 3,3 sn | Göğse ve kafaya tek atış; 2 seviye dürbün |
| **DRAGON** | Alev silahı | 13 / 13 / 10 | 0-5 m | 60 + 120 | 2,6 / 2,9 sn | Menzildeki herkesi yakar, duvar arkasını etkilemez |
| **BRRR-9** | Dondurucu | 5 / 5 / 4 | 0-6 m | 50 + 100 | 2,6 / 2,9 sn | Kısa püskürtmede rakip 2,5 sn donar; çözülünce 1,5 sn bağışıklık |

### Tabanca ve bıçak

| Silah | Tür | Gövde / Kafa / Bacak | En iyi mesafe | Şarjör + yedek | Doldurma (dolu / boş) | Not |
| --- | --- | --- | --- | --- | --- | --- |
| **HAND CANNON** | Ağır tabanca | 42 / 101 / 34 | 0-13 m | 7 + 21 | 1,7 / 2,2 sn | Kafaya tek atışa yakın, çekilirken parmakta döner |
| **POPGUN** | Hafif tabanca | 24 / 42 / 19 | 0-14 m | 14 + 42 | 1,3 / 1,7 sn | Hızlı ve isabetli |
| **SIXER** | Altıpatlar | 46 / 101 / 37 | 0-22 m | 6 + 30 | 2,3 / 2,6 sn | Uzun menzilli tabanca |

**SHIV** (bıçak): hafif 50, ağır (sağ tık) 75; **arkadan tek vuruş** öldürür. Yakındaki rakibe doğru kısa bir atılma yapar.

### Yay (sadece Okçular Vadisi)

Yay hiçbir silah seçim listesinde yoktur; sadece Okçular Vadisi'nde elde olur (yanında bıçak, bomba yok).

- **Sol tık basılı tut:** yay gerilir. **Bırakınca** ok atılır: ne kadar gerdiysen o kadar hızlı, uzağa ve sert gider. **Sağ tık:** gerilirken yakınlaş. **R:** germeyi iptal et. **E ya da 1 / 2 / 4:** ok türü.
- Ok yer çekimiyle hafif eğik uçar. Gererken okun düşeceği yer ekranda bir **halka** ile gösterilir; rakibin üstündeyken halka renk değiştirir.
- Doğuşta 30 normal, 15 alevli, 15 zehirli ok; rakip öldürünce her türden +10. Duvara saplanan oklar bir süre kalır. Her 10. okta atan **"YA HAK!"** diye nara atar, yeri herkese belli olur.

| Ok | Etki (tam gerilmiş) |
| --- | --- |
| **NORMAL OK** | Gövde 55, **kafa 100** |
| **ALEVLİ OK** | Gövde 22, kafa 60; ayrıca 8 × 4 yanma hasarı |
| **ZEHİRLİ OK** | Gövde 12, kafa 50; ayrıca 6 × 9 zehir hasarı |

Ölünce ya da yeniden doğunca süreli hasarlar silinir; doğuş korumasındaki oyuncuya işlemez.

### Bombalar

Basılı tut: ne kadar uzun tutarsan o kadar uzağa atılır; atış yolu ekranda gösterilir.

| Bomba | Etki |
| --- | --- |
| **KABOOM** | Patlayıcı: 112 hasar, 7 m alan, duvar arkasını etkilemez |
| **PUFF** | Sis: 16 sn görüş kapatır |
| **STINKY** | Zehir: 10 sn zehirli bulut |
| **TIK-TAK** | Mayın (2 adet): yere oturunca 1,5 sn'de kurulur, rakip yaklaşınca 140 hasarla patlar; aynı anda en fazla 2 mayın, 90 sn sonra söner |
| **MOLOTOF** | Çarptığı yerde 7 sn yanan 3,2 m'lik alev (atan da yanar) |
| **FLASH** | Flaş (2 adet): patlamayı gören herkes (atan dahil) 3,5 sn'ye kadar kör olur; arkası dönük olan çok daha az etkilenir |
| **BUZ KÜPÜ** | Dondurma: 4,5 m alandaki herkes (takım arkadaşı ve atan dahil) 3 sn donar, hasar yok |
| **SAHTE KOPYA** | (2 adet) Düştüğü yerde senin kopyan dikilir (ismin, karakterin, silahın). Rakipleri kandırır; 40 canı vardır, 20 sn durur, aynı anda en fazla 2 |

## Oyun içinde

- **Seri öldürme duyuruları:** art arda öldürme (ikili, üçlü...), ölmeden seri (3, 5, 7, 10) ve 5+ serinin bitirilmesi herkese duyurulur.
- **Öldürme serisi ödülleri:** ölmeden 3 öldürmede **RADAR** (rakipler 20 sn mini haritada), 5'te **CEPHANE** (can, mermi ve bombalar dolar), 7'de **HAVA DESTEĞİ** (baktığın yere 6 bomba). **X** ile kullanılır; Silah Yarışı'nda yoktur. Seri uzadıkça ödüller 7'de bir baştan döner.
- **Altın ördek:** maç başladıktan 25 sn sonra ilk, sonra her 40 saniyede bir, oyunculardan uzak ve iki takıma da benzer uzaklıkta bir yerde çıkar. Kapan canını, mermisini ve bombalarını doldurur; radar ya da (daha seyrek) hava desteği kazanır.
- **Son öldürme tekrarı:** maç bitince son vuruş ağır çekimde yeniden oynatılır, kazanan takım dans eder, sonra ödüller ve skor tablosu gelir.
- **Ölüm kamerası:** ölünce kamera seni vuranın omzunun arkasına gider; silahı ve mesafe yazılır.

- **İntikam:** bir rakip seni (sen onu hiç öldüremeden) 3 kez öldürürse **EZELİ DÜŞMAN** olur ve skor tablosunda ☠ ile işaretlenir. Onu öldürünce herkese **İNTİKAM!** duyurulur, +2 puan alırsın (Takım Savaşı'nda takıma da yazılır). Maç sonunda en çok intikam alana İNTİKAMCI ödülü.
- **Puanlama:** öldürme +3, asist +1, ölüm −1. Asist: rakibi vurdun ama öldüremedin, rakip 5 saniye içinde başkasının elinden öldü.
- **Öldürme akışı:** sağ üstte öldürenin silahının resmi; ölene son 5 saniyede hasar veren başka oyuncular da kendi silahlarıyla "+ isim" olarak yazılır. Kafadan vuruş ⌖ ile işaretlenir.
- **Can ve hareket:** 100 can; 5 sn hasar almazsan can kendiliğinden dolar (saniyede 22). Stamina ile hızlı koşu, çömelme, kayma, kenara tırmanma, yüksekten düşünce az miktarda hasar.
- **Doğuş koruması:** doğduktan sonra 5 saniye hasar almazsın (ateş edersen biter). Ölünce 3 saniyede yeniden doğarsın.
- **Çarpışma:** oyuncular ve botlar birbirinin içinden geçemez; sıkışan yana kayar, kafasına basılan aşağı itilmez.
- **İstatistik ve sıralama:** her maç nick'ine yazılır (sunucuda `server/data/stats.json`). Kart, rütbe ve sıralama için ana menüdeki SIRALAMA, `/rank` ya da `GET /api/leaderboard`. Şifre yoktur: aynı nick'i yazan aynı kaydı kullanır. Bot öldürmek az XP verir, sıralamaya sayılmaz.
- **Mermi kutuları:** ölen oyuncu yere mermi kutusu bırakır; üstünden geçen her iki silahına bir şarjör yedek alır (25 sn kalır).
- **Mini harita:** sol üstte oyuncuyla birlikte döner; takım arkadaşları her zaman, rakipler ateş ettikten sonra kısa süre görünür.
- **Karakterler:** CAPTAIN MAX, ZIGGY ZAP, ROXY ve MR. BONES; her birinin kız ve erkek hâli, kendi yüz ifadeleri, el sallama ve dansı ve **T** ile duvara yapıştırılan sticker'ı var.
- **Takıma işaret ve sohbet:** **E** ile "BURADA!" / "DÜŞMAN!" işareti, **Enter** herkese, **Y** takıma sohbet.
- **Maç sonu ödülleri:** MAÇIN YILDIZI (en yüksek puan), TERMİNATÖR (en çok öldüren), TAKIM OYUNCUSU (en çok asist), KESKİN NİŞANCI (en çok kafadan vuruş), BAYRAK USTASI (Bayrak Kap'ta en çok bayrak) ve en çok ölene KURŞUN MIKNATISI.
- **Görsel süslemeler:** boyalı gökyüzü, süzülen bulutlar ve temaya göre ufuk silüetleri; duvarlarda afişler, büyük duvar resimleri, sarmaşık ve buz sarkıtları, yerde rögar kapakları, tebeşir çizimleri, su birikintileri ve ayak izleri. Herkes aynı yerde aynı resmi görür ("kedili duvarda!").
- **Sonradan katılanlar:** maç ortasında gelen oyuncu yerdeki mayınları, süren sisleri, zehir bulutlarını ve alevleri de görür.

## Ayarlanabilir değerler

Oyun dengesi `shared/constants.js` içinde: can, hız, stamina, silah hasarı ve kafa çarpanı, bacak hasarı, ateş hızı, sapma, şarjör, bombalar, mayın, havuz suyu hasarı, maç süresi ve sınırları, doğuş koruması.

Haritalar kutu listelerinden oluşur (doğuş noktaları, bayrak üsleri, zıplama pedleri, cam, yerçekimi):

- `shared/map.js`: Şehir Arenası
- `shared/maps.js`: Havuz Partisi, Buz Arenası, Hurdalık ve harita listesi
- `shared/funmaps.js`: Nişancı Düellosu, Sıfır Yerçekimi
- `shared/office.js`: Ofis

**Dil:** Ayarlar → DİL / LANGUAGE (Türkçe / English). İlk açılışta tarayıcı diline göre seçilir. Yazılar `client/src/i18n.js` ile ekrana girerken çevrilir; sözlük `client/src/i18n_strings.js`.
- `shared/toyroom.js`: Dev Oda

Sunucu ortam değişkenleri:

- `PORT`: varsayılan 3000
- `MIN_PLAYERS`: maçı başlatmak için en az oyuncu (varsayılan 1; gerçek maçlar için 4)
- `STATS_FILE`: istatistik dosyası (varsayılan `server/data/stats.json`; diski kalıcı olmayan bir yerde yayınlarken kalıcı bir yol ver)

## Yapı

```
shared/   ortak sabitler, mesaj isimleri, haritalar, bomba/roket fiziği (istemci + sunucu)
server/   Express + Socket.IO, authoritative oyun sunucusu, botlar
client/   Vite + Three.js + Rapier istemcisi
tools/    test botları, denge tablosu (denge.mjs), harita denetimi (harita-denetim.mjs)
docs/     mimari, ağ protokolü, yayına alma, ekran görüntüleri
```

Ayrıntılar: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · [docs/PROTOCOL.md](docs/PROTOCOL.md)

## İlerleme

- [x] Phase 1: Proje kurulumu ve klasör yapısı
- [x] Phase 2: Three.js sahne ve FPS kamera (Pointer Lock)
- [x] Phase 3: Hareket (Rapier karakter kontrolcüsü: yürü, koş, zıpla, çarpışma, basamak)
- [x] Phase 4: Silah (hitscan, şarjör, reload, geri tepme, dağılma, sesler)
- [x] Phase 5: Socket.IO multiplayer altyapısı
- [x] Phase 6: Senkronizasyon (client prediction + interpolation + sunucu düzeltmesi)
- [x] Phase 7: Hasar, ölüm, respawn (sunucuda, lag compensation ile)
- [x] Phase 8: Team Deathmatch (skor limiti, süre, maç sonu ekranı)
- [x] Phase 9: Ana menü, oda kodu, lobi, takım seçimi, hazır durumu
- [x] Phase 10: Çizgi roman grafikleri (toon shading, kontur, halftone, KAPOW efektleri)
- [x] Phase 11: Production build, chunk ayırma, yayına alma rehberi
- [x] Phase 12: Bayrak Kap, Herkes Tek ve Ölüm Yarışı modları, pratik botları
- [x] Phase 13: Silah seçimi, bombalar, mayın, molotof, pompalı, bazuka, vuruş bölgeleri
- [x] Phase 14: Eğlence haritaları (sadece AWP haritaları, Sıfır Yerçekimi, Dev Oda)
- [x] Phase 15: İntikam sistemi, Sahte Kopya, hareketli oyuncak tren, Silah Yarışı, gelişmiş botlar, görsel süslemeler
- [x] Phase 16: Elle çizilmiş görünüm (boyalı dokular, ışık hacmi, yeni karakter ve silahlar), kayma, tırmanma, seri ödülleri, komutlar, istatistik ve sıralama, silah dengesi, okçu haritası yenilemesi, harita denetimi
- [x] Phase 17: Son öldürme tekrarı, altın ördek, silah kamuflajları, yeniden çizilen robotlar ve oyuncak tren, neon tabelalar
- [x] Phase 18: Kutu eşyaların yerine elle kurulmuş biçimler (mekik, reaktör, büfe, şemsiye, oyuncak araba, ofis sandalyesi, anıt, kum torbası...), dönen yel değirmeni, kamp ateşi, tren dumanı, ofiste çerçeveli tablolar ve çıkış levhaları; boş yerleri tek tıkla botla doldurma, `/cinsiyet`; açılışta boya programlarının topluca derlenmesi; birbirine koşan iki oyuncunun ağ gecikmesinde bile iç içe geçmemesi

## Bilinen sınırlamalar

- Sunucu hareketi denetler (hız, harita sınırı, duvardan geçme, havada asılı kalma), ama hareketi kendisi hesaplamaz: küçük kaçamaklar yakalanmayabilir.
- Botlar merdiven kullanmaz ve yol planlamaları zemin katta yapılır; yukarı sadece zıplama pediyle çıkarlar.
- Botlar kanca kullanmaz; bomba olarak mayın, sis ve zehir atmazlar (ama onlardan etkilenir).
