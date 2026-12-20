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
  const { default: App } = await import('./App.tsx');
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
void start();
