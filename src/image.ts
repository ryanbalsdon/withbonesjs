// An image that a sprite can be drawn with, which is what a skin is. `loadImage` gets one.

import { fetchOk, once } from './fetch.ts';

/** Every element that shows it shares the result. */
export const loadImage = once(async (url) => {
  const response = await fetchOk(url);
  return new SpriteImage(await response.blob());
});

export class SpriteImage {
  /** The image as it was downloaded. It is kept, and only decoded while something needs it. */
  readonly #file: Blob;
  #bitmap: ImageBitmap | null = null;
  #decoding: Promise<void> | null = null;

  constructor(file: Blob) {
    this.#file = file;
  }

  /** The decoded image, or null until `decode` is done. */
  get bitmap(): ImageBitmap | null {
    return this.#bitmap;
  }

  decode(): Promise<void> {
    this.#decoding ??= createImageBitmap(this.#file, { premultiplyAlpha: 'premultiply' }).then((bitmap) => {
      this.#bitmap = bitmap;
    });
    return this.#decoding;
  }

  /** Drops the decoded image, which is much larger than the file. */
  dropBitmap(): void {
    if (!this.#bitmap) return;
    this.#bitmap.close();
    this.#bitmap = null;
    this.#decoding = null;
  }
}
