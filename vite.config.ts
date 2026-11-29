import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

export default defineConfig(() => {
  return {
    base: '/',
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        strategies: 'injectManifest',
        srcDir: 'src',
        filename: 'sw-v3.ts',
        injectRegister: false,
        manifestFilename: 'manifest.webmanifest',
        includeAssets: [],
        injectManifest: {
          injectionPoint: undefined,
        },
        manifest: {
          id: '/',
          name: 'درة المنورة - لوحة العمليات',
          short_name: 'DMTC',
          description: 'درة المنورة لنقل الحجاج والمعتمرين (DMTC) - مكتب التشغيل والعمليات المباشرة',
          display: 'standalone',
          display_override: ['window-controls-overlay', 'standalone'],
          dir: 'rtl',
          lang: 'ar',
          start_url: '/',
          scope: '/',
          theme_color: '#483878',
          background_color: '#F4F9FD',
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        devOptions: {
          enabled: false,
        },
      }),
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
