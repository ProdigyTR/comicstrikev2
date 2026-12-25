// Testler için: ağsız oda. Room gerçek zamanlayıcı yerine elle ilerletilir.
import { Room } from '../src/Room.js';
import { StatsStore } from '../src/StatsStore.js';

export const quiet = { log() {}, error() {}, warn() {} };

export class FakeSocket {
  constructor(id) {
    this.id = id;
    this.data = {};
    this.sent = [];
  }

  emit(event, data) {
    this.sent.push({ event, data });
  }

  join() {}

  leave() {}

  to() {
    return { emit() {} };
  }

  timeout() {
    return { emit() {} };
  }

  count(event) {
    return this.sent.filter((s) => s.event === event).length;
  }

  last(event) {
    return this.sent.filter((s) => s.event === event).at(-1)?.data;
  }
}

/** Oynanan bir oda: { room, stats, all: odaya yayılan mesajlar, join(id, extra), clock } — Date.now elle ilerler */
export function makeRoom(t, { map = 'city', mode = 'tdm' } = {}) {
  const log = console.log;
  console.log = () => {};
  const clock = { t: 1.8e12 };
  t.mock.method(Date, 'now', () => clock.t);
  const all = [];
  const io = { to: () => ({ emit: (event, data) => all.push({ event, data }) }) };
  const stats = new StatsStore({ log: quiet });
  const room = new Room('TEST1', io, true, () => {}, stats);
  clearInterval(room.timer);
  t.after(() => {
    room.destroy();
    console.log = log;
  });
  room.mapId = map;
  room.mode = mode;
  const join = (id, { name = id, statName = name, look = null, loadout = {} } = {}) => {
    const s = new FakeSocket(id);
    room.addPlayer(s, name, 'max', loadout, { look, statName });
    return room.players.get(id);
  };
  /** Maçı başlat ve geri sayımı bitir */
  const play = () => {
    room.startMatch();
    clock.t = room.countdownEnd + 1;
    room.tick();
    for (const p of room.players.values()) p.protectedUntil = 0;
  };
  const place = (p, x, y, z) => {
    p.pos = [x, y, z];
    p.history.length = 0;
    p.lastInput = clock.t;
    p.record(clock.t);
  };
  return { room, stats, all, join, play, place, clock };
}

/** Haritada düz, boş bir yer: (x, z) çevresinde r metre açık ve zemin y=0 civarı */
export function openSpot(room, solidsFn, r = 1.5) {
  const B = room.map.bounds;
  for (let x = -B.x + 3; x < B.x - 3; x += 1) {
    for (let z = -B.z + 3; z < B.z - 3; z += 1) if (solidsFn(x, z, r)) return [x, z];
  }
  throw new Error('açık yer yok');
}
