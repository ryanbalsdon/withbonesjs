// Keeping the sheet's size steady.

import { expect, test } from 'vitest';
import * as sheets from '../../src/sheet.ts';
import { SteadySheet } from '../../src/steady.ts';
import type { Size } from '../../src/view.ts';

const size = (width: number, height: number) => ({ width, height });
const small = [size(60, 60)];
const large = [size(200, 200), size(200, 200), size(200, 100)];

/** The different sizes that a run of frames has. */
function sizes(frames: (i: number) => Size[], count = 600): string[] {
  const steady = new SteadySheet(2048);
  const seen = new Set<string>();
  for (let i = 0; i < count; i++) {
    const { width, height, places } = steady.pack(frames(i), i * 16.7);
    for (const { item, x, y } of places) {
      expect(x + item.width).toBeLessThanOrEqual(width);
      expect(y + item.height).toBeLessThanOrEqual(height);
    }
    seen.add(`${width}x${height}`);
  }
  return [...seen];
}

test('stays the same when frames take turns needing more and less', () => {
  expect(sizes((i) => (i % 4 === 0 ? large : small))).toHaveLength(1);
});

test('settles when frames take turns with different shapes', () => {
  const wide = [size(1000, 60)];
  const tall = [size(60, 1000)];
  const steady = new SteadySheet(2048);
  let changes = 0;
  let last = '';
  for (let i = 0; i < 600; i++) {
    const { width, height } = steady.pack(i % 2 ? wide : tall, i * 16.7);
    if (`${width}x${height}` !== last) changes++;
    last = `${width}x${height}`;
  }
  expect(changes).toBeLessThan(30); // in ten seconds
});

test('grows at once, and shrinks after a while', () => {
  const steady = new SteadySheet(2048);
  const area = (items: Size[], now: number) => sheets.areaOf(steady.pack(items, now));
  const least = area(small, 0);
  const most = area(large, 10);
  expect(most).toBeGreaterThan(least);
  expect(area(small, 500)).toBe(most);
  area(small, 1100);
  expect(area(small, 2200)).toBe(least);
});
