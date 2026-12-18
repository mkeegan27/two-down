import { render } from 'preact';
import { App } from './App';
import { init } from './store';
import './styles/tokens.css';
import './styles/global.css';
import './styles/game.css';

const root = document.getElementById('app');
if (!root) throw new Error('Missing #app root element');

init();
render(<App />, root);
