import { render } from 'preact';
import '@two-down/ui/styles.css';
import { App } from './App';
import { watchTheme } from './lib/theme';
import { smoothScreens } from './lib/transition';
import { gameOpened, init, place } from './store';
import './styles/game.css';

const root = document.getElementById('app');
if (!root) throw new Error('Missing #app root element');

watchTheme();
// The logo that stood in while this loaded.
const clearBoot = () => document.getElementById('boot')?.remove();
if (/^\/lab(\/|$)/.test(location.pathname)) {
  // Experiments, in a file of their own that players never download.
  const { Lab, labPlace } = await import('./lab/Lab');
  smoothScreens(labPlace, () => null);
  clearBoot();
  render(<Lab />, root);
} else {
  init();
  smoothScreens(() => place.value, gameOpened);
  clearBoot();
  render(<App />, root);
}
