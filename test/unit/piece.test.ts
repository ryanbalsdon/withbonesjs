import { expect, test } from 'vitest';
import { contains, overlap, pieceIn, viewOfPiece } from '../../src/piece.ts';

const view = { x: 1, y: 2, width: 2, height: 1 };
const canvas = { width: 200, height: 100 }; // 100 pixels for each unit

test('is where the box is on the canvas, from the top left, with a margin', () => {
  const box = { left: 1.5, right: 1.7, bottom: 2.6, top: 2.9 };
  expect(pieceIn(box, view, canvas)).toEqual({ x: 49, y: 9, width: 22, height: 32 });
});

test('stays on the canvas', () => {
  const everywhere = { left: -Infinity, bottom: -Infinity, right: Infinity, top: Infinity };
  expect(pieceIn(everywhere, view, canvas)).toEqual({ x: 0, y: 0, ...canvas });
  expect(pieceIn({ left: 5, right: 6, bottom: 2, top: 3 }, view, canvas)).toBeNull();
  expect(pieceIn({ left: 1, right: 2, bottom: 0, top: 1 }, view, canvas)).toBeNull();
});

test('shows its part of the view', () => {
  expect(viewOfPiece({ x: 0, y: 0, ...canvas }, view, canvas)).toEqual(view);
  const part = viewOfPiece({ x: 50, y: 10, width: 20, height: 30 }, view, canvas);
  expect(part.x).toBeCloseTo(1.5);
  expect(part.y).toBeCloseTo(2.6);
  expect(part.width).toBeCloseTo(0.2);
  expect(part.height).toBeCloseTo(0.3);
});

test('overlap is what two pieces share, and contains is whether that is all of one', () => {
  const a = { x: 0, y: 0, width: 10, height: 10 };
  const b = { x: 6, y: 2, width: 10, height: 4 };
  expect(overlap(a, b)).toEqual({ x: 6, y: 2, width: 4, height: 4 });
  expect(contains(a, b)).toBe(false);
  expect(contains(a, { x: 6, y: 2, width: 4, height: 4 })).toBe(true);
  expect(overlap(a, { ...b, x: 20 }).width).toBe(0);
  expect(contains(a, { ...b, x: 20 })).toBe(false);
  expect(contains(a, { x: 20, y: 0, width: 0, height: 4 })).toBe(true);
});
