// Keeps the images that are on screen decoded, and drops the others a little later.
//
// Getting an image back takes about 0.1 seconds, which would show when a click starts an animation. So one stays
// for as long as something on screen uses it, even if nothing moves.

import type { Asset } from './assets.ts';

const KEEP_MS = 3_000;

export interface ImagesHost {
  decoded(): void;
  failed(asset: Asset, error: unknown): void;
  /** Its decoded image is gone. */
  dropped(asset: Asset): void;
}

export class Images {
  readonly #host: ImagesHost;
  /** How many elements on screen use each one. */
  readonly #uses = new Map<Asset, number>();
  readonly #decoding = new Set<Asset>();
  readonly #dropping = new Map<Asset, ReturnType<typeof setTimeout>>();

  constructor(host: ImagesHost) {
    this.#host = host;
  }

  /** Whether nothing on screen uses any. */
  get areUnused(): boolean {
    return this.#uses.size === 0;
  }

  /** Keeps an image until `letGo` is called as many times. It is only decoded when `decode` is called. */
  keep(asset: Asset): void {
    this.#uses.set(asset, (this.#uses.get(asset) ?? 0) + 1);
    clearTimeout(this.#dropping.get(asset));
    this.#dropping.delete(asset);
  }

  letGo(asset: Asset): void {
    const uses = (this.#uses.get(asset) ?? 0) - 1;
    if (uses > 0) {
      this.#uses.set(asset, uses);
      return;
    }
    this.#uses.delete(asset);
    this.#dropLater(asset);
  }

  /** Does nothing if it is being decoded already. */
  async decode(asset: Asset): Promise<void> {
    if (this.#decoding.has(asset)) return;
    this.#decoding.add(asset);
    try {
      await asset.decode();
    } catch (error) {
      this.#host.failed(asset, error);
    }
    this.#decoding.delete(asset);
    if (!this.#uses.has(asset)) this.#dropLater(asset); // it left the screen in the meantime
    this.#host.decoded();
  }

  #dropLater(asset: Asset): void {
    clearTimeout(this.#dropping.get(asset));
    const timer = setTimeout(() => {
      this.#dropping.delete(asset);
      asset.dropBitmap();
      this.#host.dropped(asset);
    }, KEEP_MS);
    this.#dropping.set(asset, timer);
  }
}
