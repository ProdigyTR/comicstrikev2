import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanLook, findColor, foldTr, accentFor, LOOK_COLORS, HAIR_COLORS, SKIN_TONES } from '@comic-strike/shared/looks.js';
import { parseCommand, runCommand, suggest, closest, findCommand, findSort, COMMANDS } from '../../client/src/ui/Commands.js';
import { MSG } from '@comic-strike/shared/protocol.js';

test('görünüm temizliği: her girdi geçerli bir görünüme döner', () => {
  const ok = (l) => {
    const c = cleanLook(l);
    assert.ok(c.g === 'm' || c.g === 'f');
    assert.ok(c.c === null || /^#[0-9a-f]{6}$/.test(c.c));
    assert.ok(c.h === null || /^#[0-9a-f]{6}$/.test(c.h));
    assert.ok(Number.isInteger(c.s) && c.s >= 0 && c.s < SKIN_TONES.length);
    assert.deepEqual(Object.keys(c).sort(), ['c', 'g', 'h', 's', 'w']);
    return c;
  };
  for (const bad of [null, undefined, 5, 'x', [], { g: {}, c: {}, h: 5, s: 'a' }, { s: 1e9 }, { s: -1 }, { s: 2.5 }, { s: NaN }, { c: 'red;}' }, { c: '#12345g' }, { __proto__: { g: 'f' } }]) ok(bad);
  assert.deepEqual(ok({ g: 'f', c: '#FF8800', h: '#abc', s: 5, w: 'altin', x: 1 }), { g: 'f', c: '#ff8800', h: '#aabbcc', s: 5, w: 'altin' });
  assert.equal(ok({ w: 'constructor' }).w, null);
});

test('renk arama: Türkçe, İngilizce, kısaltma, kod', () => {
  assert.equal(foldTr('  ŞIK  Çiğ İĞNE ı'), 'sik cig igne i');
  for (const q of ['kırmızı', 'KIRMIZI', 'kirmizi', 'Red']) assert.equal(findColor(q).hex, '#d63a3a');
  assert.equal(findColor('turk').name.id, 'turkuaz');
  assert.equal(findColor('#F80').hex, '#ff8800');
  assert.equal(findColor('kızıl', HAIR_COLORS).name.id, 'kizil');
  for (const bad of ['', 'yok', '#12', 'ma ma', null]) assert.equal(findColor(bad), null);
});

test('vurgu rengi rakip takımın rengiyse kullanılmaz', () => {
  const blue = LOOK_COLORS.find((c) => c.id === 'mavi').hex;
  const red = LOOK_COLORS.find((c) => c.id === 'kirmizi').hex;
  assert.equal(accentFor({ c: blue }, 'red'), null);
  assert.equal(accentFor({ c: red }, 'blue'), null);
  assert.equal(accentFor({ c: red }, 'red'), red);
  assert.equal(accentFor({ c: blue }, 'ffa'), blue);
  assert.equal(accentFor({ c: null }, 'red'), null);
});

const fake = (over = {}) => {
  const out = { lines: [], sent: [], looks: [], boards: [], chars: [] };
  const ctx = {
    lang: 'tr', inMatch: true, name: 'Ali', ping: 42, settings: { fov: 80, sensitivity: 1 }, look: { g: 'm', c: null, h: null, s: 1 },
    print: (parts, cls) => out.lines.push({ text: parts.map((p) => (typeof p === 'string' ? p : p.raw ?? '')).join(' '), cls }),
    setLook: (p) => out.looks.push(p), setChar: (c) => out.chars.push(c), setName: async (n) => ({ ok: true, name: n }), emit: (e, d) => out.sent.push([e, d]),
    board: (o) => out.boards.push(o), clear: () => (out.cleared = true), applySettings: () => (out.applied = true), ...over,
  };
  return { ctx, out, run: (t) => runCommand(t, ctx) };
};

test('komut ayrıştırma: Türkçe harfsiz, iki dil, boşluklar', () => {
  for (const [t, id] of [['/kız', 'girl'], ['/KIZ', 'girl'], ['/kiz', 'girl'], ['/kadin', 'girl'], ['/girl', 'girl'], ['/saç mavi', 'hair'], ['/sac', 'hair'], ['/İSİM x', 'name'], ['/ zar', 'roll'], ['/leaderboard', 'top'], ['/yardim', 'help'], ['/rütbe', 'rank'], ['/rank', 'rank']]) {
    assert.equal(parseCommand(t).cmd?.id, id, t);
  }
  assert.equal(parseCommand('/renk   açık   mavi ').arg, 'açık mavi');
  assert.equal(parseCommand('merhaba /kız'), null);
  assert.equal(parseCommand('/yokböyle').cmd, null);
  assert.equal(findCommand('__proto__'), null);
  const names = COMMANDS.flatMap((c) => [...new Set([c.tr, c.en, ...c.alt].map(foldTr))]);
  assert.equal(new Set(names).size, names.length, 'iki komutun adı aynı');
});

test('komutlar doğru işi yapar', async () => {
  const { out, run, ctx } = fake();
  assert.equal(run('selam'), false);
  assert.equal(run('/kız'), true);
  run('/renk turuncu');
  run('/renk #123');
  run('/renk takım');
  run('/ten 6');
  run('/saç yok');
  run('/kamo altın');
  run('/kamo kara delik');
  run('/kamo yok');
  run('/kamo olmayan');
  assert.deepEqual(out.looks, [{ g: 'f' }, { c: '#f28a2e' }, { c: '#112233' }, { c: null }, { s: 5 }, { h: null }, { w: 'altin' }, { w: 'karadelik' }, { w: null }]);
  run('/karakter rox');
  assert.deepEqual(out.chars, ['roxy']);
  run('/zar');
  run('/me dans ediyor');
  run('/intihar');
  assert.deepEqual(out.sent.map((s) => s[0]), [MSG.ROLL, MSG.CHAT, MSG.SUICIDE]);
  run('/rank');
  run('/rank Berk Can');
  run('/top kafa');
  run('/leaderboard');
  assert.deepEqual(out.boards, [{ nick: 'Ali', card: true }, { nick: 'Berk Can', card: true }, { sort: 'headshots' }, { sort: 'xp' }]);
  run('/fov 95');
  run('/hassasiyet 1,5');
  assert.deepEqual([ctx.settings.fov, ctx.settings.sensitivity], [95, 1.5]);
  run('/temizle');
  assert.ok(out.cleared && out.applied);
});

test('/cinsiyet ve isimsiz /rank', () => {
  for (const [t, g] of [['/cinsiyet kız', 'f'], ['/gender female', 'f'], ['/cinsiyet KADIN', 'f'], ['/gender girl', 'f']]) {
    const { out, run } = fake();
    run(t);
    assert.deepEqual(out.looks, [{ g }], t);
  }
  const { out, run } = fake({ look: { g: 'f', c: null, h: null, s: 1 } });
  run('/gender boy');
  run('/cinsiyet');
  run('/cinsiyet mavi');
  assert.deepEqual(out.looks, [{ g: 'm' }]);
  const anon = fake({ name: '' });
  anon.run('/rank');
  assert.deepEqual(anon.out.boards, [{ sort: 'xp' }], 'isim yoksa sıralama tablosu açılır');
});

test('hatalı kullanımda yardımcı mesaj, işlem yok', () => {
  for (const t of ['/ten 9', '/cinsiyet zzz', '/ten', '/ten 2.5', '/renk zzz', '/saç zzz', '/fov 500', '/fov abc', '/hassasiyet 99', '/isim Yeni', '/me', '/top zzz', '/karakter zzz', '/bilinmeyen']) {
    const { out, run } = fake();
    run(t);
    assert.equal(out.lines.at(-1)?.cls, 'bad', t);
    assert.deepEqual([out.looks, out.sent, out.boards, out.chars], [[], [], [], []], t);
  }
  assert.equal(closest('renkk'), 'renk');
  assert.equal(closest('yardm'), 'yardım');
  assert.equal(closest('qwertyuıop'), null);
});

test('öneriler', () => {
  assert.equal(suggest('/').length, COMMANDS.length);
  assert.equal(suggest('/', 'en')[1].text, '/girl');
  assert.equal(suggest('/ki')[0].text, '/kız');
  assert.ok(suggest('/c', 'en')[0].text.startsWith('/color'), 'önce dilin kendi adları');
  assert.ok(suggest('/renk ').length > 10);
  assert.deepEqual(suggest('/renk kır').map((s) => s.text), ['/renk kırmızı']);
  assert.deepEqual(suggest('/renk kırmızı'), []);
  assert.deepEqual(suggest('merhaba'), []);
  assert.equal(findSort('Öldürme'), 'kills');
});
