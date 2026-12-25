# Ağ protokolü (Socket.IO)

Mesaj isimleri `shared/protocol.js` içindedir.

## İstemci → Sunucu
| Mesaj | Veri | Not |
|---|---|---|
| `create_room` | `{name, char, look, loadout}` | ack: `{ok, code}`. `char`: karakter id (`max`, `ziggy`, `roxy`, `bones`), `look`: görünüm (aşağıda) |
| `join_room` | `{name, char, look, loadout, code, password}` | ack: `{ok, code}` veya `{ok:false, error}` |
| `quick_play` | `{name, char, look, loadout}` | Açık bir herkese açık odaya girer, yoksa oluşturur |
| `leave_room` | — | |
| `set_team` | `'red' \| 'blue'` | Sadece lobide |
| `set_ready` | `boolean` | |
| `set_map` | `'city' \| 'pool' \| 'frost'` | Sadece host, lobide |
| `start_match` | — | Sadece host; herkes hazır olmalı |
| `input` | `{l, p:[x,y,z], y, pi, f}` | 30/sn. `l`=life no, `p`=ayak pozisyonu, `y`=yaw, `pi`=pitch, `f`=bayraklar (1 hareket, 2 koşu, 4 havada, 8 çömelmiş, 16 dürbün) |
| `shoot` | `{d:[x,y,z], h?, c?, a?}` | Atış yönü (dağılma dahil). Bıçakta `h:1` ağır saldırı. Yayda `c`: germe oranı 0..1, `a`: ok türü (0 normal, 1 alevli, 2 zehirli) |
| `reload` | — | Elindeki silahı doldurur |
| `switch` | `'rifle' \| 'awp' \| 'knife' \| 'he' \| 'smoke'` | Silah değiştir |
| `throw` | `{d:[x,y,z], c}` | Elindeki bombayı at. `c` 0..1: basılı tutma oranı (uzaklık) |
| `spray` | `{p, n}` | Duvara sticker (nokta + yüzey normali) |
| `set_loadout` | `{primary, pistol, nade}` | Silah seçimi. Doğuştan sonra 10 sn içinde ve ateş etmeden hemen, yoksa sonraki doğuşta |
| `set_mode` | `'tdm' \| 'ctf' \| 'ffa'` | Oyun modu (sadece host, lobide). Herkes Tek'te tüm oyuncuların takımı `ffa` olur |
| `laser` | `{p:[x,y,z] \| null}` | Bazuka lazer noktası (sağ tık basılıyken ~20/sn). `null` = lazer kapandı. Uçuştaki roket bu noktaya döner |
| `fall` | `{v}` | Yere sert iniş hızı (m/s). Hasarı sunucu hesaplar, üst sınırlı (`FALL` sabitleri) |

