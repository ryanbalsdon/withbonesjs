// Finds the rectangle around everything that can be seen in some poses. Give each one to `add`, then ask for
// the `view`.

import type { Mesh } from './mesh.ts';
import type { View } from './view.ts';

export class Bounds {
  #left = Number.POSITIVE_INFINITY;
  #bottom = Number.POSITIVE_INFINITY;
  #right = Number.NEGATIVE_INFINITY;
  #top = Number.NEGATIVE_INFINITY;

  add(mesh: Mesh): void {
    for (let vertex = 0; vertex < mesh.count; vertex++) {
      if (mesh.alpha(vertex) === 0) continue;
      this.#left = Math.min(this.#left, mesh.x(vertex));
      this.#right = Math.max(this.#right, mesh.x(vertex));
      this.#bottom = Math.min(this.#bottom, mesh.y(vertex));
      this.#top = Math.max(this.#top, mesh.y(vertex));
    }
  }

  /** Null if there was nothing to see. */
  get view(): View | null {
    const width = this.#right - this.#left;
    const height = this.#top - this.#bottom;
    if (width <= 0 || height <= 0) return null;
    return { x: this.#left, y: this.#bottom, width, height };
  }
}
