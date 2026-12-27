import { render } from 'preact';
import '@two-down/ui/styles.css';
import { App } from './App';
import { inLab, labPlace } from './lab/path';
import { watchLab } from './lib/lab';
import { watchSound } from './lib/sound';
import { watchTheme } from './lib/theme';
import { smoothScreens } from './lib/transition';
import { watchVisits } from './lib/visits';
import { gameOpened, init, place } from './store';
import './styles/game.css';
import './styles/wood.css';

const root = document.getElementById('app');
if (!root) throw new Error('Missing #app root element');

watchTheme();
watchSound();
watchVisits();
// The logo that stood in while this loaded.
const clearBoot = () => document.getElementById('boot')?.remove();
if (inLab()) {
  // Down to one and the experiments, in a file of their own.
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
