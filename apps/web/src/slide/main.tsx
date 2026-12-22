import { render } from 'preact';
import '@two-down/ui/styles.css';
import '../styles/game.css';
import './slide.css';
import { watchTheme } from '../lib/theme';
import { join } from './room';
import { Slide } from './Slide';

const root = document.getElementById('app');
if (!root) throw new Error('Missing #app root element');

watchTheme();
join();
render(<Slide />, root);
