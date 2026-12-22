import { render } from 'preact';
import '@two-down/ui/styles.css';
import { App } from './App';
import { watchTheme } from './lib/theme';
import { init } from './store';
import './styles/game.css';

const root = document.getElementById('app');
if (!root) throw new Error('Missing #app root element');

watchTheme();
init();
render(<App />, root);
