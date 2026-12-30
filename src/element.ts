// The <with-bones> element: its attributes, methods and events.
//
// `#load` gets the file that `src` names, and `#layOut` works out which part of it to show. From then on the
// stage asks for a picture whenever one is needed, and `#pictureAt` makes it. Other files do the rest:
// playback.ts keeps the time, display.ts has what is inside the element, and stage.ts has the frame loop.

import { type Asset, loadAsset } from './assets.ts';
import { BaseElement } from './base.ts';
import { Display } from './display.ts';
import { now } from './now.ts';
import type { Picture } from './picture.ts';
import { Playback } from './playback.ts';
import { type Actor, Stage } from './stage.ts';
import { unwatch, watch } from './surroundings.ts';
import { parseViewbox, type View } from './view.ts';
import type { AnimationInfo } from './wasm.ts';

export type { WithBonesEventMap } from './base.ts';
export { setWasmUrl } from './wasm.ts';

export interface PlayOptions {
  /** Whether to start again at the end. Without this, the `loop` attribute decides, and then the file. */
  loop?: boolean;
}

/** Shared by every element. */
const stage = new Stage();

/**
 * Shows an animated With Bones sprite, much like an image.
 *
 * ```html
 * <with-bones src="skeleton.json" animation="wave" alt="A skeleton waving"></with-bones>
 * ```
 */
export class WithBonesElement extends BaseElement {
  static readonly observedAttributes = ['src', 'animation', 'loop', 'viewbox', 'alt', 'poster', 'paused'];

  /** Called when an animation that does not loop ends. The same as listening for `finish`. */
  onfinish: ((this: WithBonesElement, event: Event) => unknown) | null = null;

  readonly #internals = this.attachInternals();
  readonly #display = new Display(this);
  readonly #playback = this.#makePlayback();
  readonly #actor = this.#makeActor();
  /** Null until it is loaded. */
  #asset: Asset | null = null;
  /** The part of the sprite to show. */
  #view: View | null = null;
  /** What `setAnimation` was told about looping, if anything. */
  #loopOption: boolean | undefined;
  #isOnScreen = false;
  /** Whether the picture on the canvas is out of date. */
  #isStale = true;
  /** The asset whose image the stage keeps ready for this element. */
  #keptAsset: Asset | null = null;
  /** Goes up each time that src changes, so that a slow file cannot replace a newer one. */
  #request = 0;

  constructor() {
    super();
    this.#internals.role = 'img';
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

  /**
   * The animation that is chosen, or null for the layout, which is how the sprite looks at rest. Setting it is
   * the same as `setAnimation(name)`.
   */
  get animation(): string | null {
    return this.getAttribute('animation') || null;
  }
  set animation(name: string | null) {
    this.setAnimation(name);
  }

  /**
   * Plays another animation from its start, even if it is the one that is playing now. Null or an empty name
   * shows the layout. If the element is paused, it shows the first picture and waits for `play()`.
   *
   * Animations that are started together stay together, on screen or not.
   */
  setAnimation(name: string | null, options: PlayOptions = {}): void {
    const newName = name || null;
    if (newName === this.animation) this.#restart();
    else if (newName === null) this.removeAttribute('animation');
    else this.setAttribute('animation', newName);
    this.#loopOption = options.loop; // last, because changing the attribute resets it
    this.#playback.update();
  }

  /** The names of the animations in the file. Empty until it is loaded. */
  get animations(): string[] {
    return [...(this.#asset?.animations.keys() ?? [])];
  }

  /** Whether the file and its image are loaded. */
  get loaded(): boolean {
    return this.#asset !== null;
  }

  // ---- Playing ----

  /** Goes on from where it was paused, or starts again if it had ended. */
  play(): void {
    if (this.ended) this.#restart();
    this.#playback.play();
  }

  /** Keeps showing the current picture. */
  pause(): void {
    this.#playback.pause();
  }

  get paused(): boolean {
    return this.#playback.paused;
  }

  /** Whether an animation that does not loop has reached its end. */
  get ended(): boolean {
    return this.#playback.ended;
  }

  /** Whether the current animation starts again at its end. Setting it writes the `loop` attribute. */
  get loop(): boolean {
    if (this.#loopOption !== undefined) return this.#loopOption;
    const attribute = this.getAttribute('loop');
    if (attribute !== null) return attribute !== 'false';
    return this.#current?.looping ?? false;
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
    return this.#playback.placeAt(now());
  }
  set currentTime(seconds: number) {
    if (!Number.isFinite(seconds)) throw new TypeError('currentTime has to be a finite number');
    const before = this.currentTime;
    this.#playback.seek(seconds);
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

  // ---- Called by the browser ----

  connectedCallback(): void {
    watch(this, {
      onScreen: (isOnScreen) => this.#setOnScreen(isOnScreen),
      resized: () => this.#redraw(),
      motionChanged: this.#playback.update,
    });
    this.#playback.update();
  }

  disconnectedCallback(): void {
    unwatch(this);
    this.#setOnScreen(false);
    this.#playback.update();
  }

  attributeChangedCallback(name: string, before: string | null, now: string | null): void {
    if (name === 'src') {
      void this.#load(); // even if it is the same, to try again
      return;
    }
    if (before === now) return;
    switch (name) {
      case 'animation':
        this.#loopOption = undefined;
        this.#restart();
        break;
      case 'loop':
        this.#loopOption = undefined;
        this.#playback.update();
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
        this.#display.setPoster(now);
        break;
    }
  }

  // ---- Load, lay out and draw ----

  async #load(): Promise<void> {
    const request = ++this.#request;
    this.#setAsset(null);
    this.#restart();
    if (!this.getAttribute('src')) return;
    try {
      const asset = await loadAsset(this.src);
      if (request !== this.#request) return;
      this.#setAsset(asset);
    } catch (error) {
      if (request === this.#request) this.#fail(error);
      return;
    }
    this.#layOut();
    this.#warnAboutAnimation();
    this.dispatchEvent(new Event('load'));
  }

  /** Works out which part to show, and how large it is without any CSS. */
  #layOut(): void {
    if (!this.#asset) return;
    const { imageSize, defaultView } = this.#asset;
    this.#view = parseViewbox(this.viewbox, imageSize) ?? defaultView;
    this.#display.setSize({
      width: this.#view.width * imageSize.width,
      height: this.#view.height * imageSize.width,
    });
    this.#redraw();
  }

  /** The time is in milliseconds, like `performance.now()`. */
  #pictureAt(time: number): Picture | null {
    this.#isStale = false;
    const asset = this.#asset;
    const view = this.#view;
    if (!asset || !view) return null;
    const context = this.#display.fitCanvas();
    if (!context) return null;
    const { width, height } = context.canvas;
    const animation = this.#current?.name ?? null;
    const place = this.#placeToPose(time);
    return { context, asset, view, width, height, pose: () => asset.pose(animation, place) };
  }

  /** At its very end, an animation that the file says is looping would be back at its start. */
  #placeToPose(time: number): number {
    const place = this.#playback.placeAt(time);
    const isAtEnd = place >= this.duration;
    return isAtEnd && this.#current?.looping ? this.duration * 0.9999 : place;
  }

  // ---- Helpers ----

  /** The chosen animation, if the file has it. */
  get #current(): AnimationInfo | undefined {
    const name = this.animation;
    return name === null ? undefined : this.#asset?.animations.get(name);
  }

  #setAsset(asset: Asset | null): void {
    this.#asset = asset;
    if (!asset) this.#display.showPlaceholder();
    this.#keepImage();
    this.#playback.update();
  }

