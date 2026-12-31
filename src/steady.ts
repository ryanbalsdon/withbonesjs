// Chooses how large the WebGL canvas is, with `fit`.
//
// Making it again is slow. When elements have different frame rates, each frame needs another size, so it grows
// at once but only shrinks when it has been too large for a while.

import type { Size } from './view.ts';

const STEP = 256;
/** In milliseconds. */
const A_WHILE = 1000;

export class SteadySize {
  #size: Size = { width: 0, height: 0 };
  /** The most that was needed since then. */
  #needed: Size = { width: 0, height: 0 };
  #since = Number.NEGATIVE_INFINITY;

  /** Returns a size with room for this one. The time is in milliseconds. */
  fit({ width, height }: Size, now: number): Size {
    const size = { width: roundUp(width), height: roundUp(height) };
    this.#needed = larger(this.#needed, size);
    this.#size = larger(this.#size, size);
    if (now - this.#since >= A_WHILE) {
      this.#size = this.#needed;
      this.#needed = size;
      this.#since = now;
    }
    return this.#size;
  }
}

function roundUp(length: number): number {
  return Math.ceil(length / STEP) * STEP;
}

function larger(a: Size, b: Size): Size {
  return { width: Math.max(a.width, b.width), height: Math.max(a.height, b.height) };
}
