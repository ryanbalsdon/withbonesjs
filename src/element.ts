// The <with-bones> element: its attributes, methods and events.
//
// `#load` gets the file that `src` names and the image to draw it with, and `#layOut` works out which part of it to show. From then on the
// stage asks for a picture whenever one is needed, and `#pictureAt` makes it. Other files do the rest:
// playback.ts keeps the time, display.ts has what is inside the element, and stage.ts has the frame loop.

import { BaseElement } from './base.ts';
import { Display } from './display.ts';
import { loadFile, type SpriteFile } from './file.ts';
import { loadImage, type SpriteImage } from './image.ts';
import { now } from './now.ts';
import type { Picture } from './picture.ts';
import { contains, overlap, type Piece, pieceIn, viewOfPiece } from './piece.ts';
import { Playback } from './playback.ts';
import { type Actor, Stage } from './stage.ts';
import { unwatch, watch } from './surroundings.ts';
import { parseViewbox, type View } from './view.ts';
import type { AnimationInfo, DrawnMesh } from './wasm.ts';

export type { WithBonesEventMap } from './base.ts';
export { setWasmUrl } from './wasm.ts';

export interface PlayOptions {
  /** Whether to start again at the end. Without this, the `loop` attribute decides, and then the file. */
  loop?: boolean;
}

