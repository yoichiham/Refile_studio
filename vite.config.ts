import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { contentSecurityPolicy } from './vite/contentSecurityPolicy';
import { pdfjsAssets } from './vite/pdfjsAssets';

// GitHub Pages 配信向け。相対パス（'./'）にしておくと HashRouter と合わせて
// リポジトリ名に依存せずアセットが解決できる。固定パスにするなら '/<リポジトリ名>/'。
export default defineConfig({
  base: './',
  plugins: [
    react(),
    pdfjsAssets(),
    contentSecurityPolicy(),
    VitePWA({
      // 新しい版は、利用者が選ぶまで待たせる。登録と案内は src/app/appUpdate.ts で行う
      registerType: 'prompt',
      injectRegister: null,
      includeAssets: ['favicon.svg'],
      manifest: {
        name: 'Refile.studio',
        short_name: 'Refile',
        description: 'ブラウザだけで完結するファイル変換ユーティリティ集',
        theme_color: '#2f6df6',
        background_color: '#ffffff',
        display: 'standalone',
        start_url: './',
        icons: [
          {
            src: 'favicon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
          },
        ],
      },
      workbox: {
        // 初めて開いたタブも、すぐに Service Worker から部品を読めるようにする
        clientsClaim: true,
        // JS/CSS/HTML/SVG/MJS をプリキャッシュ（フォントは runtime で管理）
        globPatterns: [
          '**/*.{js,css,html,svg,mjs}',
          // 書体を埋め込んでいない PDF 用。対応表は日本語の分だけ（ほかの言語は通信できるときに読む）
          'pdfjs/standard_fonts/*.{pfb,ttf}',
          'pdfjs/cmaps/{H,V,{78,83pv,90,Add-,Adobe-Japan1,EUC-,Ext-,Hankaku,Hiragana,Katakana,NWP,RKSJ,Roman,UniJIS,WP}*}.bcmap',
        ],
        // HEIC の変換部品が約 3.2MB ある（既定の上限は 2MB で、超えるとオフラインで使えない）
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        runtimeCaching: [
          {
            // Noto Sans JP フォント（CacheFirst：一度キャッシュしたら1年間再利用）
            urlPattern: /\.ttf$/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'fonts-cache',
              expiration: {
                maxEntries: 5,
                maxAgeSeconds: 60 * 60 * 24 * 365,
              },
            },
          },
        ],
      },
    }),
  ],
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: './src/vitest.setup.ts',
  },
});
