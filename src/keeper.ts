// Keeps the images that are on screen decoded, and drops the others a little later.
//
// Getting an image back takes about 0.1 seconds, which would show when a click starts an animation. So one stays
// for as long as something on screen uses it, even if nothing moves.

import type { SpriteImage } from './image.ts';

const KEEP_MS = 3_000;

export interface KeeperHost {
  decoded(): void;
  failed(image: SpriteImage, error: unknown): void;
  /** Its decoded image is gone. */
  dropped(image: SpriteImage): void;
}

export class ImageKeeper {
  readonly #host: KeeperHost;
  /** How many elements on screen use each one. */
  readonly #uses = new Map<SpriteImage, number>();
  readonly #decoding = new Set<SpriteImage>();
  readonly #dropping = new Map<SpriteImage, ReturnType<typeof setTimeout>>();

  constructor(host: KeeperHost) {
    this.#host = host;
  }

  /** Whether nothing on screen uses an image. */
  get isEmpty(): boolean {
    return this.#uses.size === 0;
  }

  /** Keeps an image until `letGo` is called as many times. It is only decoded when `decode` is called. */
  keep(image: SpriteImage): void {
    this.#uses.set(image, (this.#uses.get(image) ?? 0) + 1);
    clearTimeout(this.#dropping.get(image));
    this.#dropping.delete(image);
  }

  letGo(image: SpriteImage): void {
    const uses = (this.#uses.get(image) ?? 0) - 1;
    if (uses > 0) {
      this.#uses.set(image, uses);
      return;
    }
    this.#uses.delete(image);
    this.#dropLater(image);
  }

  /** Does nothing if it is being decoded already. */
  async decode(image: SpriteImage): Promise<void> {
    if (this.#decoding.has(image)) return;
    this.#decoding.add(image);
    try {
      await image.decode();
    } catch (error) {
      this.#host.failed(image, error);
    }
    this.#decoding.delete(image);
    if (!this.#uses.has(image)) this.#dropLater(image); // it left the screen in the meantime
    this.#host.decoded();
  }

  #dropLater(image: SpriteImage): void {
    clearTimeout(this.#dropping.get(image));
    const timer = setTimeout(() => {
      this.#dropping.delete(image);
      image.dropBitmap();
      this.#host.dropped(image);
    }, KEEP_MS);
    this.#dropping.set(image, timer);
  }
}
