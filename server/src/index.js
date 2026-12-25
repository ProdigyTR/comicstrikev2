import express from 'express';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { GAME_NAME, SERVER_PORT } from '@comic-strike/shared/constants.js';
import { RoomManager } from './RoomManager.js';
import { StatsStore } from './StatsStore.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || SERVER_PORT;

const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer, {
  perMessageDeflate: false, // küçük ve sık paketlerde sıkıştırma gecikme ekler
  pingInterval: 10000,
  pingTimeout: 8000,
  maxHttpBufferSize: 64 * 1024, // oyun mesajları küçük; dev paketler reddedilir
});

// Kalıcı istatistikler (nick başına). STATS_FILE ile başka yere yazılabilir.
const stats = new StatsStore({ file: path.resolve(process.env.STATS_FILE || path.join(__dirname, '../data/stats.json')), delay: 15000, cacheMs: 1000 });
const rooms = new RoomManager(io, stats);

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, name: GAME_NAME, players: io.engine.clientsCount, rooms: rooms.count });
});

/** Sıralama: ?sort=xp|kills|kd|headshots|accuracy|wins|streak|longest&limit=50&nick=...&q=... */
app.get('/api/leaderboard', (req, res) => {
  const { sort, limit, nick, q } = req.query;
  res.json(stats.board({ sort, limit: typeof limit === 'string' ? Number(limit) : undefined, nick, q }));
});

// Production: build edilmiş istemciyi sun (npm run build → client/dist)
const clientDist = path.resolve(__dirname, '../../client/dist');
if (fs.existsSync(clientDist)) {
  app.use(
    express.static(clientDist, {
      setHeaders(res, filePath) {
        // Hash'li asset dosyaları uzun süre önbelleğe alınabilir, index.html alınmamalı
        if (filePath.includes(`${path.sep}assets${path.sep}`)) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        else res.setHeader('Cache-Control', 'no-cache');
      },
    }),
  );
}

httpServer.listen(PORT, () => {
  console.log(`${GAME_NAME} sunucusu çalışıyor: http://localhost:${PORT}`);
});

// Kapanırken bekleyen istatistikleri yaz
for (const sig of ['SIGINT', 'SIGTERM', 'SIGBREAK', 'SIGHUP']) {
  process.on(sig, () => {
    stats.flush();
    process.exit(0);
  });
}
process.on('exit', () => stats.flush());
process.on('uncaughtException', (err) => {
  console.error('[hata] beklenmeyen hata, sunucu kapanıyor:', err);
  process.exit(1); // 'exit' olayı istatistikleri yazar
});
