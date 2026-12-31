// Packing pictures into sheets.

import { describe, expect, it } from 'vitest';
import { areaOf, packRows, type Sheet, smallestSheet, splitIntoSheets } from '../../src/sheet.ts';
import type { Size } from '../../src/view.ts';

const size = (width: number, height: number) => ({ width, height });
const many = Array.from({ length: 200 }, (_, i) => size(5 + ((i * 37) % 60), 5 + ((i * 53) % 45)));

/** Packs these into the smallest sheet. */
function packTightly(items: Size[], limit: number): Sheet<Size> {
  const size = smallestSheet(items, limit);
  const sheet = packRows(items, size.width);
  expect(sheet).toMatchObject(size);
  return sheet;
}

function expectNoOverlaps({ places, width, height }: Sheet<Size>) {
  for (const a of places) {
    expect(a.x + a.item.width).toBeLessThanOrEqual(width);
    expect(a.y + a.item.height).toBeLessThanOrEqual(height);
    for (const b of places) {
      if (a === b) continue;
      const apart =
        a.x + a.item.width <= b.x ||
        b.x + b.item.width <= a.x ||
        a.y + a.item.height <= b.y ||
        b.y + b.item.height <= a.y;
      expect(apart).toBe(true);
    }
  }
}

describe('packRows', () => {
  it('puts items side by side, then in another row', () => {
    const sheet = packRows([size(40, 30), size(60, 20), size(50, 10)], 100);
    expect(sheet).toMatchObject({ width: 128, height: 64 });
    expect(sheet.places.map(({ x, y }) => [x, y])).toEqual([
      [0, 0],
      [40, 0],
      [0, 30],
    ]);
  });
});

describe('smallestSheet', () => {
  it('wastes little, whatever the shapes', () => {
    const room = [142, 156, 296, 156, 182, 226, 144, 186, 208, 154, 158].map((height) => size(182, height));
    for (const items of [many, room]) {
      const sheet = packTightly(splitIntoSheets(items, 2048)[0] as Size[], 2048);
      expect(sheet.places).toHaveLength(items.length);
      expectNoOverlaps(sheet);
      expect(areaOf(sheet)).toBeLessThan(1.25 * items.reduce((sum, item) => sum + areaOf(item), 0));
    }
  });

  it('stays within the limit', () => {
    const { width, height } = packTightly(Array(16).fill(size(500, 500)), 2048);
    expect([width, height]).toEqual([2048, 2048]);
  });

  it('has room for an item over the limit', () => {
    expectNoOverlaps(packTightly([size(3000, 200)], 2048));
    expectNoOverlaps(packTightly([size(200, 3000)], 2048));
  });
});

describe('splitIntoSheets', () => {
  it('makes nothing from nothing', () => {
    expect(splitIntoSheets([], 100)).toEqual([]);
  });

  it('starts another when one is full', () => {
    const sheets = splitIntoSheets(Array(5).fill(size(50, 50)), 100);
    expect(sheets.map((items) => items.length)).toEqual([4, 1]);
  });

  it('gives an item over the limit a sheet of its own', () => {
    expect(splitIntoSheets([size(10, 10), size(300, 200)], 100)).toEqual([[size(300, 200)], [size(10, 10)]]);
  });

  it('keeps every item', () => {
    const sheets = splitIntoSheets(many, 128);
    expect(sheets.flat()).toHaveLength(many.length);
    for (const items of sheets) {
      const sheet = packTightly(items, 128);
      expect(Math.max(sheet.width, sheet.height)).toBeLessThanOrEqual(128);
      expectNoOverlaps(sheet);
    }
  });
});
