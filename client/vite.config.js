import { defineConfig } from 'vite';

// Geliştirmede Vite 5173'te çalışır; API ve Socket.IO istekleri 3000'deki sunucuya yönlenir.
// İkinci bir kopya çalıştırmak için: API_PORT=3101 npm run dev -w client -- --port 5273
// NO_HMR=1: dosya değişince sayfa kendiliğinden yenilenmez (uzun testlerde maç yarıda kesilmesin).
const api = `http://localhost:${process.env.API_PORT || 3000}`;
const still = !!process.env.NO_HMR;

export default defineConfig({
  server: {
    port: 5173,
    ...(still ? { hmr: false, watch: null } : {}),
    proxy: {
      '/api': api,
      '/socket.io': { target: api, ws: true },
    },
  },
  build: {
    outDir: 'dist',
    target: 'es2022',
    // Rapier (WASM içerir) ve Three.js ayrı dosyalarda: oyun kodu değişse bile tarayıcı önbelleğinde kalırlar
    chunkSizeWarningLimit: 2100,
    rollupOptions: {
      output: {
        manualChunks: {
          three: ['three'],
          rapier: ['@dimforge/rapier3d-compat'],
        },
      },
    },
  },
});
