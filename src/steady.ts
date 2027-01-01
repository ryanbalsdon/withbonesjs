// Packs each frame's pictures into a sheet, with `pack`, and keeps the sheet's size steady.
//
// A smaller sheet is faster, but changing its size is slow, and so is looking for the best one. So it grows when
// something does not fit, and only looks for a smaller size once in a while. In between, it fills the same rows.

import { areaOf, packRows, type Sheet, smallestSheet } from './sheet.ts';
import type { Size } from './view.ts';

/** In milliseconds. */
const A_WHILE = 1000;
/** A smaller sheet has to be this much smaller to be worth the change. */
const WORTH_IT = 0.5;

export class SteadySheet {
  readonly #limit: number;
  #size: Size = { width: 0, height: 0 };
  /** The sizes of the items that needed the most room since then. */
  #most: readonly Size[] = [];
  #since = Number.NEGATIVE_INFINITY;

  constructor(limit: number) {
    this.#limit = limit;
  }

  /** Takes a list from `splitIntoSheets`. The sheet can be larger than it needs. The time is in milliseconds. */
  pack<T extends Size>(items: readonly T[], now: number): Sheet<T> {
    if (totalArea(items) > totalArea(this.#most)) this.#most = items.map(sizeOf);
    if (now - this.#since >= A_WHILE) {
      const size = smallestSheet(this.#most, this.#limit);
      if (areaOf(size) < WORTH_IT * areaOf(this.#size)) this.#size = size;
      this.#most = items.map(sizeOf);
      this.#since = now;
    }
    const sheet = packRows(items, this.#size.width);
    if (hasRoomFor(this.#size, sheet)) return { ...sheet, ...this.#size };
    this.#grow(smallestSheet(items, this.#limit));
    return { ...packRows(items, this.#size.width), ...this.#size };
  }

  /** One that is not larger but has another shape needs room for both, or they would keep taking turns. */
  #grow(size: Size): void {
    const { width, height } = this.#size;
    const isLarger = areaOf(size) > areaOf(this.#size);
    this.#size = isLarger
      ? size
      : { width: Math.max(width, size.width), height: Math.max(height, size.height) };
  }
}

function sizeOf({ width, height }: Size): Size {
  return { width, height };
}

function hasRoomFor(size: Size, { width, height }: Size): boolean {
  return width <= size.width && height <= size.height;
}

function totalArea(items: readonly Size[]): number {
  let area = 0;
  for (const item of items) area += areaOf(item);
  return area;
}
