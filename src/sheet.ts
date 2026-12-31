// Packs many pictures into a few large ones. `splitIntoSheets` says which go together, `smallestSheet` how
// large the sheet has to be, and `packRows` where each one goes.

import type { Size } from './view.ts';

/** Sizes are rounded up to this, so that a small difference does not need another canvas. */
const STEP = 64;

export interface Placed<T> {
  item: T;
  /** From the top left. */
  x: number;
  y: number;
}

export interface Sheet<T> extends Size {
  places: Placed<T>[];
}

/**
 * Starts another sheet when one is full. An item that is larger than the limit gets a sheet of its own. In each,
 * the tallest come first, because rows waste the least when the items in them are about as tall.
 */
export function splitIntoSheets<T extends Size>(items: readonly T[], limit: number): T[][] {
  const sheets: T[][] = [];
  let left = [...items].sort((a, b) => b.height - a.height);
  while (left.length > 0) {
    const { places } = packRows(left, limit);
    const firstOut = places.findIndex(({ item, y }, i) => i > 0 && y + item.height > limit);
    const count = firstOut < 0 ? left.length : firstOut;
    sheets.push(left.slice(0, count));
    left = left.slice(count);
  }
  return sheets;
}

/** Tries different widths, and returns the size of the smallest sheet that has room for these rows. */
export function smallestSheet(items: readonly Size[], limit: number): Size {
  const widest = roundUp(Math.max(...items.map(({ width }) => width)));
  let best = sizeOfRows(items, Math.max(widest, limit));
  for (let width = widest; width < limit; width += STEP) {
    const size = sizeOfRows(items, width);
    if (size.height <= limit && areaOf(size) < areaOf(best)) best = size;
  }
  return best;
}

/** Puts the items side by side in rows of this width, in their order. */
export function packRows<T extends Size>(items: readonly T[], width: number): Sheet<T> {
  const places: Placed<T>[] = [];
  const size = sizeOfRows(items, width, (item, x, y) => places.push({ item, x, y }));
  return { ...size, places };
}

function sizeOfRows<T extends Size>(
  items: readonly T[],
  width: number,
  place?: (item: T, x: number, y: number) => void,
): Size {
  let x = 0;
  let y = 0;
  let rowHeight = 0;
  let right = 0;
  for (const item of items) {
    if (x > 0 && x + item.width > width) {
      x = 0;
      y += rowHeight;
      rowHeight = 0;
    }
    place?.(item, x, y);
    x += item.width;
    rowHeight = Math.max(rowHeight, item.height);
    right = Math.max(right, x);
  }
  return { width: roundUp(right), height: roundUp(y + rowHeight) };
}

export function areaOf({ width, height }: Size): number {
  return width * height;
}

function roundUp(length: number): number {
  return Math.ceil(length / STEP) * STEP;
}
