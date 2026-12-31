import './styles/main.css';
import './styles/navigator.css';
import './styles/workshop.css';
import './styles/armory.css';
import './styles/evolution.css';
import './styles/rebirth.css';
import './styles/evolution-shell.css';
import './styles/breach-shell.css';
import './styles/breach-story.css';
import { Game } from './core/Game.js';

const canvas = document.querySelector('#game-canvas');
const uiRoot = document.querySelector('#app');

if (!canvas || !uiRoot) {
  throw new Error('[Bootstrap] Required canvas or UI root is missing.');
}

const game = new Game({ canvas, uiRoot });

game.boot().catch((error) => {
  console.error('[Bootstrap] Critical startup failure.', error);
  uiRoot.innerHTML = `
    <main class="fatal-error">
      <p class="eyebrow">КРИТИЧЕСКАЯ ОШИБКА</p>
      <h1>Нулевая решётка не отвечает</h1>
      <p data-error-detail></p>
      <button type="button">Повторить загрузку</button>
    </main>`;
  uiRoot.querySelector('[data-error-detail]').textContent = String(error?.message ?? error);
  uiRoot.querySelector('button').addEventListener('click', () => location.reload());
});

window.addEventListener('beforeunload', () => game.dispose(), { once: true });

