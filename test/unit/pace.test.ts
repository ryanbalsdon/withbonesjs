import { expect, test } from 'vitest';
import { Pace } from '../../src/pace.ts';

/** How many frames each turn waits for, on a screen whose times are a little off. */
function gaps(fps: number, screen: number, frames = 600): number[] {
  const pace = new Pace();
  const due: number[] = [];
  for (let i = 0; i < frames; i++) if (pace.isDue(fps, (i * 1000) / screen + (i % 3) * 0.3)) due.push(i);
  return due.slice(1).map((frame, i) => frame - (due[i] as number));
}

test('draws every frame without a limit, or with one that the screen does not reach', () => {
  expect(new Set(gaps(Number.POSITIVE_INFINITY, 60))).toEqual(new Set([1]));
  expect(new Set(gaps(60, 60))).toEqual(new Set([1]));
  expect(new Set(gaps(100, 60))).toEqual(new Set([1]));
});

test('is steady when the rate fits the screen', () => {
  expect(new Set(gaps(30, 60))).toEqual(new Set([2]));
  expect(new Set(gaps(20, 60))).toEqual(new Set([3]));
  expect(new Set(gaps(30, 120))).toEqual(new Set([4]));
});

test('keeps the average when it does not fit', () => {
  const turns = gaps(25, 60).length;
  expect(turns).toBeGreaterThan(245);
  expect(turns).toBeLessThan(255);
});

test('gives everything with the same rate the same frames', () => {
  const pace = new Pace();
  expect([pace.isDue(30, 0), pace.isDue(30, 0)]).toEqual([true, true]);
  expect([pace.isDue(30, 16), pace.isDue(30, 16)]).toEqual([false, false]);
});

test('does not hurry to catch up after a pause', () => {
  const pace = new Pace();
  pace.isDue(30, 0);
  expect([5000, 5017, 5033].map((time) => pace.isDue(30, time))).toEqual([true, false, true]);
});
