import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const SITE_URL = (process.env.VITE_SITE_URL || 'https://quicklink-p2p.onrender.com').replace(/\/+$/, '');

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'inject-site-url',
      transformIndexHtml: {
        order: 'pre',
        handler(html) {
          return html.replace(/%VITE_SITE_URL%/g, SITE_URL);
        },
      },
    },
  ],
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          'react-vendor': ['react', 'react-dom', 'react-router-dom'],
        },
      },
    },
  },
  server: {
    hmr: process.env.DISABLE_HMR !== 'true',
  },
});
