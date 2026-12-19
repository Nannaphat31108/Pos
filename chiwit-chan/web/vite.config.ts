import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  envDir: '..', // อ่าน .env จากรากโปรเจกต์
  plugins: [
    react(),
    VitePWA({
      strategies: 'injectManifest', // เขียน service worker เอง (src/sw.ts) เพื่อรองรับ Web Push
      srcDir: 'src',
      filename: 'sw.ts',
      registerType: 'autoUpdate',
      injectManifest: { globPatterns: ['**/*.{js,css,html,svg,png,woff2}'] },
      manifest: {
        name: 'ชีวิตฉัน',
        short_name: 'ชีวิตฉัน',
        description: 'แอปจัดการชีวิตประจำวัน: งาน ตาราง บันทึก เป้าหมาย และการเงิน ครบในที่เดียว',
        lang: 'th',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#ffffff',
        theme_color: '#b8f5d0',
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      devOptions: { enabled: false },
    }),
  ],
});
