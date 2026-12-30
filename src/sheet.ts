// Packs many pictures into a few large ones, with `packSheets`.

import type { Size } from './view.ts';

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
 * Puts the items side by side in rows, tallest first, and starts another sheet when one is full. An item that
 * is larger than the limit gets a sheet of its own.
 */
export function packSheets<T extends Size>(items: readonly T[], limit: number): Sheet<T>[] {
  const sheets: Sheet<T>[] = [];
  let sheet: Sheet<T> | undefined;
  let x = 0;
  let y = 0;
  let rowHeight = 0;
  for (const item of [...items].sort((a, b) => b.height - a.height)) {
    if (x > 0 && x + item.width > limit) {
      x = 0;
      y += rowHeight;
      rowHeight = 0;
    }
    if (!sheet || y + item.height > limit) {
      sheet = { width: 0, height: 0, places: [] };
      sheets.push(sheet);
      x = y = rowHeight = 0;
    }
    sheet.places.push({ item, x, y });
    x += item.width;
    rowHeight = Math.max(rowHeight, item.height);
    sheet.width = Math.max(sheet.width, x);
    sheet.height = Math.max(sheet.height, y + rowHeight);
  }
  return sheets;
}
