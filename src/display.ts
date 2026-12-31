// What is inside an element on the page: a canvas for the sprite, and a placeholder until there is one.

import type { Size } from './view.ts';

export class Display {
  readonly #element: HTMLElement;
  readonly #root: ShadowRoot;
  readonly #canvas = document.createElement('canvas');
  /** Shows what the page put inside the element, or else the poster. */
  readonly #placeholder = document.createElement('slot');
  readonly #poster = document.createElement('img');
  /** As wide as the sprite is without any CSS. Browsers let a column be narrower than an SVG, as with images. */
  readonly #sizer = document.createElementNS('http://www.w3.org/2000/svg', 'svg');

  constructor(element: HTMLElement) {
    this.#element = element;
    this.#root = element.attachShadow({ mode: 'open' });
    this.#root.adoptedStyleSheets = [baseStyle()];
    this.#sizer.style.width = '0';
    this.#canvas.setAttribute('part', 'canvas');
    this.#poster.setAttribute('part', 'poster');
    this.#poster.alt = '';
    this.#placeholder.append(this.#poster);
    this.#root.append(this.#sizer, this.#canvas, this.#placeholder);
    this.setPoster(null);
    this.empty();
  }

  showPlaceholder(): void {
    this.#placeholder.hidden = false;
    this.#canvas.hidden = true;
  }

  showCanvas(): void {
    this.#placeholder.hidden = true;
    this.#canvas.hidden = false;
  }

  setPoster(url: string | null): void {
    this.#poster.hidden = url === null;
    if (url === null) this.#poster.removeAttribute('src');
    else this.#poster.src = url;
  }

  /** Gives the element this shape, and this size unless the page's CSS says otherwise. */
  setSize({ width, height }: Size): void {
    this.#root.adoptedStyleSheets = [baseStyle(), shapeStyle(width, height)];
    this.#sizer.style.width = `${Math.round(width)}px`;
  }

  /**
   * Makes the canvas fit the element, with at most this many pixels for each CSS pixel. It does not get larger
   * than `most`, and the browser stretches it from there. Returns null if the element has no size.
   */
  fitCanvas(maxSharpness: number, most: Size): CanvasRenderingContext2D | null {
    const { clientWidth, clientHeight } = this.#element;
    if (clientWidth === 0 || clientHeight === 0) return null;
    const sharpness = Math.min(devicePixelRatio, maxSharpness);
    const width = Math.max(1, Math.round(Math.min(clientWidth * sharpness, most.width)));
    const height = Math.max(1, Math.round(Math.min(clientHeight * sharpness, most.height)));
    // Setting them clears the canvas, even to the same size.
    if (this.#canvas.width !== width) this.#canvas.width = width;
    if (this.#canvas.height !== height) this.#canvas.height = height;
    return this.#canvas.getContext('2d');
  }

  get pixels(): number {
    return this.#canvas.width * this.#canvas.height;
  }

  /** Gives back the canvas's memory. */
  empty(): void {
    this.#canvas.width = 0;
    this.#canvas.height = 0;
  }
}

// ---- Styles, which are shared by every element ----

const BASE = `
  :host { display: inline-block; position: relative; overflow: hidden; }
  :host([hidden]) { display: none; }
  svg { display: block; height: 0; max-width: 100%; }
  canvas, img, ::slotted(img) { position: absolute; inset: 0; width: 100%; height: 100%; }
  img, ::slotted(img) { object-fit: contain; }
  [hidden] { display: none; }`;

const styles = new Map<string, CSSStyleSheet>();

function baseStyle(): CSSStyleSheet {
  return styleOf(BASE);
}

// Not the element's own style attribute, so that the page's CSS can override it.
function shapeStyle(width: number, height: number): CSSStyleSheet {
  return styleOf(`:host { aspect-ratio: ${width} / ${height}; }`);
}

function styleOf(css: string): CSSStyleSheet {
  let style = styles.get(css);
  if (!style) {
    style = new CSSStyleSheet();
    style.replaceSync(css);
    styles.set(css, style);
  }
  return style;
}
