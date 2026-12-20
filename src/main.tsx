import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import { bootCrazyGames } from './services/crazygames';
import { PLATFORM } from './services/platform';
// Шрифты лежат в бандле, а не на Google Fonts: игра должна работать без внешних запросов.
import '@fontsource-variable/nunito/wght.css';
import '@fontsource-variable/lora/wght.css';
import '@fontsource-variable/lora/wght-italic.css';
import '@fontsource-variable/playfair-display/wght.css';
import '@fontsource-variable/playfair-display/wght-italic.css';
import './index.css';

// Игра грузится после SDK CrazyGames: язык и сохранение читаются при загрузке модулей,
// а прогресс игрока там приходит вместе с init(). На остальных площадках ждать нечего.
async function start() {
  if (PLATFORM === 'crazygames') await bootCrazyGames();
  // Словарь — до игры: данные комнат и сюжет переводятся один раз, при загрузке модулей.
  const { LANG, loadDict } = await import('./i18n');
  await loadDict();
  if (LANG !== 'ru') document.title = "Lena's Cafe"; // заголовок вкладки; в самой игре названия нет
  // Адаптер аналитики — до игры: первое же событие (session_start) должно его застать.
  (await import('./analyticsAdapters')).initAnalyticsAdapters();
  const { default: App } = await import('./App.tsx');
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
void start();
