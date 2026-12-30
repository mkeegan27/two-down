import { render } from 'preact';
import '@two-down/ui/styles.css';
import { App } from './App';
import { arrive, goHome, inLab, labInHistory, labPlace, linkedLabInHistory } from './lab/path';
import { keepHistory } from './lib/history';
import { reopenLab } from './lib/lab';
import { watchSound } from './lib/sound';
import { watchTheme } from './lib/theme';
import { smoothScreens } from './lib/transition';
import { watchVisits } from './lib/visits';
import { gameOpened, init, leaveScreen, place, placeInHistory, reopenPage, screen } from './store';
import './styles/game.css';
import './styles/sideways.css';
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
  keepHistory({ here: linkedLabInHistory(), leave: goHome, reopen: arrive });
  smoothScreens(labPlace, () => null);
  clearBoot();
  render(<Lab />, root);
} else {
  init();
  keepHistory({
    here: () => (screen.value === 'lab' ? labInHistory() : placeInHistory()),
    leave: leaveScreen,
    reopen: () => {
      if (inLab()) reopenLab();
      else reopenPage();
    },
  });
  smoothScreens(() => (place.value === 'lab' ? labPlace() : place.value), gameOpened);
  clearBoot();
  render(<App />, root);
}
