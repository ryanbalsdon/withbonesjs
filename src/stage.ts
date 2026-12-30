// The one frame loop. It only knows about elements that are on screen, and only runs while one of them moves.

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
  advance(seconds: number): void;
  /** Null if it has no size. */
  prepare(): Picture | null;
  /** Called after the pictures of a frame are drawn. It can start and stop anything. */
  afterFrame(): void;
  failed(error: unknown): void;
}

const IDLE_MS = 3_000;
// After a pause, such as in a hidden tab, animations go on from where they were.
const LONGEST_STEP = 0.1;

export class Stage {
  readonly renderer = new Renderer();
  /** For the demo. */
  onframe: ((drawn: number, ms: number) => void) | null = null;
  readonly #actors = new Set<Actor>();
  readonly #decoded = new Set<Asset>();
  readonly #decoding = new Set<Asset>();
  #frame = 0;
  #last = 0;
  #idle: ReturnType<typeof setTimeout> | undefined;

  get isRunning(): boolean {
    return this.#frame !== 0;
  }

  add(actor: Actor): void {
    this.#actors.add(actor);
    this.wake();
  }

  remove(actor: Actor): void {
    this.#actors.delete(actor);
  }

  /** Call this when an actor on screen needs drawing. */
  wake(): void {
    if (this.#frame) return;
    clearTimeout(this.#idle);
    this.#last = 0;
    this.#frame = requestAnimationFrame(this.#tick);
  }

  readonly #tick = (now: number): void => {
    const start = performance.now();
    const seconds = this.#last ? Math.min((now - this.#last) / 1000, LONGEST_STEP) : 0;
    this.#last = now;

    const drawn: Actor[] = [];
    const pictures: Picture[] = [];
    for (const actor of this.#actors) {
      if (!actor.needsDrawing || !actor.asset || !this.#isDecoded(actor.asset)) continue;
      actor.advance(seconds);
      const picture = actor.prepare();
      if (picture) pictures.push(picture);
      drawn.push(actor);
    }
    this.renderer.draw(pictures);

    this.#frame = 0;
    const last = this.#last;
    for (const actor of drawn) actor.afterFrame();
    // An actor may have started the loop again already.
    if (this.#frame || drawn.some((actor) => this.#actors.has(actor) && actor.isMoving)) {
      this.wake();
      this.#last = last;
    } else {
      clearTimeout(this.#idle);
      this.#idle = setTimeout(this.#release, IDLE_MS);
    }
    this.onframe?.(pictures.length, performance.now() - start);
  };

  /** Starts decoding if it has to, and wakes the loop when that is done. */
  #isDecoded(asset: Asset): boolean {
    if (asset.bitmap) return true;
    if (this.#decoding.has(asset)) return false;
    this.#decoding.add(asset);
    asset
      .decode()
      .then(
        () => this.#decoded.add(asset),
        (error: unknown) => {
          for (const actor of [...this.#actors]) if (actor.asset === asset) actor.failed(error);
        },
      )
      .finally(() => {
        this.#decoding.delete(asset);
        this.wake();
      });
    return false;
  }

  readonly #release = (): void => {
    this.renderer.release();
    for (const asset of this.#decoded) asset.releaseBitmap();
    this.#decoded.clear();
    this.onframe?.(0, 0);
  };
}