## Sunucu → İstemci
| Mesaj | Veri |
|---|---|
| `room_state` | `{code, hostId, state, isPublic, scores, minPlayers, maxPlayers, maxPerTeam, players:[{id,name,team,ready,kills,deaths}]}` |
| `notice` | metin (ör. "Herkes hazır değil.") |
| `match_start` | `{map, roster, scores, scoreLimit, timeLeft, countdown}` |
| `snapshot` | 20/sn: `{t, st, tl, cd, s:[red,blue], p:[[id,x,y,z,yaw,pitch,hp,alive,flags,rtt,kills,deaths,weaponIndex,assists,revenges,level], ...]}` |
| `respawn` | `{id, p, yaw, life, ammo:{rifle,awp}, reserve:{rifle,awp}, nades:{he,smoke}, pr}` — `pr`: kalan doğuş koruması (ms). Snapshot bayraklarında `32` = korumalı |
| `correction` | `{p, l, s?}`: sunucu hareketini kabul etmedi, bu konuma dön. `s:1` yumuşak düzeltme (başka bir oyuncunun içine girildi): istemci oraya kayarak döner |
| `shot` | `{id, o, e, w, h?}`: başka bir oyuncu ateş etti (iz ve ses için); `h:1` ağır bıçak |
| `hit` | `{v, d, h, k, pt}`: sadece ateş edene, isabet onayı |
| `damaged` | `{hp, from}`: sadece vurulana |
| `kill` | `{k, v, h, w, s}`: herkese, kill feed ve skor (`w` silah) |
| `ammo` | `{w, ammo, res}`: reload tamamlandı |
| `reward` | `{hp?, reserve, w, kill?}`: Herkes Tek öldürme ödülü (`kill:1`) ya da şarjör bitmesin diye verilen yedek |
| `flag` | `{team, ev, by, s}`: CTF bayrak olayı — `ev`: `take` (kapıldı) · `drop` (taşıyıcı öldü) · `return` (üsse döndü) · `capture` (sayı). Snapshot'ta `f: [[durum, taşıyıcıId, x, y, z] ×2]` (durum 0 üste, 1 taşınıyor, 2 yerde) |
| `grenade` | `{g, t, id, o, v, a?}`: bomba / roket / ok atıldı; herkes `shared/grenade.js` ile aynı yörüngeyi hesaplar (ok: `stepArrow`, yer çekimli) |
| `rocket` | `{g, p, v}`: güdümlü roket yön değiştirdi (en sık 20/sn); istemci konum/hızı bununla düzeltir |
| `boom` | `{g, t, p}`: bomba patladı / sis açıldı (maça sonradan katılana süren sisler de böyle bildirilir). Okta (`t:'bow'`) `a` ok türü, `hit:1` oyuncuya çarptı (yoksa duvara saplandı) |
| `arrows` | `{a:[normal, alevli, zehirli], kill?}`: ok sayıları (öldürme ödülü: her türden +10) |
| `shout` | `{id, p, n}`: her 10. okta "YA HAK!" narası (`n`: atılan ok sayısı) |
| `sprayed` | `{id, c, p, n}`: sticker yapıştırıldı |
| `loadout` | `{loadout, ammo, nades, now}`: silah seçimi kaydedildi (`now` = hemen uygulandı) |
| `match_end` | `{winner, scores, players}` |
| `sping` | ack ile ping ölçümü |

## Oda durumları
`lobby → countdown (3 sn) → playing → ended (17,5 sn: son öldürme tekrarı + ödül ekranı) → lobby`

## Kanca, donma, flaş

| Mesaj | Yön | İçerik |
| --- | --- | --- |
| `hook` | istemci → sunucu | `{p}` kancanın saplandığı nokta (menzil ve bekleme süresi sunucuda denetlenir) |
| `unhook` | istemci → sunucu | kanca bırakıldı |
| `hooked` | sunucu → herkes | `{id, p}` halat; `p = null` bırakıldı |
| `frozen` | sunucu → oyuncu | `{ms}` dondun |
| `blind` | sunucu → oyuncu | `{ms, k}` flaş körlüğü süresi ve şiddeti |

`kill` mesajında ayrıca `sr` (katilin serisi), `mk` (art arda öldürme), `se` (biten kurban serisi), `rv` (bu öldürme bir intikam) ve `nm` (katil artık kurbanın ezeli düşmanı) vardır. Snapshot bayraklarına `FROZEN` eklendi.

## Sahte kopya ve Silah Yarışı (sunucu → istemci)

| Mesaj | İçerik |
| --- | --- |
| `decoy` | `{id, o, n, c, tm, p, yaw, w, rem}` sahte kopya dikildi (`rem`: kalan süre, ms) |
| `decoy_end` | `{id, by}` kopya vuruldu (`by`) ya da süresi doldu (`by = null`) |
| `gun` | `{loadout, ammo, reserve, nades, level}` Silah Yarışı'nda yeni silah / seviye |

## Oyuncak tren

Tren için ağ mesajı yoktur: konumu yalnızca sunucu saatinden hesaplanır (`shared/train.js`), istemci ve sunucu aynı sonucu bulur.

## Görünüm, sohbet komutları, sıralama

Görünüm (`look`): `{g:'m'|'f', c:null|'#rrggbb', h:null|'#rrggbb', s:0..5, w:null|kamuflaj}` — cinsiyet, kıyafet vurgu rengi (`null`: takım rengi), saç rengi (`null`: karakterin kendi rengi), ten, silah kamuflajı (`CAMOS` listesindeki kimlik, `null`: düz boya).
Sunucu her zaman `cleanLook()` ile süzer (`shared/looks.js`). `room_state.players[]`, `match_start.roster[]` ve `decoy` içinde de gelir.

