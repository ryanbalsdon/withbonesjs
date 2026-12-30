// The one frame loop, which draws every element that is on screen. `#drawFrame` is one turn of it.
//
// It stops when nothing on screen moves or needs drawing, and `wake` starts it again.

import type { SpriteImage } from './image.ts';
import { ImageKeeper } from './keeper.ts';
import type { Picture } from './picture.ts';
import { Renderer } from './renderer.ts';

/** Something on screen. Times are in milliseconds, like `performance.now()`. */
export interface Actor {
  /** Null until it is loaded. */
  readonly image: SpriteImage | null;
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
  readonly #keeper = new ImageKeeper({
    decoded: () => this.wake(),
    failed: (image, error) => this.#fail(image, error),
    dropped: (image) => this.#drop(image),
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
  keepImage(image: SpriteImage): void {
    this.#keeper.keep(image);
  }

  letGoOfImage(image: SpriteImage): void {
    this.#keeper.letGo(image);
  }

  /** Decodes an image before anything on screen uses it, so that nothing has to wait when it does. */
  async decodeEarly(image: SpriteImage): Promise<void> {
    this.keepImage(image);
    try {
      await image.decode();
    } finally {
      this.letGoOfImage(image);
    }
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

  #hasImage({ image }: Actor): boolean {
    return image !== null && image.bitmap !== null;
  }

  /** The loop wakes again when they are ready. */
  #decodeMissingImages(): void {
    for (const { image, needsDrawing } of this.#actors)
      if (image && !image.bitmap && needsDrawing) void this.#keeper.decode(image);
  }

  #fail(image: SpriteImage, error: unknown): void {
    for (const actor of [...this.#actors]) if (actor.image === image) actor.failed(error);
  }

  #drop(image: SpriteImage): void {
    this.#renderer.dropImage(image);
    if (this.#keeper.isEmpty) this.#renderer.giveBackContext();
  }
}
