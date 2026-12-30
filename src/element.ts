import { type Animation, type Asset, loadAsset } from './assets.ts';
import type { Picture } from './picture.ts';
import { type Actor, Stage } from './stage.ts';
import { parseViewbox, type View } from './view.ts';

export { setWasmUrl } from './wasm.ts';

/** @internal The frame loop that every element shares. */
export const stage: Stage = new Stage();

export interface PlayOptions {
  /** Whether to start again at the end. Without this, the `loop` attribute decides, and then the file. */
  loop?: boolean;
}

export interface WithBonesEventMap extends HTMLElementEventMap {
  /** An animation that does not loop reached its end, and its last picture is on screen. */
  finish: Event;
}

const NEAR_THE_SCREEN = '100px';
const SHARPEST = 2; // canvas pixels for each CSS pixel

// So that the module can be imported on a server, where there is no HTMLElement.
const Base = (globalThis.HTMLElement ?? class {}) as typeof HTMLElement;

/**
 * Shows an animated With Bones sprite, much like an image.
 *
 * ```html
 * <with-bones src="skeleton.json" animation="wave" alt="A skeleton waving"></with-bones>
 * ```
 */
export class WithBonesElement extends Base {
  static readonly observedAttributes = ['src', 'animation', 'loop', 'viewbox', 'alt', 'poster', 'paused'];

  /** Called when an animation that does not loop ends. The same as listening for `finish`. */
  onfinish: ((this: WithBonesElement, event: Event) => unknown) | null = null;

  readonly #canvas: HTMLCanvasElement;
  readonly #placeholder: HTMLSlotElement;
  readonly #poster: HTMLImageElement;
  readonly #sizer: HTMLElement;
  readonly #internals: ElementInternals;
  #asset: Asset | null = null;
  /** Goes up each time that src changes, so that a slow file cannot replace a newer one. */
  #request = 0;
  #view: View | null = null;
  #time = 0;
  #playing = true;
  #ended = false;
  #justEnded = false;
  #stale = true;
  #onScreen = false;
  /** From setAnimation. The attribute decides if it is undefined. */
  #loop: boolean | undefined;

  // The stage's view of this element. It is separate so that these are not public.
  readonly #actor: Actor;

  constructor() {
    super();
    this.#internals = this.attachInternals();
    this.#internals.role = 'img';
    const root = this.attachShadow({ mode: 'open' });
    root.adoptedStyleSheets = [baseStyle()];
    this.#sizer = document.createElement('div');
    this.#sizer.className = 'sizer';
    this.#canvas = document.createElement('canvas');
    this.#canvas.width = this.#canvas.height = 0;
    this.#canvas.setAttribute('part', 'canvas');
    this.#poster = document.createElement('img');
    this.#poster.alt = '';
    this.#poster.hidden = true;
    this.#poster.setAttribute('part', 'poster');
    this.#placeholder = document.createElement('slot');
    this.#placeholder.append(this.#poster);
    root.append(this.#sizer, this.#canvas, this.#placeholder);

    const self = this;
    this.#actor = {
      get asset() {
        return self.#asset;
      },
      get needsDrawing() {
        return self.#stale || self.#isMoving;
      },
      get isMoving() {
        return self.#isMoving;
      },
      advance: (seconds) => this.#advance(seconds),
      prepare: () => this.#prepare(),
      afterFrame: () => this.#afterFrame(),
      failed: (error) => this.#fail(error),
    };
  }

  // ---- What to show ----

  /** The URL of the sprite's JSON file. Its image is found from there. */
  get src(): string {
    const src = this.getAttribute('src');
    return src === null ? '' : new URL(src, this.baseURI).href;
  }
  set src(url: string) {
    this.setAttribute('src', url);
  }

  /** The animation that is chosen, or null for the layout. Setting it is the same as `setAnimation(name)`. */
  get animation(): string | null {
    return this.getAttribute('animation');
  }
  set animation(name: string | null) {
    this.setAnimation(name);
  }

