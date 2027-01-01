import '@fontsource/abril-fatface/latin-400.css';
import '@fontsource-variable/figtree/index.css';
import './ui/css/base.css';
import './ui/css/machine.css';
import './ui/css/hub.css';
import './ui/css/bar.css';
import './ui/css/picker.css';
import './ui/css/table.css';
import './ui/css/sheets.css';
import './ui/css/rooms.css';
import './ui/css/you.css';
import './ui/css/side.css';
import { App } from './game/app';
import { h } from './ui/dom';

const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
const ui = document.querySelector<HTMLElement>('#ui')!;

if (document.createElement('canvas').getContext('webgl2')) {
  new App(canvas, ui);
} else {
  document.querySelector('#opening')?.remove();
  ui.append(h('p', { class: 'no-3d' }, 'This game needs WebGL 2, which is off in this browser.'));
}
