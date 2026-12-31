import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: '/sg-toto/',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      // globPatterns below already covers the icons.
      includeManifestIcons: false,
      manifest: {
        name: 'SG TOTO Picker',
        short_name: 'TOTO Picker',
        start_url: '/sg-toto/',
        scope: '/sg-toto/',
        display: 'standalone',
        // --bg in src/ui/app.css
        theme_color: '#f6f5f2',
        background_color: '#f6f5f2',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'icons/icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        // No json: a precached draws.json would be served ahead of NetworkFirst.
        globPatterns: ['**/*.{js,css,html,svg,png}'],
        runtimeCaching: [
          {
            urlPattern: ({ sameOrigin, url }) =>
              sameOrigin && url.pathname.endsWith('/data/draws.json'),
            handler: 'NetworkFirst',
            options: {
              // Shared with src/ui/useDraws.ts, which fills it on the first visit.
              cacheName: 'draws-data',
              networkTimeoutSeconds: 3,
            },
          },
        ],
      },
    }),
  ],
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: 'ui',
          environment: 'jsdom',
          include: ['src/ui/**/*.test.{ts,tsx}'],
          setupFiles: ['src/ui/test-setup.ts'],
        },
      },
      {
        extends: true,
        test: {
          name: 'node',
          environment: 'node',
          include: ['src/**/*.test.{ts,tsx}', 'scraper/**/*.test.ts'],
          exclude: ['src/ui/**'],
        },
      },
    ],
  },
});