  /** The names of the animations in the file. Empty until it is loaded. */
  get animations(): string[] {
    return [...(this.#asset?.animations.keys() ?? [])];
  }

  /** Whether the file and its image are loaded. */
  get loaded(): boolean {
    return this.#asset !== null;
  }

  /**
   * Plays another animation from its start, even if it is the one that is playing now. Null shows the layout.
   * If the element is paused, it shows the first picture and waits for `play()`.
   */
  setAnimation(name: string | null, options: PlayOptions = {}): void {
    if (name === this.animation) this.#restart();
    else if (name === null) this.removeAttribute('animation');
    else this.setAttribute('animation', name);
    this.#loop = options.loop; // last, because changing the attribute resets it
  }

  // ---- Playing ----

  /** Goes on from where it was paused, or starts again if it had ended. */
  play(): void {
    if (this.#ended) this.#restart();
    this.#playing = true;
    this.#wake();
  }

  /** Keeps showing the current picture. */
  pause(): void {
    this.#playing = false;
  }

  get paused(): boolean {
    return !this.#playing;
  }

  /** Whether an animation that does not loop has reached its end. */
  get ended(): boolean {
    return this.#ended;
  }

  /** Whether the current animation starts again at its end. Setting it writes the `loop` attribute. */
  get loop(): boolean {
    if (this.#loop !== undefined) return this.#loop;
    const loop = this.getAttribute('loop');
    return loop === null ? (this.#current?.looping ?? false) : loop !== 'false';
  }
  set loop(loop: boolean) {
    this.setAttribute('loop', String(loop));
  }

  /** The length of the current animation in seconds, or 0 without one. */
  get duration(): number {
    return this.#current?.length ?? 0;
  }

  /** In seconds. */
  get currentTime(): number {
    return this.#time;
  }
  set currentTime(seconds: number) {
    if (!Number.isFinite(seconds)) throw new TypeError('currentTime has to be a finite number');
    this.#time = Math.max(0, this.#asset ? Math.min(seconds, this.duration) : seconds);
    this.#ended = this.#justEnded = false;
    this.#redraw();
  }

  // ---- The rest of the attributes ----

  /** The part to show, as `"x y width height"` in pixels of the sprite's image. Empty shows all of it. */
  get viewbox(): string {
    return this.getAttribute('viewbox') ?? '';
  }
  set viewbox(text: string) {
    this.setAttribute('viewbox', text);
  }

  /** What the picture shows, for people who cannot see it. */
  get alt(): string {
    return this.getAttribute('alt') ?? '';
  }
  set alt(text: string) {
    this.setAttribute('alt', text);
  }

  /** An image to show until the sprite is ready, and if it cannot be loaded. */
  get poster(): string {
    return this.getAttribute('poster') ?? '';
  }
  set poster(url: string) {
    this.setAttribute('poster', url);
  }

  override addEventListener<K extends keyof WithBonesEventMap>(
    type: K,
    listener: (this: WithBonesElement, event: WithBonesEventMap[K]) => unknown,
    options?: boolean | AddEventListenerOptions,
  ): void;
  override addEventListener(
    type: string,
    listener: EventListenerOrEventListenerObject,
    options?: boolean | AddEventListenerOptions,
  ): void;
  override addEventListener(
    type: string,
    listener: EventListenerOrEventListenerObject,
    options?: boolean | AddEventListenerOptions,
  ): void {
    super.addEventListener(type, listener, options);
  }

  // ---- Called by the browser ----

  connectedCallback(): void {
    nearScreen().observe(this);
    sizes().observe(this);
    reducedMotion().addEventListener('change', this.#redraw);
  }

  disconnectedCallback(): void {
    nearScreen().unobserve(this);
    sizes().unobserve(this);
    reducedMotion().removeEventListener('change', this.#redraw);
    this.#setOnScreen(false);
  }

  attributeChangedCallback(name: string, before: string | null, now: string | null): void {
    if (name === 'src') {
      void this.#load();
      return;
    }
    if (before === now) return;
    switch (name) {
      case 'animation':
        this.#loop = undefined;
        this.#restart();
        break;
      case 'loop':
        this.#loop = undefined;
        this.#wake();
        break;
      case 'paused':
        if (now === null) this.play();
        else this.pause();
        break;
      case 'viewbox':
        this.#layOut();
        break;
      case 'alt':
        this.#internals.role = now === '' ? 'presentation' : 'img'; // like an image, empty means decoration
        this.#internals.ariaLabel = now;
        break;
      case 'poster':
        this.#poster.hidden = now === null;
        if (now === null) this.#poster.removeAttribute('src');
        else this.#poster.src = now;
        break;
    }
  }

  /** @internal Called when it comes near the screen or leaves it. */
  static setOnScreen(element: WithBonesElement, onScreen: boolean): void {
    element.#setOnScreen(onScreen);
  }

  /** @internal Called when its size changes. */
  static resized(element: WithBonesElement): void {
    element.#redraw();
  }

  // ---- Helpers ----

  async #load(): Promise<void> {
    const request = ++this.#request;
    this.#asset = null;
    this.#placeholder.hidden = false;
    this.#canvas.hidden = true;
    this.#restart();
    if (!this.getAttribute('src')) return;
    let asset: Asset;
    try {
      asset = await loadAsset(this.src);
    } catch (error) {
      if (request === this.#request) this.#fail(error);
      return;
    }
    if (request !== this.#request) return;
    this.#asset = asset;
    this.#time = Math.min(this.#time, this.duration);
    this.#layOut();
    this.#warnAboutAnimation();
    this.dispatchEvent(new Event('load'));
  }

  #fail(error: unknown): void {
    this.#asset = null;
    this.#placeholder.hidden = false;
    this.#canvas.hidden = true;
    const message = error instanceof Error ? error.message : String(error);
    if (this.dispatchEvent(new ErrorEvent('error', { error, message, cancelable: true })))
      console.error(`<with-bones> ${message}`);
  }

  #warnAboutAnimation(): void {
    const name = this.animation;
    if (name === null || !this.#asset || this.#current) return;
    const others = this.animations.map((other) => `"${other}"`).join(', ') || 'none';
    console.warn(`<with-bones> ${this.src} has no animation "${name}". It has: ${others}`);
  }

  get #current(): Animation | undefined {
    const name = this.animation;
    return name === null ? undefined : this.#asset?.animations.get(name);
  }

  get #isMoving(): boolean {
    if (!this.#playing || this.#ended || this.duration === 0) return false;
    // One that loops stays still for people who prefer that. Others go straight to their end.
    return !(this.loop && reducedMotion().matches);
  }

  #restart(): void {
    this.#time = 0;
    this.#ended = this.#justEnded = false;
    this.#warnAboutAnimation();
    this.#redraw();
  }

  readonly #redraw = (): void => {
    this.#stale = true;
    this.#wake();
  };

  #wake(): void {
    if (this.#onScreen && this.#asset) stage.wake();
  }

  /** Works out which part to show, and how large it is without any CSS. */
  #layOut(): void {
    const asset = this.#asset;
    if (!asset) return;
    this.#view = parseViewbox(this.getAttribute('viewbox'), asset.imageSize) ?? asset.wholeView;
    const root = this.shadowRoot as ShadowRoot;
    root.adoptedStyleSheets = [baseStyle(), ratioStyle(this.#view.width, this.#view.height)];
    this.#sizer.style.width = `${Math.round(this.#view.width * asset.imageSize.width)}px`;
    this.#redraw();
  }

  #setOnScreen(onScreen: boolean): void {
    if (this.#onScreen === onScreen) return;
    this.#onScreen = onScreen;
    if (onScreen) {
      this.#stale = true;
      stage.add(this.#actor);
    } else {
      stage.remove(this.#actor);
      this.#canvas.width = this.#canvas.height = 0; // gives back its memory
    }
  }

  #advance(seconds: number): void {
    if (!this.#isMoving) return;
    const { duration, loop } = this;
    this.#time += seconds;
    if (loop) this.#time %= duration;
    else if (this.#time >= duration || reducedMotion().matches) {
      this.#time = duration;
      this.#ended = this.#justEnded = true;
    }
  }

  #prepare(): Picture | null {
    this.#stale = false;
    const asset = this.#asset;
    const view = this.#view;
    const context = this.#canvas.getContext('2d');
    const sharpness = Math.min(devicePixelRatio, SHARPEST);
    const width = Math.round(this.clientWidth * sharpness);
    const height = Math.round(this.clientHeight * sharpness);
    if (!asset || !view || !context || !width || !height) return null;
    if (this.#canvas.width !== width) this.#canvas.width = width;
    if (this.#canvas.height !== height) this.#canvas.height = height;
    // At its very end, an animation that the file says is looping would be back at its start.
    const atEnd = this.duration > 0 && this.#time >= this.duration;
    const time = atEnd && this.#current?.looping ? this.duration * 0.9999 : this.#time;
    const animation = this.#current?.name ?? null;
    return { context, asset, view, width, height, pose: () => asset.pose(animation, time) };
  }

  #afterFrame(): void {
    if (!this.#placeholder.hidden) {
      this.#placeholder.hidden = true;
      this.#canvas.hidden = false;
    }
    if (!this.#justEnded) return;
    this.#justEnded = false;
    const event = new Event('finish');
    try {
      this.onfinish?.(event);
    } catch (error) {
      reportError(error);
    }
    this.dispatchEvent(event);
  }
}

// ---- Shared by every element, and only made when there is one ----

function lazy<T>(make: () => T): () => T {
  let value: T | undefined;
  return () => {
    value ??= make();
    return value;
  };
}

const nearScreen = lazy(
  () =>
    new IntersectionObserver(
      (entries) => {
        for (const { target, isIntersecting } of entries)
          WithBonesElement.setOnScreen(target as WithBonesElement, isIntersecting);
      },
      { rootMargin: NEAR_THE_SCREEN },
    ),
);

const sizes = lazy(
  () =>
    new ResizeObserver((entries) => {
      for (const { target } of entries) WithBonesElement.resized(target as WithBonesElement);
    }),
);

const reducedMotion = lazy(() => matchMedia('(prefers-reduced-motion: reduce)'));

const baseStyle = lazy(() =>
  makeStyle(`
    :host { display: inline-block; position: relative; overflow: hidden; }
    :host([hidden]) { display: none; }
    .sizer { height: 0; }
    canvas, img, ::slotted(img) { position: absolute; inset: 0; width: 100%; height: 100%; }
    img, ::slotted(img) { object-fit: contain; }
    [hidden] { display: none; }`),
);

const ratioStyles = new Map<string, CSSStyleSheet>();

// Not the element's own style attribute, so that the page's CSS can override it.
function ratioStyle(width: number, height: number): CSSStyleSheet {
  const ratio = `${width} / ${height}`;
  let style = ratioStyles.get(ratio);
  if (!style) {
    style = makeStyle(`:host { aspect-ratio: ${ratio}; }`);
    ratioStyles.set(ratio, style);
  }
  return style;
}

function makeStyle(css: string): CSSStyleSheet {
  const style = new CSSStyleSheet();
  style.replaceSync(css);
  return style;
}

declare global {
  interface HTMLElementTagNameMap {
    'with-bones': WithBonesElement;
  }
}
