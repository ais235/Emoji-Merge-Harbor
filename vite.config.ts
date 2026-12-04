import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig } from 'vite';
import pkg from './package.json' with { type: 'json' };

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Версия показывается игроку (настройки, стартовый экран): по скриншоту видно, какую сборку тестировали.
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, '.'),
    },
  },
  build: {
    rollupOptions: {
      output: {
        // Отдельный чанк для react/motion: игровой код меняется чаще библиотек.
        manualChunks: {
          vendor: ['react', 'react-dom', 'motion'],
        },
      },
    },
  },
  server: {
    port: 5173,
    host: '0.0.0.0',
    // HMR is disabled in AI Studio via DISABLE_HMR env var.
    // Do not modify — file watching is disabled to prevent flickering during agent edits.
    hmr: process.env.DISABLE_HMR !== 'true',
    // Не следить за тем, что игра не грузит: исходники арта (генератор пишет туда картинки
    // во время прогона — наблюдатель падал с EBUSY), снимки QA и сборку.
    watch: { ignored: ['**/art/**', '**/qa-shots/**', '**/dist/**', '**/.ya-test/**'] },
  },
});
