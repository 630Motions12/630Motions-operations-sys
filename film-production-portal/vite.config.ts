import { defineConfig } from 'vite';

export default defineConfig({
  base: '/film-production/',
  server: {
    port: 5180,
    proxy: {
      '/api/film': { target: process.env.VITE_API_PROXY_TARGET ?? 'http://localhost:4000', changeOrigin: true },
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: false,
    target: 'es2022',
  },
});
