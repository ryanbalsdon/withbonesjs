// Makes the demo page work. Each section of the page has its part here, in the same order.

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

tag.oninput = () => {
  clearTimeout(typing);
  typing = setTimeout(showTag, 300);
};
tag.value = `<with-bones
  src="sunbinder.json"
  animation="idle"
  style="width: 100%"
></with-bones>`;
showTag();

// ---- Swap the skin. The page shows the script that does that, so this only has the animations ----

const dino = find<WithBonesElement>('#dino');
const wardrobe = find<HTMLFormElement>('[name=wardrobe]');
const animations = wardrobe.elements.namedItem('animation') as RadioNodeList;

for (const choice of wardrobe.querySelectorAll<HTMLInputElement | HTMLButtonElement>('[name=animation]'))
  choice.onclick = () => dino.setAnimation(choice.value);
dino.onfinish = () => dino.setAnimation(animations.value); // the loop that is still checked

// ---- Drag through time ----

const desk = find<WithBonesElement>('#desk');
const slider = find<HTMLInputElement>('#time');
const toggle = find('#toggle');

let frame = 0;

function follow(): void {
  const playing = !desk.paused;
  if (desk.duration > 0) slider.max = String(desk.duration);
  slider.value = String(desk.currentTime);
  find('#clock').textContent = `${desk.currentTime.toFixed(2)} s`;
  toggle.textContent = playing ? 'Pause' : 'Play';
  cancelAnimationFrame(frame);
  if (playing) frame = requestAnimationFrame(follow);
}

toggle.onclick = () => {
  if (desk.paused) desk.play();
  else desk.pause();
  follow();
};
slider.oninput = () => {
  desk.pause();
  desk.currentTime = Number(slider.value);
  follow();
};
find('#approve').onclick = () => {
  desk.setAnimation('click');
  desk.play();
  follow();
};
desk.onfinish = () => {
  desk.setAnimation('idle');
  follow();
};
follow();