  #setOnScreen(isOnScreen: boolean): void {
    if (this.#isOnScreen === isOnScreen) return;
    this.#isOnScreen = isOnScreen;
    this.#keepImage();
    if (isOnScreen) {
      this.#isStale = true;
      stage.add(this.#actor);
    } else {
      stage.remove(this.#actor);
      this.#display.empty();
    }
  }

  /** Has the stage keep the image ready for as long as this is on screen, so that a click starts at once. */
  #keepImage(): void {
    const wanted = this.#isOnScreen ? this.#asset : null;
    if (wanted === this.#keptAsset) return;
    if (wanted) stage.keepImage(wanted);
    if (this.#keptAsset) stage.letGoOfImage(this.#keptAsset);
    this.#keptAsset = wanted;
  }

  #restart(): void {
    this.#playback.seek(0);
    this.#warnAboutAnimation();
    this.#redraw();
  }

  #redraw(): void {
    this.#isStale = true;
    if (this.#isOnScreen && this.#asset) stage.wake();
  }

  #finish(): void {
    const event = new Event('finish');
    try {
      this.onfinish?.(event);
    } catch (error) {
      reportError(error); // and still tell the listeners
    }
    this.dispatchEvent(event);
  }

  #fail(error: unknown): void {
    this.#setAsset(null);
    const message = error instanceof Error ? error.message : String(error);
    const isUnhandled = this.dispatchEvent(new ErrorEvent('error', { error, message, cancelable: true }));
    if (isUnhandled) console.error(`<with-bones> ${message}`);
  }

  #warnAboutAnimation(): void {
    const isMissing = this.#asset && this.animation !== null && !this.#current;
    if (!isMissing) return;
    const others = this.animations.map((name) => `"${name}"`).join(', ') || 'none';
    console.warn(`<with-bones> ${this.src} has no animation "${this.animation}". It has: ${others}`);
  }

  // The playback and the stage see the element through these, so that nothing in them is public.

  #makePlayback(): Playback {
    const element = this;
    return new Playback({
      get duration() {
        return element.#asset ? element.duration : null;
      },
      get loop() {
        return element.loop;
      },
      get isConnected() {
        return element.isConnected;
      },
      get hasFrames() {
        return element.#isOnScreen && !document.hidden;
      },
      redraw: () => this.#redraw(),
      finished: () => this.#finish(),
    });
  }

  #makeActor(): Actor {
    const element = this;
    return {
      get asset() {
        return element.#asset;
      },
      get needsDrawing() {
        return element.#isStale || element.#playback.isMoving;
      },
      get isMoving() {
        return element.#playback.isMoving;
      },
      beforeFrame: (time) => this.#playback.endIfDue(time),
      pictureAt: (time) => this.#pictureAt(time),
      afterFrame: () => {
        this.#display.showCanvas();
        this.#playback.tellIfEnded();
      },
      failed: (error) => this.#fail(error),
    };
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'with-bones': WithBonesElement;
  }
}
