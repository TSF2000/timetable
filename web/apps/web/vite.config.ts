import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.js',
      registerType: 'prompt',
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,webmanifest,woff2}'],
        // 中文字体分片按需运行时缓存，不整体预缓存，避免安装包膨胀
        globIgnores: ['**/fonts/noto-sans-sc/**'],
      },
      devOptions: {
        enabled: true,
        type: 'module',
      },
      manifest: {
        name: '排课',
        short_name: '排课',
        description: '个人排课、学生与课时管理',
        lang: 'zh-CN',
        start_url: '/schedule',
        scope: '/',
        display: 'standalone',
        background_color: '#f8fafc',
        theme_color: '#B2F9FE',
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
  server: {
    host: '0.0.0.0',
    port: 5173,
    // natapp 免费版域名每次都变，按后缀放行子域；localhost / 局域网 IP 不受影响
    allowedHosts: ['.natappfree.cc'],
    // 隧道为 https 时，HMR 客户端会按页面地址自动使用 wss://<域名>:443，
    // 无需写死域名或端口，localhost / 局域网访问仍用 ws://<host>:5173
    proxy: {
      '/api': {
        target: 'http://localhost:3000',
        changeOrigin: false,
      },
    },
  },
});
