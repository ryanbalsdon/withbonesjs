// Packing pictures into sheets.

import { describe, expect, it } from 'vitest';
import { packSheets } from '../../src/sheet.ts';

const size = (width: number, height: number) => ({ width, height });

describe('packSheets', () => {
  it('makes nothing from nothing', () => {
    expect(packSheets([], 100)).toEqual([]);
  });

  it('puts items side by side, then in another row', () => {
    const [sheet, ...others] = packSheets([size(60, 20), size(40, 30), size(50, 10)], 100);
    expect(others).toEqual([]);
    expect(sheet).toMatchObject({ width: 100, height: 40 });
    expect(sheet?.places.map(({ x, y }) => [x, y])).toEqual([
      [0, 0],
      [40, 0],
      [0, 30],
    ]);
  });

  it('starts another sheet when one is full', () => {
    const sheets = packSheets(Array(5).fill(size(50, 50)), 100);
    expect(sheets.map(({ places }) => places.length)).toEqual([4, 1]);
  });

  it('gives an item over the limit a sheet of its own', () => {
    const sheets = packSheets([size(10, 10), size(300, 200)], 100);
    expect(sheets.map(({ width, height }) => [width, height])).toEqual([
      [300, 200],
      [10, 10],
    ]);
  });

  it('keeps every item, without overlaps', () => {
    const items = Array.from({ length: 200 }, (_, i) => size(5 + ((i * 37) % 60), 5 + ((i * 53) % 45)));
    const sheets = packSheets(items, 128);
    expect(sheets.flatMap(({ places }) => places.map(({ item }) => item))).toHaveLength(items.length);
    for (const { places, width, height } of sheets) {
      expect(Math.max(width, height)).toBeLessThanOrEqual(128);
      for (const a of places)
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
  });
});
