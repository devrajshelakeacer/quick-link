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
      transformIndexHtml(html) {
        return html.replace(/%VITE_SITE_URL%/g, SITE_URL);
      },
    },
  ],
  server: {
    hmr: process.env.DISABLE_HMR !== 'true',
  },
});
