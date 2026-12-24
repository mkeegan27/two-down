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
init();
smoothScreens(() => place.value, gameOpened);
// The logo that stood in while this loaded.
document.getElementById('boot')?.remove();
render(<App />, root);
