// The one frame loop, which draws every element that is on screen. `#drawFrame` is one turn of it.
//
// It stops when nothing on screen moves or needs drawing, and `wake` starts it again.

import type { Asset } from './assets.ts';
import { Images } from './images.ts';
import type { Picture } from './picture.ts';
import { Renderer } from './renderer.ts';

/** Something on screen. Times are in milliseconds, like `performance.now()`. */
export interface Actor {
  /** Null until its file is loaded. */
  readonly asset: Asset | null;
  /** Whether it has to be drawn in the next frame. */
  readonly needsDrawing: boolean;
  /** Whether it will have to be drawn in the one after that. */
  readonly isMoving: boolean;
  beforeFrame(time: number): void;
  /** Null if it has no size. */
  pictureAt(time: number): Picture | null;
  /** Called after the pictures of a frame are drawn. It can start and stop anything. */
  afterFrame(): void;
  failed(error: unknown): void;
}

export class Stage {
  readonly #renderer = new Renderer();
  readonly #actors = new Set<Actor>();
  readonly #images = new Images({
    decoded: () => this.wake(),
    failed: (asset, error) => this.#fail(asset, error),
    dropped: (asset) => this.#drop(asset),
  });
  /** The frame that is coming, or 0. */
  #frame = 0;

  add(actor: Actor): void {
    this.#actors.add(actor);
    this.wake();
  }

  remove(actor: Actor): void {
    this.#actors.delete(actor);
  }

  /** Keeps an image ready to draw until `letGoOfImage` is called as many times. */
  keepImage(asset: Asset): void {
    this.#images.keep(asset);
  }

  letGoOfImage(asset: Asset): void {
    this.#images.letGo(asset);
  }

  /** Call this when an actor on screen needs drawing. It does nothing if a frame is coming already. */
  wake(): void {
    if (this.#frame !== 0) return;
    this.#frame = requestAnimationFrame((time) => this.#drawFrame(time));
  }

  #drawFrame(time: number): void {
    const actors = [...this.#actors].filter((actor) => actor.needsDrawing && this.#hasImage(actor));
    for (const actor of actors) actor.beforeFrame(time);
    const pictures = actors.map((actor) => actor.pictureAt(time)).filter((picture) => picture !== null);
    this.#renderer.draw(pictures);

    this.#frame = 0;
    for (const actor of actors) actor.afterFrame();
    if (actors.some((actor) => this.#actors.has(actor) && actor.isMoving)) this.wake();
    this.#decodeMissingImages();
  }

  #hasImage({ asset }: Actor): boolean {
    return asset !== null && asset.bitmap !== null;
  }

  /** The loop wakes again when they are ready. */
  #decodeMissingImages(): void {
    for (const { asset, needsDrawing } of this.#actors)
      if (asset && !asset.bitmap && needsDrawing) void this.#images.decode(asset);
  }

  #fail(asset: Asset, error: unknown): void {
    for (const actor of [...this.#actors]) if (actor.asset === asset) actor.failed(error);
  }

  #drop(asset: Asset): void {
    this.#renderer.dropImage(asset);
    if (this.#images.areUnused) this.#renderer.giveBackContext();
  }
}
