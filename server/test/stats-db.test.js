import test from 'node:test';
import assert from 'node:assert/strict';
import { StatsStore } from '../src/StatsStore.js';
import { StatsDb } from '../src/StatsDb.js';
import { quiet } from './helpers.js';

/** Bellekte sahte Postgres: StatsDb'nin kullandığı sorgular, işlem ve arıza */
class FakePool {
  constructor(table = new Map()) {
    this.table = table;
    this.down = false;
    this.failOn = null;
  }
  async query(sql, a = []) {
    if (this.down || (this.failOn && sql.startsWith(this.failOn))) throw new Error('kapalı');
    const t = this.tx ?? this.table;
    if (sql.startsWith('BEGIN')) this.tx = new Map(this.table);
    else if (sql.startsWith('COMMIT')) {
      for (const [k, v] of this.tx) this.table.set(k, v);
      this.tx = null;
    } else if (sql.startsWith('INSERT') && !t.has(a[0])) t.set(a[0], '{}');
    else if (sql.startsWith('UPDATE')) t.set(a[0], a[1]);
    else if (sql.startsWith('SELECT nick')) return { rows: [...t].map(([nick, d]) => ({ nick, data: JSON.parse(d) })) };
    else if (sql.startsWith('SELECT data')) return { rows: [{ data: JSON.parse(t.get(a[0])) }] };
    return { rows: [] };
  }
  async connect() {
    if (this.down) throw new Error('kapalı');
    return { query: (s, a) => this.query(s, a), release: () => (this.tx = null) };
  }
}
const make = (pool) => {
  const db = new StatsDb({ pool, delay: 1e6, retry: 1e6, log: quiet });
  return { db, s: new StatsStore({ db, log: quiet }) };
};

test('veritabanı: yazılan kayıt yeni sunucuda geri gelir ve üstüne eklenir', async () => {
  const pool = new FakePool();
  for (let i = 1; i <= 3; i++) {
    const { db, s } = make(pool);
    await db.start(s);
    s.add('Kaptan', { kills: 1, xp: 100, longestKill: 10 * i, weapon: 'rifle' }, i);
    await db.close();
    const r = s.get('kaptan');
    assert.deepEqual([r.kills, r.xp, r.longestKill, r.weapons.rifle, r.firstSeen, r.lastSeen], [i, i * 100, 10 * i, i, 1, i]);
  }
});

test('veritabanı geç açılırsa eski kayıt ezilmez', async () => {
  const pool = new FakePool();
  const a = make(pool);
  await a.db.start(a.s);
  a.s.add('Ali', { kills: 50, xp: 5000 });
  await a.db.close();
  const b = make(pool);
  pool.down = true;
  assert.equal(await b.db.start(b.s), false);
  b.s.add('Ali', { kills: 1, xp: 100 });
  assert.equal(await b.db.flush(), false);
  pool.down = false;
  await b.db.start(b.s);
  assert.equal(b.s.get('ali').kills, 51);
  await b.db.close();
  assert.equal(JSON.parse(pool.table.get('ali')).kills, 51);
});

test('aynı anda açık iki sunucu birbirinin kaydını silmez', async () => {
  const pool = new FakePool();
  const [a, b] = [make(pool), make(pool)];
  await a.db.start(a.s);
  await b.db.start(b.s);
  a.s.add('Ali', { kills: 3 });
  b.s.add('Ali', { kills: 4 });
  await a.db.close();
  await b.db.close();
  assert.equal(b.s.get('ali').kills, 7);
});

test('yazma yarıda kesilirse artış kaybolmaz, iki kez sayılmaz', async () => {
  const pool = new FakePool();
  const { db, s } = make(pool);
  await db.start(s);
  s.add('Ali', { kills: 1 });
  s.add('Veli', { kills: 2 });
  pool.failOn = 'COMMIT';
  assert.equal(await db.flush(), false);
  s.add('Ali', { kills: 1 });
  pool.failOn = null;
  assert.equal(await db.flush(), true);
  assert.deepEqual([s.get('ali').kills, s.get('veli').kills, db.pending.size], [2, 2, 0]);
  assert.equal(JSON.parse(pool.table.get('ali')).kills, 2);
});