const DEFAULT_SHARPNESS = 2;
/** In pixels of the element's canvas. */
const TOO_SMALL_TO_SEE = 1 / 8;
/** How far around the window to draw an element that is larger, so that it can scroll a little. In windows. */
const DRAWN_AROUND_WINDOW = 0.2;
/** It is drawn again when less than this is left. */
const LEAST_AROUND_WINDOW = 0.05;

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
  static readonly observedAttributes = [
    'src',
    'image',
    'animation',
    'loop',
    'viewbox',
    'alt',
    'poster',
    'paused',
    'max-fps',
    'max-sharpness',
    'keep-ready',
  ];

  /** Called when an animation that does not loop ends. The same as listening for `finish`. */
  onfinish: ((this: WithBonesElement, event: Event) => unknown) | null = null;

  readonly #internals = this.attachInternals();
  readonly #display = new Display(this);
  readonly #playback = this.#makePlayback();
  readonly #actor = this.#makeActor();
  /** Null until both it and an image are loaded. */
  #file: SpriteFile | null = null;
  /** The image that it is drawn with. */
  #image: SpriteImage | null = null;
  /** The part of the sprite to show. */
  #view: View | null = null;
  /** What `setAnimation` was told about looping, if anything. */
  #loopOption: boolean | undefined;
  /** What is on the canvas. Only there while the element is on screen. */
  #drawn: DrawnMesh | null = null;
  /** The piece of the canvas that is up to date, when that is not all of it. */
  #upToDate: Piece | null = null;
  #isOnScreen = false;
  /** Whether it has its image and canvas: on screen, or always with `keep-ready`. */
  #isReady = false;
  /** Whether something has changed since the canvas was drawn, other than the time. */
  #isStale = true;
  /** The image that the stage keeps ready for this element. */
  #keptImage: SpriteImage | null = null;
  /** Goes up each time that something else is wanted, so that a slow download cannot replace a newer one. */
  #request = 0;

  constructor() {
    super();
    this.#internals.role = 'img';
  }

  // ---- What to show ----

  /** The URL of the sprite's JSON file. */
  get src(): string {
    return this.#urlIn('src');
  }
  set src(url: string) {
    this.setAttribute('src', url);
  }

  /**
   * The URL of an image to draw the sprite with, such as another skin or a smaller copy. It needs the same
   * proportions as the image that the file names, with everything in the same place. Empty uses that one.
   *
   * It can be changed at any time. The animation goes on, with the old image until the new one is ready.
   */
  get image(): string {
    return this.#urlIn('image');
  }
  set image(url: string) {
    this.setAttribute('image', url);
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
    return [...(this.#file?.animations.keys() ?? [])];
  }

  /** Whether the file and its image are loaded. */
  get loaded(): boolean {
    return this.#file !== null;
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

  /**
   * How often to draw it while it plays, at most, in frames each second. Infinity, the default, is as often as
   * the screen can. The animation keeps its speed. Elements with the same limit are drawn
   * together, unless others need every frame anyway.
   */
  get maxFps(): number {
    return this.#positiveNumberIn('max-fps') ?? Number.POSITIVE_INFINITY;
  }
  set maxFps(fps: number) {
    this.setAttribute('max-fps', String(fps));
  }

  /**
   * How many pixels to draw for each CSS pixel, at most. It is 2 by default, and never more than the screen or
   * the image has.
   */
  get maxSharpness(): number {
    return this.#positiveNumberIn('max-sharpness') ?? DEFAULT_SHARPNESS;
  }
  set maxSharpness(sharpness: number) {
    this.setAttribute('max-sharpness', String(sharpness));
  }

  /** Whether it stays ready to be seen while it is off screen. It takes memory, but is only drawn when it changes. */
  get keepReady(): boolean {
    return this.hasAttribute('keep-ready');
  }
  set keepReady(keepReady: boolean) {
    this.toggleAttribute('keep-ready', keepReady);
  }

  // ---- Called by the browser ----

  connectedCallback(): void {
    watch(this, {
      onScreen: (isOnScreen) => this.#setOnScreen(isOnScreen),
      resized: () => this.#redraw(),
    });
    this.#updateReady();
    this.#playback.update();
  }

  disconnectedCallback(): void {
    unwatch(this);
    this.#setOnScreen(false);
    this.#updateReady();
    this.#playback.update();
  }

  attributeChangedCallback(name: string, before: string | null, now: string | null): void {
    if (name === 'src') {
      this.#clear();
      void this.#load(); // even if it is the same, to try again
      return;
    }
    if (before === now) return;
    switch (name) {
      case 'image':
        void this.#load();
        break;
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
      case 'max-fps':
      case 'max-sharpness':
        this.#redraw();
        break;
      case 'keep-ready':
        this.#updateReady();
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

  /** What is on screen already stays there until this is done. */
  async #load(): Promise<void> {
    const request = ++this.#request;
    const isOutdated = () => request !== this.#request;
    if (!this.getAttribute('src')) return;
    try {
      if (this.image) void loadImage(this.image); // at the same time as the file
      const file = await loadFile(this.src);
      if (isOutdated()) return;
      const imageUrl = this.image || file.imageUrl;
      if (!imageUrl) throw new Error(`${this.src}: it does not name an image`);
      const image = await loadImage(imageUrl);
      if (this.#isReady && this.#image) await stage.decodeEarly(image);
      if (isOutdated()) return;
      this.#show(file, image);
    } catch (error) {
      if (!isOutdated()) this.#fail(error);
    }
  }

  #show(file: SpriteFile, image: SpriteImage): void {
    const isNewFile = file !== this.#file;
    this.#file = file;
    this.#image = image;
    this.#keepImage();
    this.#playback.update();
    if (isNewFile) {
      this.#layOut();
      this.#warnAboutAnimation();
    }
    this.#redraw();
    this.dispatchEvent(new Event('load'));
  }

  /** Works out which part to show, and how large it is without any CSS. */
  #layOut(): void {
    if (!this.#file) return;
    const { imageSize, defaultView } = this.#file;
    this.#view = parseViewbox(this.viewbox, imageSize) ?? defaultView;
    this.#display.setSize({
      width: this.#view.width * imageSize.width,
      height: this.#view.height * imageSize.width,
    });
    this.#redraw();
  }

  /** Null if there is nothing to see, or nothing new. The time is in milliseconds, like `performance.now()`. */
  #pictureAt(time: number): Picture | null {
    const wasStale = this.#needsEverything;
    this.#isStale = false;
    const file = this.#file;
    const image = this.#image;
    const view = this.#view;
    if (!file || !image?.bitmap || !view) return null;
    const context = this.#display.fitCanvas(this.maxSharpness, file.pixelsIn(view, image.bitmap.width));
    if (!context) return null;
    const { width, height } = context.canvas;
    const animation = this.#current?.name ?? null;
    const place = this.#placeToPose(time);
    const everything = wasStale || this.#display.isCleared;
    const distance = (view.width / width) * TOO_SMALL_TO_SEE;
    const near = this.#pieceToShow(DRAWN_AROUND_WINDOW);
    const before = everything ? null : this.#upToDate;
    const upToDate = near && before ? overlap(near, before) : near;
    this.#upToDate = upToDate;
    this.#drawn ??= file.newDrawnMesh();
    const drawn = this.#drawn;
    if (!file.poseInto(drawn, { animation, time: place, distance, everything })) return null;
    const changed = pieceIn(drawn.changed, view, { width, height });
    const piece = changed && upToDate ? overlap(changed, upToDate) : changed;
    if (!piece?.width || !piece.height) return null;
    return {
      ...{ context, image, ...piece },
      view: viewOfPiece(piece, view, { width, height }),
      get mesh() {
        return drawn.mesh;
      },
    };
  }

  /** Null means all of it. What rests is drawn completely, because no frame would draw more when the page scrolls. */
  #pieceToShow(margin: number): Piece | null {
    return this.#isMoving ? this.#display.pieceInWindow(margin) : null;
  }

  /** Off screen, the animation goes on without being drawn. */
  get #isMoving(): boolean {
    return this.#isOnScreen && this.#playback.isMoving;
  }

  get #needsEverything(): boolean {
    if (this.#isStale) return true;
    if (!this.#upToDate) return false;
    const needed = this.#pieceToShow(LEAST_AROUND_WINDOW);
    return !needed || !contains(this.#upToDate, needed);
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
    return name === null ? undefined : this.#file?.animations.get(name);
  }

  /** Empty if there is no such attribute. */
  #urlIn(attribute: string): string {
    const url = this.getAttribute(attribute);
    return url ? new URL(url, this.baseURI).href : '';
  }

  /** Null if there is no such attribute, or it is something else. */
  #positiveNumberIn(attribute: string): number | null {
    const number = Number(this.getAttribute(attribute));
    return number > 0 ? number : null;
  }

  /** Goes back to having nothing loaded. */
  #clear(): void {
    this.#file = null;
    this.#image = null;
    this.#display.showPlaceholder();
    this.#keepImage();
    this.#restart();
  }

  #setOnScreen(isOnScreen: boolean): void {
    if (this.#isOnScreen === isOnScreen) return;
    this.#isOnScreen = isOnScreen;
    this.#updateReady();
    if (this.#isReady) stage.wake(); // it moves again
  }

  /** Gets ready to be seen, or gives back the memory that it takes. */
  #updateReady(): void {
    const isReady = this.#isOnScreen || (this.keepReady && this.isConnected);
    if (this.#isReady === isReady) return;
    this.#isReady = isReady;
    this.#keepImage();
    if (isReady) {
      this.#isStale = true;
      stage.add(this.#actor);
    } else {
      stage.remove(this.#actor);
      this.#display.empty();
      this.#drawn?.free();
      this.#drawn = null;
      this.#upToDate = null;
    }
  }

  /** Has the stage keep the image ready for as long as this is on screen, so that a click starts at once. */
  #keepImage(): void {
    const wanted = this.#isReady ? this.#image : null;
    if (wanted === this.#keptImage) return;
    if (wanted) stage.keepImage(wanted);
    if (this.#keptImage) stage.letGoOfImage(this.#keptImage);
    this.#keptImage = wanted;
  }

  #restart(): void {
    this.#playback.seek(0);
    this.#warnAboutAnimation();
    this.#redraw();
  }

  #redraw(): void {
    this.#isStale = true;
    if (this.#isReady && this.#file) stage.wake();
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

  /** What is on screen already stays there. */
  #fail(error: unknown): void {
    const message = error instanceof Error ? error.message : String(error);
    const isUnhandled = this.dispatchEvent(new ErrorEvent('error', { error, message, cancelable: true }));
    if (isUnhandled) console.error(`<with-bones> ${message}`);
  }

  #warnAboutAnimation(): void {
    const isMissing = this.#file && this.animation !== null && !this.#current;
    if (!isMissing) return;
    const others = this.animations.map((name) => `"${name}"`).join(', ') || 'none';
    console.warn(`<with-bones> ${this.src} has no animation "${this.animation}". It has: ${others}`);
  }

  // The playback and the stage see the element through these, so that nothing in them is public.

  #makePlayback(): Playback {
    const element = this;
    return new Playback({
      get duration() {
        return element.#file ? element.duration : null;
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
      get image() {
        return element.#image;
      },
      get isStale() {
        return element.#needsEverything;
      },
      get isMoving() {
        return element.#isMoving;
      },
      get maxFps() {
        return element.maxFps;
      },
      get pixels() {
        return element.#display.pixels;
      },
      beforeFrame: (time) => this.#playback.endIfDue(time),
      pictureAt: (time) => this.#pictureAt(time),
      afterFrame: () => {
        this.#display.showCanvas();
        this.#playback.tellIfEnded();
      },
      failed: (error) => {
        this.#clear();
        this.#fail(error);
      },
    };
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'with-bones': WithBonesElement;
  }
}
