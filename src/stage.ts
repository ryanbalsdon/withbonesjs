// The one frame loop, which draws every element that is on screen. `#drawFrame` is one turn of it.
//
// It stops when nothing on screen moves or needs drawing, and `wake` starts it again.

import type { SpriteImage } from './image.ts';
import { ImageKeeper } from './keeper.ts';
import { Pace } from './pace.ts';
import type { Picture } from './picture.ts';
import { Renderer } from './renderer.ts';

/** Something on screen. Times are in milliseconds, like `performance.now()`. */
export interface Actor {
  /** Null until it is loaded. */
  readonly image: SpriteImage | null;
  /** Whether its picture is out of date, so that the next frame has to draw it. */
  readonly isStale: boolean;
  /** Whether its picture changes with time. */
  readonly isMoving: boolean;
  /** How often to draw it while it moves. Infinity is every frame. */
  readonly maxFps: number;
  /** How many the last picture had. */
  readonly pixels: number;
  beforeFrame(time: number): void;
  /** Null if it has no size, or looks the same as before. */
  pictureAt(time: number): Picture | null;
  /** Called after the pictures of a frame are drawn. It can start and stop anything. */
  afterFrame(): void;
  failed(error: unknown): void;
}

export class Stage {
  readonly #renderer = new Renderer();
  readonly #pace = new Pace<Actor>();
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
    const active = [...this.#actors].filter((actor) => needsDrawing(actor) && this.#hasImage(actor));
    const moving = active.filter(({ isMoving, pixels }) => isMoving && pixels > 0);
    const due = this.#pace.choose(moving, time);
    const actors = active.filter((actor) => actor.isStale || due.has(actor));
    for (const actor of actors) actor.beforeFrame(time);
    const pictures = actors.map((actor) => actor.pictureAt(time)).filter((picture) => picture !== null);
    this.#renderer.draw(pictures);

    this.#frame = 0;
    for (const actor of actors) actor.afterFrame();
    if (active.some((actor) => this.#actors.has(actor) && actor.isMoving)) this.wake();
    this.#decodeMissingImages();
  }

  #hasImage({ image }: Actor): boolean {
    return image !== null && image.bitmap !== null;
  }

  /** The loop wakes again when they are ready. */
  #decodeMissingImages(): void {
    for (const actor of this.#actors)
      if (actor.image && !this.#hasImage(actor) && needsDrawing(actor)) void this.#keeper.decode(actor.image);
  }

  #fail(image: SpriteImage, error: unknown): void {
    for (const actor of [...this.#actors]) if (actor.image === image) actor.failed(error);
  }

  #drop(image: SpriteImage): void {
    this.#renderer.dropImage(image);
    if (this.#keeper.isEmpty) this.#renderer.giveBackContext();
  }
}

function needsDrawing({ isStale, isMoving }: Actor): boolean {
  return isStale || isMoving;
}
