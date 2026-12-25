import { KILLSTREAK, WEAPONS, ARROW, PLAYER } from '@comic-strike/shared/constants.js';
import { MSG } from '@comic-strike/shared/protocol.js';
import { castShot } from './HitScan.js';

const r2 = (v) => Math.round(v * 100) / 100;
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

/**
 * Seri ödülleri: ölmeden art arda öldüren oyuncu radar, cephane ve hava desteği kazanır (bkz. KILLSTREAK).
 * Kazanılan ödül kullanılana ya da maç bitene kadar durur; ölünce sadece seri sıfırlanır. Botlar ödül almaz.
 */
export class Streaks {
  constructor(room) {
    this.room = room;
    this.bombs = []; // düşmeyi bekleyen hava desteği bombaları: { at, p, by }
  }

  reset() {
    this.bombs.length = 0;
    for (const p of this.room.players.values()) p.rewards = [];
  }

  /** Öldürmeden sonra: seri bir ödülün sayısına ulaştıysa ver */
  onKill(p) {
    if (p.isBot || this.room.gun || !p.alive) return;
    // Son ödülden sonra sıra baştan başlar: 7'den sonra 10, 12, 14...
    const last = KILLSTREAK[KILLSTREAK.ORDER.at(-1)].NEED;
    const n = ((p.streak - 1) % last) + 1;
    for (const k of KILLSTREAK.ORDER) {
      if (n !== KILLSTREAK[k].NEED) continue;
      if (!p.rewards.includes(k)) p.rewards.push(k);
      p.socket.emit(MSG.STREAKS, { r: p.rewards, got: k });
    }
  }

  send(p, got) {
    p.socket.emit(MSG.STREAKS, { r: p.rewards ?? [], got });
  }

  /** d: { k, p?: hedef nokta (hava desteği) } */
  use(p, d, now) {
    const room = this.room;
    if (!p.alive || p.frozen || room.state !== 'playing' || !d || !p.rewards?.includes(d.k)) return;
    if (d.k === 'strike' && !this.strike(p, d.p, now)) return room.notice(p, 'Hedef çok uzak ya da geçersiz.');
    if (d.k === 'strike') p.protectedUntil = 0; // saldıran, doğuş korumasını kaybeder
    if (d.k === 'radar') {
      p.radarUntil = now + KILLSTREAK.radar.MS;
      room.emit(MSG.STREAK, { k: 'radar', id: p.id, ms: KILLSTREAK.radar.MS });
    } else if (d.k === 'supply') this.supply(p);
    p.rewards.splice(p.rewards.indexOf(d.k), 1);
    this.send(p);
  }

  /** Cephane: can, yedek mermi, bombalar (yay haritasında oklar) dolar */
  supply(p) {
    p.hp = PLAYER.MAX_HP;
    p.dots.length = 0;
    if (p.arrows) {
      p.arrows = p.arrows.map((n, i) => Math.max(n, ARROW[ARROW.TYPES[i]].COUNT));
      p.socket.emit(MSG.ARROWS, { a: p.arrows });
    } else {
      for (const g of [p.loadout.primary, p.loadout.pistol]) {
        if (g in p.reserve) p.reserve[g] = Math.max(p.reserve[g], WEAPONS[g].RESERVE ?? 0);
      }
      const n = p.loadout.nade;
      if (n && WEAPONS[n]) p.nades[n] = Math.max(p.nades[n] ?? 0, WEAPONS[n].COUNT ?? 1);
    }
    p.socket.emit(MSG.REWARD, { hp: p.hp, reserve: p.reserve, nades: p.nades, supply: 1 });
    this.room.emit(MSG.STREAK, { k: 'supply', id: p.id, p: p.pos.map(r2) });
  }

  /** Hava desteği: atanın bakış yönünde bir sıra bomba. Bombalar duvarın arkasına geçmez (kapalı haritada da çalışır). */
  strike(p, at, now) {
    const S = KILLSTREAK.strike;
    const room = this.room;
    if (!Array.isArray(at) || at.length !== 3 || !at.every(isNum)) return false;
    const B = room.map.bounds;
    // Sınır duvarının yüzü bounds'un biraz dışında kalabilir
    if (Math.abs(at[0]) > B.x + 1 || Math.abs(at[2]) > B.z + 1 || at[1] < B.minY || at[1] > B.maxY) return false;
    const dx = at[0] - p.pos[0];
    const dz = at[2] - p.pos[2];
    const len = Math.hypot(dx, dz);
    if (len > S.RANGE) return false;
    const dir = len > 0.5 ? [dx / len, 0, dz / len] : [-Math.sin(p.yaw), 0, -Math.cos(p.yaw)];
    const solids = room.solidsAt(now);
    // Bombalar hedefin biraz üstünden dağılır. Duvara ya da tavana bakılmışsa o nokta kutunun içinde kalır:
    // atana doğru geri çekilerek (gerekirse alçalarak) boş bir yer aranır
    let from = null;
    for (const [back, h] of [[0, 1.1], [0.4, 1.1], [0, 0.3], [0.4, 0.3], [0.4, -0.4], [1, 1.1], [1, -0.4]]) {
      const q = [at[0] - dir[0] * back, at[1] + h, at[2] - dir[2] * back];
      if (castShot(q, [0, 1, 0], solids, [], 0.1).distance <= 0) continue;
      from = q;
      break;
    }
    if (!from) return false;
    const points = [];
    for (let i = 0; i < S.BOMBS; i++) {
      const off = (i - (S.BOMBS - 1) / 2) * S.GAP;
      const s = Math.sign(off) || 1;
      const d = [dir[0] * s, 0, dir[2] * s];
      const wall = castShot(from, d, solids, [], Math.abs(off) + 0.4);
      const go = Math.max(0, Math.min(Math.abs(off), wall.distance - 0.4));
      const top = [from[0] + d[0] * go, from[1], from[2] + d[2] * go];
      const ground = castShot(top, [0, -1, 0], solids, [], 30);
      if (ground.distance >= 30) continue; // boşluk
      points.push([top[0], top[1] - ground.distance + 0.05, top[2]].map(r2));
    }
    if (!points.length) return false;
    points.forEach((q, i) => this.bombs.push({ at: now + S.DELAY + i * S.STEP, p: q, by: p }));
    room.emit(MSG.STREAK, { k: 'strike', id: p.id, ps: points, in: S.DELAY, step: S.STEP, d: dir.map(r2) });
    return true;
  }

  tick(now) {
    if (!this.bombs.length) return;
    const due = this.bombs.filter((b) => b.at <= now);
    if (!due.length) return;
    this.bombs = this.bombs.filter((b) => b.at > now);
    for (const b of due) {
      if (this.room.state !== 'playing') return;
      this.room.explode({ g: 0, t: 'strike', by: b.by, sim: { p: b.p }, direct: null }, now);
    }
  }
}
