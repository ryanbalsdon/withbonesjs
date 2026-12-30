import type { WithBonesElement } from '../src/index.ts';
import '../src/index.ts';

function find<T extends HTMLElement>(selector: string): T {
  const found = document.querySelector<T>(selector);
  if (!found) throw new Error(`There is no ${selector}`);
  return found;
}

// ---- Show the real code, so that it cannot differ from what runs ----

/** One attribute on each line. */
function markupOf(element: Element): string {
  const attributes = [...element.attributes]
    .filter(({ name }) => name !== 'id' && name !== 'class')
    .map(({ name, value }) => (value ? `${name}="${value}"` : name));
  return `<with-bones\n  ${attributes.join('\n  ')}\n></with-bones>`;
}

function ruleFor(selector: string): string {
  for (const sheet of document.styleSheets)
    for (const rule of sheet.cssRules)
      if (rule instanceof CSSStyleRule && rule.selectorText === selector)
        return rule.cssText.replace(/([{;]) (?!})/g, '$1\n  ').replace(/ }$/, '\n}');
  return '';
}

for (const pre of document.querySelectorAll('pre')) {
  const { markup, rule, script } = pre.dataset;
  if (markup) pre.textContent = markupOf(find(markup));
  if (rule) pre.textContent = ruleFor(rule);
  if (script) pre.textContent = find(script).textContent.trim();
}

const lessMotion = matchMedia('(prefers-reduced-motion: reduce)');
const showStill = () => {
  find('#still').hidden = !lessMotion.matches;
};
lessMotion.addEventListener('change', showStill);
showStill();

// ---- Change the tag ----

const presets: Record<string, string> = {
  Magician: '<with-bones\n  src="sunbinder.json"\n  animation="idle"\n  style="width: 100%"\n></with-bones>',
  'Just the skull':
    '<with-bones\n  src="bonecurl.json"\n  animation="idle"\n  viewbox="660 20 480 440"\n  style="width: 380px"\n></with-bones>',
  'Play once':
    '<with-bones\n  src="sunbinder.json"\n  animation="idle"\n  loop="false"\n  viewbox="440 150 2100 950"\n  style="width: 440px"\n></with-bones>',
  'At rest': '<with-bones\n  src="thegrind.json"\n  style="width: 440px"\n></with-bones>',
};

const tag = find<HTMLTextAreaElement>('#tag');
const note = find('#tag-note');
let typing: ReturnType<typeof setTimeout> | undefined;

function showTag(): void {
  const page = new DOMParser().parseFromString(tag.value, 'text/html');
  const parsed = page.querySelector('with-bones');
  if (!parsed) {
    note.textContent = 'There is no <with-bones> tag in this.';
    return;
  }
  const element = document.createElement('with-bones');
  element.addEventListener('load', () => {
    note.textContent = `Loaded. Animations in this file: ${element.animations.join(', ') || 'none'}.`;
  });
  element.addEventListener('finish', () => {
    note.textContent = 'Finished.';
  });
  element.addEventListener('error', (event) => {
    event.preventDefault();
    note.textContent = event.message;
  });
  for (const { name, value } of parsed.attributes)
    if (!name.startsWith('on')) element.setAttribute(name, value);
  find('#tag-stage').replaceChildren(element);
}

function choose(markup: string): void {
  tag.value = markup;
  showTag();
}

for (const [name, markup] of Object.entries(presets)) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = name;
  button.onclick = () => choose(markup);
  find('#presets').append(button);
}
tag.oninput = () => {
  clearTimeout(typing);
  typing = setTimeout(showTag, 300);
};
choose(presets.Magician ?? '');

// ---- Drag through time ----

const desk = find<WithBonesElement>('#desk');
const slider = find<HTMLInputElement>('#time');
const toggle = find('#toggle');

function follow(): void {
  const playing = !desk.paused && !desk.ended;
  slider.value = String(desk.currentTime);
  find('#clock').textContent = `${desk.currentTime.toFixed(2)} s`;
  toggle.textContent = playing ? 'Pause' : 'Play';
  if (playing) requestAnimationFrame(follow);
}

toggle.onclick = () => {
  if (desk.paused || desk.ended) desk.play();
  else desk.pause();
  follow();
};
slider.oninput = () => {
  desk.pause();
  desk.currentTime = Number(slider.value);
  follow();
};
desk.addEventListener('finish', follow);
