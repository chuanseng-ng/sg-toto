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
        // No json, and no runtime caching: src/ui/useDraws.ts alone keeps the results, so it
        // knows a kept copy from a fresh one and never keeps an invalid file.
        globPatterns: ['**/*.{js,css,html,svg,png}'],
        // Opening a data file in the browser must not show the app shell instead.
        navigateFallbackDenylist: [/\/data\//],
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