| Mesaj | Yön | İçerik |
| --- | --- | --- |
| `set_look` | istemci → sunucu | `{g, c, h, s, w, char?}` her an gönderilebilir (hız sınırlı) |
| `look` | sunucu → herkes | `{id, look, char}` maç ortasında görünüm değişti (lobide `room_state` yeter) |
| `set_name` | istemci → sunucu | `{name}`, ack: `{ok, name}` ya da `{ok:false, error}`; yalnızca lobide |
| `roll` | istemci → sunucu | `/zar`; sonuç herkese `chat_msg` olarak gider (`roll: 1..100`) |
| `suicide` | istemci → sunucu | `/intihar`: ölüm sayılır, `kill.w = 'suicide'` |
| `chat` | istemci → sunucu | ek alan `me:1`: `/me` eylem satırı (`chat_msg` içinde de `me:1`) |
| `leaderboard` | istemci → sunucu | `{sort, limit, nick, q}`, ack: `{ok, sort, rows, me, total}` |

`sort`: `xp`, `kills`, `kd`, `headshots`, `accuracy`, `wins`, `streak`, `longest`. `kd` ve `headshots` en az 10 öldürme, `accuracy` en az 100 atış ister. `limit` 1-100, `q` isimde arar.
Satır: `{pos, name, xp, level, kills, deaths, kd, hs, acc, wins, streak, longest}`. `me` (`nick`'in kartı) ayrıca `assists, headshots, damage, matches, losses, captures, revenges, score, playTime, meleeKills, botKills, firstSeen, lastSeen, weapons: [[id, n], ...]` taşır.
Aynı veri HTTP ile: `GET /api/leaderboard?sort=kills&limit=20&nick=Kaptan`.

Kimlik doğrulaması yoktur: istatistik yazılan nick'e bağlıdır, aynı nick'i yazan aynı kaydı kullanır.

## Seri ödülleri, doldurma ve hareketler

| Mesaj | Yön | İçerik |
| --- | --- | --- |
| `use_streak` | istemci → sunucu | `{k, p?}` ödülü kullan. `k`: `radar`, `supply`, `strike`; `p`: hava desteğinin hedefi (menzil sunucuda denetlenir) |
| `streaks` | sunucu → oyuncu | `{r:[ödüller], got?}` elindeki ödüller (`got`: şimdi kazanılan) |
| `streak` | sunucu → herkes | `{k, id, ...}` bir ödül kullanıldı. Radar: `ms` süre · cephane: `p` konum · hava desteği: `ps` bomba noktaları, `in` ilk bombaya kalan ms, `step` aradaki ms, `d` uçuş yönü |
| `reload` | sunucu → diğerleri | `{id, ms}` bu oyuncu şarjör değiştiriyor (canlandırma için) |
| `emote` | iki yönlü | istemciden `{e}`, herkese `{id, e}`: `wave` ya da `dance` |

Altın ördek yerdeki kutularla aynı mesajları kullanır: `drop` `{id, p, k:'duck', n?}` (`n:1` yeni çıktı, duyurulur) ve `pickup` `{id, by, k:'duck'}`; kazanılan ödül `streaks` ile gelir (`DUCK` sabitleri).
Seri 7'yi geçince ödüller baştan döner (8. öldürme 1. sayılır).

Ödül eşikleri `KILLSTREAK`, bombanın hasarı `STRIKE_BOMB` sabitlerindedir. Can yenilenmesi (`REGEN`) için mesaj yoktur: can, snapshot ile gelir.
Kayma (`SLIDE`) ve kenara tırmanma (`MANTLE`) istemcide hesaplanır; sunucu hızı ve konumu aynı sabitlerle denetler.

## Hız sınırları

Bütün istemci mesajları soket başına kova (`Bucket`) ile sınırlanır (`RoomManager.js` içindeki `LIMIT`); fazlası sessizce atılır. Oda girişi ve şifre denemeleri aşılırsa ack'te `Çok hızlı deniyorsun, biraz bekle.` döner. Bir mesajın işlenmesi hata verirse kayda yazılır, sunucu çalışmaya devam eder.
