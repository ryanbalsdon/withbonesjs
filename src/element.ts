import { type Animation, type Asset, loadAsset } from './assets.ts';
import { Clock } from './clock.ts';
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
  /** An animation that does not loop reached its end, whether or not it is on screen. */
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
  /**
   * As wide as the picture is by itself. It is an SVG because browsers let columns be narrower than those, as
   * they do with images.
   */
  readonly #sizer: SVGElement;
  readonly #internals: ElementInternals;
  readonly #clock = new Clock();
  /** Goes off at the end of an animation that does not loop. */
  #timer: ReturnType<typeof setTimeout> | undefined;
  #asset: Asset | null = null;
  /** The one that the stage keeps ready for this element. */
  #held: Asset | null = null;
  /** Goes up each time that src changes, so that a slow file cannot replace a newer one. */
  #request = 0;
  #view: View | null = null;
  #playing = true;
  #ended = false;
  /** When it ended, until everyone is told. */
  #finishedAt: number | null = null;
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
    this.#sizer = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    this.#sizer.style.width = '0';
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
        return self.#stale || self.#clock.running;
      },
      get isMoving() {
        return self.#clock.running;
      },
      prepare: (now) => this.#prepare(now),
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

  /** The animation that is chosen, or null for the layout, which is how the sprite looks at rest. Setting it is the same as `setAnimation(name)`. */
  get animation(): string | null {
    return this.getAttribute('animation') || null;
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
   * Plays another animation from its start, even if it is the one that is playing now. Null or an
   * empty name shows the layout. Animations that are started together stay together, on screen or not. If the element is paused, it shows the first picture and waits for `play()`.
   */
  setAnimation(name: string | null, options: PlayOptions = {}): void {
    if ((name || null) === this.animation) this.#restart();
    else if (!name) this.removeAttribute('animation');
    else this.setAttribute('animation', name);
    this.#loop = options.loop; // last, because changing the attribute resets it
    this.#sync();
  }

  // ---- Playing ----

  /** Goes on from where it was paused, or starts again if it had ended. */
  play(): void {
    if (this.#ended) this.#restart();
    this.#playing = true;
    this.#sync();
  }

  /** Keeps showing the current picture. */
  pause(): void {
    this.#playing = false;
    this.#sync();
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

  /**
   * The place in the animation, in seconds from its start. Setting it is cheap: nothing is posed or drawn until
   * the next frame, and then once at most, or not at all off screen.
   */
  get currentTime(): number {
    return this.#clock.at(stage.now);
  }
  set currentTime(seconds: number) {
    if (!Number.isFinite(seconds)) throw new TypeError('currentTime has to be a finite number');
    const before = this.currentTime;
    this.#clock.seek(seconds, stage.now);
    this.#ended = false;
    this.#finishedAt = null;
    this.#sync();
    if (this.currentTime !== before) this.#redraw();
  }

  // ---- The rest of the attributes ----

  /** The part to show, as `"x y width height"` in pixels of the sprite's image. Empty shows the file's frame. */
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
    reducedMotion().addEventListener('change', this.#sync);
    this.#sync();
  }

  disconnectedCallback(): void {
    nearScreen().unobserve(this);
    sizes().unobserve(this);
    reducedMotion().removeEventListener('change', this.#sync);
    this.#setOnScreen(false);
    this.#sync();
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
        this.#sync();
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
    this.#setAsset(null);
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
    this.#setAsset(asset);
    this.#layOut();
    this.#warnAboutAnimation();
    this.dispatchEvent(new Event('load'));
  }

  #setAsset(asset: Asset | null): void {
    this.#asset = asset;
    this.#keepReady();
    this.#sync();
  }

  /** Keeps the image ready to draw for as long as this is on screen, so that a click starts at once. */
  #keepReady(): void {
    const wanted = this.#onScreen ? this.#asset : null;
    if (wanted === this.#held) return;
    if (wanted) stage.hold(wanted);
    if (this.#held) stage.release(this.#held);
    this.#held = wanted;
  }

  #fail(error: unknown): void {
    this.#setAsset(null);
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

  #restart(): void {
    this.#clock.seek(0, stage.now);
    this.#ended = false;
    this.#finishedAt = null;
    this.#warnAboutAnimation();
    this.#sync();
    this.#redraw();
  }

  /** Brings the clock and its timer up to date after anything that they depend on changes. */
  readonly #sync = (): void => {
    const { now } = stage;
    const { duration, loop } = this;
    const canRun = this.#playing && !this.#ended && duration > 0 && this.isConnected;
    // A loop stays still for people who prefer less motion. Others go straight to their end.
    const still = canRun && reducedMotion().matches;
    this.#clock.update(
      {
        running: canRun && !(loop && still),
        length: this.#asset ? duration : Number.POSITIVE_INFINITY,
        loop,
      },
      now,
    );
    if (still && !loop) this.#clock.seek(duration, now);
    this.#setTimer();
    if (this.#clock.running) this.#wake();
  };

  // Frames stop off screen and in hidden tabs, so they cannot be what ends an animation.
  #setTimer(): void {
    clearTimeout(this.#timer);
    const { endsAt } = this.#clock;
    if (endsAt === Number.POSITIVE_INFINITY) return;
    this.#timer = setTimeout(
      () => {
        if (performance.now() < endsAt) this.#setTimer();
        // The next frame draws the last picture first.
        else if (this.#onScreen && !document.hidden) this.#wake();
        else {
          this.#endIfDue(endsAt);
          this.#tellFinished();
        }
      },
      Math.max(0, Math.ceil(endsAt - performance.now())),
    );
  }

  #endIfDue(now: number): void {
    const { endsAt } = this.#clock;
    if (now < endsAt) return;
    this.#clock.seek(this.duration, now);
    this.#ended = true;
    this.#finishedAt = endsAt;
    this.#stale = true;
    this.#sync();
  }

  /** What starts in answer to this starts from the exact end, so a chain of animations has no gaps. */
  #tellFinished(): void {
    const at = this.#finishedAt;
    if (at === null) return;
    this.#finishedAt = null;
    const event = new Event('finish');
    stage.asIfAt(at, () => {
      try {
        this.onfinish?.(event);
      } catch (error) {
        reportError(error);
      }
      this.dispatchEvent(event);
    });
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
    this.#view = parseViewbox(this.getAttribute('viewbox'), asset.imageSize) ?? asset.defaultView;
    const root = this.shadowRoot as ShadowRoot;
    root.adoptedStyleSheets = [baseStyle(), ratioStyle(this.#view.width, this.#view.height)];
    this.#sizer.style.width = `${Math.round(this.#view.width * asset.imageSize.width)}px`;
    this.#redraw();
  }

  #setOnScreen(onScreen: boolean): void {
    if (this.#onScreen === onScreen) return;
    this.#onScreen = onScreen;
    this.#keepReady();
    if (onScreen) {
      this.#stale = true;
      stage.add(this.#actor);
    } else {
      stage.remove(this.#actor);
      this.#canvas.width = this.#canvas.height = 0; // gives back its memory
    }
  }

  #prepare(now: number): Picture | null {
    this.#endIfDue(now);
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
    const place = this.#clock.at(now);
    const atEnd = this.duration > 0 && place >= this.duration;
    const time = atEnd && this.#current?.looping ? this.duration * 0.9999 : place;
    const animation = this.#current?.name ?? null;
    return { context, asset, view, width, height, pose: () => asset.pose(animation, time) };
  }

  #afterFrame(): void {
    if (!this.#placeholder.hidden) {
      this.#placeholder.hidden = true;
      this.#canvas.hidden = false;
    }
    this.#tellFinished();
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
    svg { display: block; height: 0; max-width: 100%; }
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
