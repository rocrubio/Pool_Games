import '@fontsource/abril-fatface/latin-400.css';
import '@fontsource-variable/figtree/index.css';
import './ui/styles.css';
import { App } from './game/app';
import { h } from './ui/dom';

const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
const ui = document.querySelector<HTMLElement>('#ui')!;

if (document.createElement('canvas').getContext('webgl2')) {
  new App(canvas, ui);
} else {
  ui.append(
    h(
      'div',
      { class: 'cover' },
      h('p', { class: 'panel menu' }, 'This game needs WebGL 2, which is off in this browser.'),
    ),
  );
}
