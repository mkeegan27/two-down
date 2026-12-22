import { render } from 'preact';
import '@two-down/ui/styles.css';
import '../styles/game.css';
import './bump.css';
import { watchTheme } from '../lib/theme';
import { join } from './room';
import { Bump } from './Bump';

const root = document.getElementById('app');
if (!root) throw new Error('Missing #app root element');

watchTheme();
join();
render(<Bump />, root);
