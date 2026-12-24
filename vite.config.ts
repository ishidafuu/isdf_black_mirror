import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

const base = process.env.GITHUB_ACTIONS ? '/isdf_black_mirror/' : '/'

export default defineConfig({
  base,
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg'],
      manifest: {
        name: 'Black Mirror Brew Log',
        short_name: 'Brew Log',
        description: 'TIMEMORE BLACK MIRROR Basic 3 向け コーヒー抽出記録・Gemini動画解析アプリ',
        theme_color: '#11100f',
        background_color: '#11100f',
        display: 'standalone',
        orientation: 'portrait',
        lang: 'ja',
        start_url: base,
        scope: base,
        icons: [
          {
            src: 'icon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any maskable',
          },
        ],
      },
    }),
  ],
})
