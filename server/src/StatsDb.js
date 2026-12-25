// İstatistiklerin Postgres'te saklanması (DATABASE_URL verilirse). Diski kalıcı olmayan barındırmalar içindir.
// Bellekteki StatsStore hızlı okuma için kalır. Buraya yalnızca son yazıştan beri biriken artışlar gelir ve satıra eklenir:
// veritabanı geç açılsa ya da yayın değişirken iki sunucu birlikte çalışsa bile kimsenin eski kaydı ezilmez.
import pg from 'pg';

const BATCH = 200;

export class StatsDb {
  /** pool: testlerde sahte bağlantı havuzu verilebilir */
  constructor({ url, pool, delay = 20000, retry = 5000, log = console } = {}) {
    this.log = log;
    this.delay = delay;
    this.retry = retry;
    this.pool = pool ?? new pg.Pool({ connectionString: url, max: 1, idleTimeoutMillis: 10000, connectionTimeoutMillis: 15000, query_timeout: 15000 });
    this.pool.on?.('error', (err) => this.log.error('[stats] veritabanı bağlantısı koptu:', err.message));
    this.pending = new Map(); // nickKey -> henüz yazılmamış artışlar
    this.ready = false;
    this.timer = null;
    this.busy = null;
  }

  /** Kayıtları oku; olmazsa arkada yeniden dene (oyun bu sırada oynanabilir, artışlar bekler) */
  async start(store) {
    this.store = store;
    try {
      await this.pool.query('CREATE TABLE IF NOT EXISTS player_stats (nick text PRIMARY KEY, data jsonb NOT NULL, xp double precision NOT NULL DEFAULT 0)');
      const { rows } = await this.pool.query('SELECT nick, data FROM player_stats ORDER BY xp DESC LIMIT $1', [store.max]);
      for (const row of rows) this.show(row.nick, store.clean(row.data));
      this.ready = true;
      this.log.log?.(`[stats] veritabanı hazır, ${rows.length} oyuncu`);
      if (this.pending.size) this.schedule();
      return true;
    } catch (err) {
      this.log.error('[stats] veritabanı okunamadı, yeniden denenecek:', err.message);
      this.wait(() => this.start(store), this.retry);
      return false;
    }
  }

  wait(fn, ms) {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      fn();
    }, ms);
    this.timer.unref?.();
  }

  schedule() {
    if (this.ready && !this.timer) this.wait(() => this.flush(), this.delay);
  }

  /** Bellekteki kayıt = veritabanındaki + henüz yazılmamış artışlar */
  show(key, saved) {
    if (!saved) return;
    const p = this.pending.get(key);
    this.store.put(key, p ? this.store.merge(saved, p) : saved);
  }

  /** Bekleyen artışları yaz. Yazılamazsa geri konur ve yeniden denenir. */
  flush() {
    this.busy ??= this.write().finally(() => (this.busy = null));
    return this.busy;
  }

  async write() {
    if (!this.ready) return false;
    while (this.pending.size) {
      const batch = [...this.pending].slice(0, BATCH).sort((a, b) => (a[0] < b[0] ? -1 : 1)); // sabit sıra: kilitlenme olmaz
      for (const [k] of batch) this.pending.delete(k);
      let client;
      try {
        client = await this.pool.connect();
        await client.query('BEGIN');
        const saved = [];
        for (const [key, add] of batch) {
          await client.query("INSERT INTO player_stats (nick, data) VALUES ($1, '{}') ON CONFLICT (nick) DO NOTHING", [key]);
          const { rows } = await client.query('SELECT data FROM player_stats WHERE nick = $1 FOR UPDATE', [key]);
          const old = this.store.clean(rows[0]?.data);
          const r = old ? this.store.merge(old, add) : add;
          await client.query('UPDATE player_stats SET data = $2, xp = $3 WHERE nick = $1', [key, JSON.stringify(r), r.xp]);
          saved.push([key, r]);
        }
        await client.query('COMMIT');
        client.release();
        for (const [k, r] of saved) this.show(k, r);
      } catch (err) {
        client?.release(err); // bozuk bağlantı havuza dönmez, yarım işlem geri alınır
        for (const [k, add] of batch) {
          const p = this.pending.get(k);
          this.pending.set(k, p ? this.store.merge(add, p) : add);
        }
        this.log.error('[stats] veritabanına yazılamadı, yeniden denenecek:', err.message);
        this.schedule();
        return false;
      }
    }
    return true;
  }

  /** Kapanış: süren yazmayı bekle, kalanı yaz */
  async close() {
    clearTimeout(this.timer);
    await this.busy;
    await this.flush();
  }
}
