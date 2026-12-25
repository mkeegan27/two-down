import { render } from 'preact';
import '@two-down/ui/styles.css';
import { App } from './App';
import { labPlace } from './lab/path';
import { watchLab } from './lib/lab';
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
  // Experiments, in a file of their own.
  const { Lab } = await import('./lab/Lab');
  smoothScreens(labPlace, () => null);
  clearBoot();
  render(<Lab />, root);
} else {
  init();
  watchLab();
  smoothScreens(() => (place.value === 'lab' ? labPlace() : place.value), gameOpened);
  clearBoot();
  render(<App />, root);
}
