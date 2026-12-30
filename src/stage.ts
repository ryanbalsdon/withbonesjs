// The one frame loop, and what is kept ready for it.
//
// It only knows about elements that are on screen, and only runs while one of them moves. The images that they
// use stay decoded and on the GPU even when they are still, because getting them back takes about 0.1 seconds,
// which would show when a click starts an animation. The rest are let go a little after they leave the screen.

import type { Asset } from './assets.ts';
import type { Picture } from './picture.ts';
import { Renderer } from './renderer.ts';

/** Something on screen. */
export interface Actor {
  /** Null until its file is loaded. */
  readonly asset: Asset | null;
  /** Whether it has to be drawn in the next frame. */
  readonly needsDrawing: boolean;
  /** Whether it will have to be drawn in the one after that. */
  readonly isMoving: boolean;
  /** Null if it has no size. */
  prepare(now: number): Picture | null;
  /** Called after the pictures of a frame are drawn. It can start and stop anything. */
  afterFrame(now: number): void;
  failed(error: unknown): void;
}

const KEEP_MS = 3_000;
// How far back an animation can start, so that it follows the one before it without a gap. After a longer
// pause, such as while a computer sleeps, there is no point in catching up.
const LATEST_START = 2_000;

export class Stage {
  readonly renderer = new Renderer();
  /** For the demo. */
  onframe: ((drawn: number, ms: number) => void) | null = null;
  readonly #actors = new Set<Actor>();
  /** How many elements on screen use each image. */
  readonly #uses = new Map<Asset, number>();
  readonly #letGo = new Map<Asset, ReturnType<typeof setTimeout>>();
  readonly #decoding = new Set<Asset>();
  #frame = 0;
  #now: number | null = null;

  get isRunning(): boolean {
    return this.#frame !== 0;
  }

  /** The same for everything that one task does, so that animations started together stay together. */
  get now(): number {
    if (this.#now === null) {
      this.#now = performance.now();
      setTimeout(() => {
        this.#now = null;
      });
    }
    return this.#now;
  }

  /** Does something as if it were an earlier time, unless that was too long ago. */
  asIfAt(time: number, action: () => void): void {
    const real = this.now;
    this.#now = real - time > LATEST_START ? real : Math.min(time, real);
    try {
      action();
    } finally {
      this.#now = real;
    }
  }

  add(actor: Actor): void {
    this.#actors.add(actor);
    this.wake();
  }

  remove(actor: Actor): void {
    this.#actors.delete(actor);
  }

  /** Keeps an image ready until `release` is called as many times. */
  hold(asset: Asset): void {
    this.#uses.set(asset, (this.#uses.get(asset) ?? 0) + 1);
    clearTimeout(this.#letGo.get(asset));
    this.#letGo.delete(asset);
  }

  release(asset: Asset): void {
    const uses = (this.#uses.get(asset) ?? 0) - 1;
    if (uses > 0) {
      this.#uses.set(asset, uses);
      return;
    }
    this.#uses.delete(asset);
    this.#letGoLater(asset);
  }

  /** Call this when an actor on screen needs drawing. It does nothing if a frame is coming already. */
  wake(): void {
    this.#frame ||= requestAnimationFrame(this.#tick);
  }

  readonly #tick = (now: number): void => {
    const start = performance.now();
    const drawn: Actor[] = [];
    const pictures: Picture[] = [];
    for (const actor of this.#actors) {
      if (!actor.needsDrawing || !actor.asset || !this.#isDecoded(actor.asset)) continue;
      const picture = actor.prepare(now);
      if (picture) pictures.push(picture);
      drawn.push(actor);
    }
    this.renderer.draw(pictures);

    this.#frame = 0;
    for (const actor of drawn) actor.afterFrame(now);
    if (drawn.some((actor) => this.#actors.has(actor) && actor.isMoving)) this.wake();
    this.onframe?.(pictures.length, performance.now() - start);
  };

  /** Starts decoding if it has to, and wakes the loop when that is done. */
  #isDecoded(asset: Asset): boolean {
    if (asset.bitmap) return true;
    if (this.#decoding.has(asset)) return false;
    this.#decoding.add(asset);
    asset
      .decode()
      .catch((error: unknown) => {
        for (const actor of [...this.#actors]) if (actor.asset === asset) actor.failed(error);
      })
      .finally(() => {
        this.#decoding.delete(asset);
        if (!this.#uses.has(asset)) this.#letGoLater(asset); // it left the screen in the meantime
        this.wake();
      });
    return false;
  }

  #letGoLater(asset: Asset): void {
    clearTimeout(this.#letGo.get(asset));
    const timer = setTimeout(() => {
      this.#letGo.delete(asset);
      this.renderer.forget(asset);
      asset.releaseBitmap();
      if (this.#uses.size === 0) this.renderer.release();
      this.onframe?.(0, 0);
    }, KEEP_MS);
    this.#letGo.set(asset, timer);
  }
}
