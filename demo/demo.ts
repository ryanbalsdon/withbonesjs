import { stage } from '../src/element.ts';
import type { WithBonesElement } from '../src/index.ts';
import '../src/index.ts';

const samples = [
  { src: 'bonecurl.json', alt: 'A skeleton flexing its arm' },
  { src: 'sunbinder.json', alt: 'A magician throwing a ball of fire', viewbox: '-96 -211 2304 1171' },
  { src: 'thegrind.json', alt: 'A dwarf writing at a workbench' },
];

function find<T extends HTMLElement>(selector: string): T {
  const found = document.querySelector<T>(selector);
  if (!found) throw new Error(`There is no ${selector}`);
  return found;
}

function make(index: number, loop: boolean): WithBonesElement {
  const element = document.createElement('with-bones');
  const sample = samples[index % samples.length];
  for (const [name, value] of Object.entries(sample ?? {})) element.setAttribute(name, value);
  element.setAnimation('idle', { loop });
  return element;
}

// ---- Play once ----

const once = samples.map((_, i) => {
  const element = make(i, false);
  const caption = document.createElement('figcaption');
  caption.textContent = 'Playing';
  element.onfinish = () => {
    caption.textContent = 'Finished';
  };
  const figure = document.createElement('figure');
  figure.append(element, caption);
  find('#once').append(figure);
  return { element, caption };
});

find('#replay').onclick = () => {
  for (const { element, caption } of once) {
    element.setAnimation('idle', { loop: false });
    caption.textContent = 'Playing';
  }
};

// ---- Click to play ----

const clickable = make(0, false);
clickable.setAnimation(null);
clickable.onclick = () => clickable.setAnimation('idle', { loop: false });
clickable.onfinish = () => clickable.setAnimation(null);
find('#click').append(clickable);

// ---- Take WebGL away ----

let newest: WebGL2RenderingContext | null = null;
if (typeof OffscreenCanvas !== 'undefined') {
  const getContext = OffscreenCanvas.prototype.getContext;
  OffscreenCanvas.prototype.getContext = function (this: OffscreenCanvas, ...args: unknown[]) {
    newest = Reflect.apply(getContext, this, args);
    return newest;
  } as typeof getContext;
}
find('#take').onclick = () => newest?.getExtension('WEBGL_lose_context')?.loseContext();

// ---- How many? ----

const field = find('#field');
for (const button of document.querySelectorAll<HTMLElement>('[data-add]'))
  button.onclick = () => {
    const { checked } = find<HTMLInputElement>('#looping');
    field.append(...Array.from({ length: Number(button.dataset.add) }, (_, i) => make(i, checked)));
  };
find('#clear').onclick = () => field.replaceChildren();

// ---- The meter ----

let frames = 0;
let milliseconds = 0;
let pictures = 0;
let since = performance.now();
let waiting = false;

// Only after something happened, so that the meter does not keep the page busy.
stage.onframe = (drawn, ms) => {
  frames++;
  milliseconds += ms;
  pictures = drawn;
  if (waiting) return;
  waiting = true;
  setTimeout(show, 250);
};

function show(): void {
  waiting = false;
  const now = performance.now();
  const running = stage.isRunning;
  const { renderer } = stage;
  const values = {
    'Frame loop': running ? 'running' : 'stopped',
    'Frames per second': running ? ((frames * 1000) / (now - since)).toFixed(0) : '0',
    'Script per frame': running ? `${(milliseconds / Math.max(frames, 1)).toFixed(1)} ms` : 'none',
    Elements: document.querySelectorAll('with-bones').length,
    'Drawn per frame': running ? pictures : 0,
    'Drawing with': renderer.kind === 'canvas2d' ? 'Canvas 2D' : 'WebGL',
    'WebGL contexts': renderer.hasContext ? 1 : 0,
    Textures: renderer.textureCount,
  };
  frames = milliseconds = 0;
  since = now;
  find('#meter').innerHTML = Object.entries(values)
    .map(([name, value]) => `<div><span>${name}</span><b>${value}</b></div>`)
    .join('');
}
show();
