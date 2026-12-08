// Owner: Adeeb
import { defineConfig } from 'vite';

export default defineConfig({
  root: '.',
  publicDir: 'public',
  build: {
    outDir: 'dist',
    target: 'es2022',
    rollupOptions: {
      input: 'index.html',
    },
  },
  server: {
    port: 5173,
    // For device testing (QR scan needs camera, camera needs HTTPS):
    // Run: npx vite --https
    // Or deploy to Netlify: netlify deploy --prod
  },
});
