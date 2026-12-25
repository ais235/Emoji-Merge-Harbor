import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { existsSync, readFileSync } from 'fs';
import { defineConfig } from 'vite';
import pkg from './package.json' with { type: 'json' };

// Площадка — режим сборки: vite build --mode crazygames|gamepix|gamemonetize|y8 (docs/vypusk-portaly.md).
// Без режима — самостоятельная сборка без SDK и рекламы.
const PLATFORMS = ['crazygames', 'gamepix', 'gamemonetize', 'y8'];
const ids = JSON.parse(readFileSync(path.resolve(__dirname, 'release/ids.json'), 'utf8'));
// Ключ ByteBrew в репозиторий не попадает: лежит рядом, в release/ids.local.json (.gitignore),
// или приходит из окружения (так собирает проверка scripts/qa-platforms.mjs).
const localIds = path.resolve(__dirname, 'release/ids.local.json');
if (existsSync(localIds)) Object.assign(ids, JSON.parse(readFileSync(localIds, 'utf8')));
if (process.env.BYTEBREW_APP) Object.assign(ids, { bytebrewApp: process.env.BYTEBREW_APP, bytebrewKey: process.env.BYTEBREW_KEY });
/** Название на порталах: игра там по умолчанию англоязычная, и заголовок вкладки тоже. */
export const PORTAL_TITLE = "Lena's Cafe";

// SDK встаёт в <head> до кода игры: GamePix требует загрузиться раньше всякого
// localStorage, GameMonetize читает SDK_OPTIONS при загрузке.
const SDK_TAGS: Record<string, string> = {
  crazygames: `<script src="https://sdk.crazygames.com/crazygames-sdk-v3.js"></script>`,
  gamepix: `<script>window.GamePixConfig={lifecycle:'manual'};</script>\n    <script src="https://integration.gamepix.com/sdk/v3/gamepix.sdk.js"></script>`,
  y8: `<script src="https://cdn.y8.com/minimal-sdk/2-0/y8.min.js" async></script>`,
  gamemonetize: `<script>window.SDK_OPTIONS={gameId:${JSON.stringify(ids.gamemonetizeGame)},onEvent:function(e){window.__gmEvent&&window.__gmEvent(e.name);}};</script>\n    <script src="https://api.gamemonetize.com/sdk.js" id="gamemonetize-sdk" async></script>`,
};

export default defineConfig(({ mode }) => {
  // android — обёртка для Google Play (docs/vypusk-google-play.md): без SDK, рекламы и внешней аналитики.
  const android = mode === 'android';
  const platform = PLATFORMS.includes(mode) ? mode : 'none';
  if (platform === 'y8' && !(ids.y8App && ids.y8Game)) console.warn('\n!!! release/ids.json: нет y8App / y8Game — реклама Y8 не придёт\n');
  if (platform === 'gamemonetize' && !ids.gamemonetizeGame) console.warn('\n!!! release/ids.json: нет gamemonetizeGame — реклама GameMonetize не придёт\n');
  if (platform === 'crazygames' && !(ids.bytebrewApp && ids.bytebrewKey)) console.warn('\n!!! release/ids.local.json: нет bytebrewApp / bytebrewKey — аналитика ByteBrew выключена (docs/analitika.md)\n');
  else if (platform === 'crazygames' && !ids.privacyContact) console.warn('\n!!! release/ids.json: нет privacyContact — игроку некуда написать об удалении данных\n');
  return {
  // Портал отдаёт игру из своей подпапки, адрес которой заранее не знаем: пути — относительные.
  base: platform === 'none' && !android ? '/' : './',
  plugins: [
    react(),
    tailwindcss(),
    {
      // Файл из `?url` сборщик кладёт в сборку, даже если ветка с ним вырезана. GamePix запрещает
      // внешнюю аналитику — на всех площадках, кроме CrazyGames, вместо SDK ByteBrew пустышка.
      name: 'no-bytebrew',
      enforce: 'pre' as const,
      resolveId: (id: string) => (platform !== 'crazygames' && id.includes('ByteBrewSDK') ? '\0no-sdk' : null),
      load: (id: string) => (id === '\0no-sdk' ? 'export default "";' : null),
    },
    {
      name: 'platform-sdk',
      transformIndexHtml(html: string) {
        // Обёртка: без viewport-fit=cover отступы под строку состояния, вырез и жесты ставит сам
        // Capacitor (SystemBars), одинаково на всех экранах игры. Масштаб щипком в приложении не нужен.
        if (android) return html.replace('<!--sdk-->', '').replace('initial-scale=1.0, viewport-fit=cover', 'initial-scale=1.0, maximum-scale=1.0, user-scalable=no');
        if (platform === 'none') return html.replace('<!--sdk-->', '');
        return html.replace('<title>Кафе Лены</title>', `<title>${PORTAL_TITLE}</title>`).replace('<!--sdk-->', SDK_TAGS[platform]);
      },
    },
  ],
  // Версия показывается игроку (настройки, стартовый экран): по скриншоту видно, какую сборку тестировали.
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __PLATFORM__: JSON.stringify(platform),
    __ANDROID__: JSON.stringify(android),
    __PLATFORM_IDS__: JSON.stringify({
      ...(platform === 'y8' && { y8App: ids.y8App, y8Game: ids.y8Game }),
      ...(platform === 'crazygames' && { bytebrewApp: ids.bytebrewApp, bytebrewKey: ids.bytebrewKey }),
      privacyContact: ids.privacyContact,
    }),
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, '.'),
    },
  },
  // Игра подгружается после SDK (src/main.tsx): без списка dev-сервер находит эти библиотеки
  // на ходу, пересобирает и роняет открытую страницу — и проверку вместе с ней.
  optimizeDeps: { include: ['react', 'react-dom', 'react-dom/client', 'motion/react', 'lucide-react'] },
  build: {
    outDir: android ? 'release/android/build' : platform === 'none' ? 'dist' : `release/${platform}/build`,
    emptyOutDir: true,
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
    watch: { ignored: ['**/art/**', '**/qa-shots/**', '**/dist/**', '**/.ya-test/**', '**/release/**', '**/promo/**'] },
  },
  };
});
