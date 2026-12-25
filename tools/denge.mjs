// Silah dengesi tablosu: mesafeye göre öldürme süresi (TTK). Çalıştır: node tools/denge.mjs [--write]
// --write: tabloyu docs/BALANCE.md içindeki işaretli bölüme yazar.
import fs from 'node:fs';
import path from 'node:path';
import { WEAPONS, LOADOUT_OPTIONS, timeToKill } from '../shared/constants.js';

const DIST = [2, 5, 10, 15, 20, 30, 40, 60];
const guns = [...LOADOUT_OPTIONS.primary, ...LOADOUT_OPTIONS.pistol].map((id) => WEAPONS[id]);
const cell = (w, d, zone) => {
  const t = timeToKill(w, d, zone);
  return t.shots === Infinity ? '–' : `${Math.round(t.ms)} (${t.shots})`;
};
const row = (a) => `| ${a.join(' | ')} |`;
const table = (zone) => [
  row(['Silah', ...DIST.map((d) => `${d} m`)]),
  row(['---', ...DIST.map(() => '---:')]),
  ...guns.map((w) => row([w.NAME, ...DIST.map((d) => cell(w, d, zone))])),
].join('\n');
const handling = [
  row(['Silah', 'Rol', 'En iyi (m)', 'Hasar', 'Kafa', 'Atış/dk', 'Düşüş', 'Nişan ms', 'Koşu→ateş ms', 'Hız', 'Doldurma (boş) sn', 'Geri tepme °']),
  row(['---', '---', '---', '---:', '---:', '---:', '---', '---:', '---:', '---:', '---:', '---:']),
  ...guns.map((w) => row([
    w.NAME, w.ROLE, w.BEST.join('–'), w.PELLETS ? `${w.PELLETS}×${w.DAMAGE}` : w.DAMAGE, `×${w.HEADSHOT_MULT}`, Math.round(60000 / w.FIRE_INTERVAL),
    w.RANGE_FALL ? `${w.RANGE_FALL[0]}→${w.RANGE_FALL[1]} m: ×${w.RANGE_FALL[2]}` : 'patlama', w.ADS_MS, w.SPRINT_OUT_MS, `×${w.MOVE_MULT}`,
    `${w.RELOAD_MS / 1000} (${w.RELOAD_EMPTY_MS / 1000})`, w.RECOIL.up,
  ])),
].join('\n');
const out = `### Gövdeye öldürme süresi, ms (atış sayısı)\n\n${table('body')}\n\n### Kafaya öldürme süresi, ms (atış sayısı)\n\n${table('head')}\n\n### Kullanım değerleri\n\n${handling}`;
console.log(out);
if (process.argv.includes('--write')) {
  const f = path.join(import.meta.dirname, '../docs/BALANCE.md');
  const A = '<!-- TABLO:BAŞ -->';
  const B = '<!-- TABLO:SON -->';
  const s = fs.readFileSync(f, 'utf8');
  fs.writeFileSync(f, `${s.slice(0, s.indexOf(A) + A.length)}\n\n${out}\n\n${s.slice(s.indexOf(B))}`);
}
