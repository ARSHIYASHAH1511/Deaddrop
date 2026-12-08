
import { defineConfig } from 'vite';

function offlinePrecachePlugin() {
  return {
    name: 'deaddrop-offline-precache',

    generateBundle(_, bundle) {
      const assets = Object.keys(bundle)
        .filter((file) => file.startsWith('assets/'))
        .map((file) => `/${file}`);

      const precache = [
        '/',
        '/index.html',
        '/manifest.webmanifest',
        '/icons/deaddrop.svg',
        ...assets,
      ];

      this.emitFile({
        type: 'asset',
        fileName: 'precache-manifest.json',
        source: JSON.stringify(precache, null, 2),
      });
    },
  };
}

export default defineConfig({
  root: '.',
  publicDir: 'public',

  plugins: [offlinePrecachePlugin()],

  build: {
    outDir: 'dist',
    target: 'es2022',
    rollupOptions: {
      input: 'index.html',
    },
  },

  server: {
    port: 5173,
  },
});
