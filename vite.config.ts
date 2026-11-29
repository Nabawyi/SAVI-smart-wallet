import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  cacheDir: process.env.SAVI_VITE_CACHE_DIR,
  plugins: [react(), tailwindcss()],
  build: {
    rolldownOptions: {
      output: { codeSplitting: { groups: [{ name: 'firebase-auth', test: /node_modules[\\/]@firebase[\\/]/ }] } },
    },
  },
  server: {
    host: '127.0.0.1',
    strictPort: true,
    proxy: {
      ...(process.env.SAVI_ENABLE_FEASIBILITY_PROXY === '1'
        && { '/api/feasibility': 'http://127.0.0.1:8788' }),
      '^/api(?:/|$)': 'http://127.0.0.1:8787',
    },
  },
  preview: { host: '127.0.0.1', strictPort: true },
});
