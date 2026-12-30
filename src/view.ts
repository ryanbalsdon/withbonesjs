// Which part of a sprite an element shows.

import type { Mesh } from './wasm.ts';

/** In the mesh's units, from the lower left corner. */
export interface View {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Size {
  width: number;
  height: number;
}

/**
 * Reads `"x y width height"`. Like the places in a sprite's file, these are pixels of its image, from the top
 * left. Returns null if it is not a rectangle.
 */
export function parseViewbox(text: string | null, image: Size): View | null {
  const numbers = (text ?? '')
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  const [x, y, width, height] = numbers;
  if (numbers.length !== 4 || !numbers.every(Number.isFinite)) return null;
  if (x === undefined || y === undefined || !width || !height || width < 0 || height < 0) return null;
  return viewOf(x, y, { width, height }, image);
}

/** Takes pixels of the image, from the top left. */
export function viewOf(x: number, y: number, { width, height }: Size, image: Size): View {
  const scale = 1 / image.width;
  return {
    x: x * scale,
    y: (image.height - y - height) * scale,
    width: width * scale,
    height: height * scale,
  };
}

/** Finds the rectangle around everything visible in some poses. */
export class Bounds {
  #left = Infinity;
  #bottom = Infinity;
  #right = -Infinity;
  #top = -Infinity;

  add({ count, positions, colours }: Mesh): void {
    for (let i = 0; i < count; i++) {
      if (!colours[4 * i + 3]) continue;
      const x = positions[3 * i] as number;
      const y = positions[3 * i + 1] as number;
      this.#left = Math.min(this.#left, x);
      this.#right = Math.max(this.#right, x);
      this.#bottom = Math.min(this.#bottom, y);
      this.#top = Math.max(this.#top, y);
    }
  }

  get view(): View | null {
    const width = this.#right - this.#left;
    const height = this.#top - this.#bottom;
    return width > 0 && height > 0 ? { x: this.#left, y: this.#bottom, width, height } : null;
  }
}
