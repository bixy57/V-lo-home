import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: {
    chunkSizeWarningLimit: 1200,
    // les navigateurs de télé ont souvent plusieurs années de retard
    target: ['chrome79', 'safari14'],
    rollupOptions: { input: { main: 'index.html', tv: 'tv.html' } },
  },
});
