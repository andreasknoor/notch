import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import { syncDevApi } from './server/devApi.js'

export default defineConfig({
  plugins: [
    react(),
    syncDevApi(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Notch',
        short_name: 'Notch',
        description: 'Count what matters at work. Local, free, no ads.',
        lang: 'en',
        start_url: '/',
        display: 'standalone',
        background_color: '#F4F5F7',
        theme_color: '#F4F5F7',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // the API must never be answered with the app shell
        navigateFallbackDenylist: [/^\/api\//],
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        // other scripts load on demand and fall back to the system font offline
        globIgnores: ['**/inter-{cyrillic,greek-ext,vietnamese}*'],
      },
    }),
  ],
})
