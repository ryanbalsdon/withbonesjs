// Which piece of an element's canvas has to be drawn again. The main function is `pieceIn`.

import type { Size, View } from './view.ts';

/** In the mesh's units. It can be infinite. */
export interface Box {
  left: number;
  bottom: number;
  right: number;
  top: number;
}

/** In whole pixels of the canvas, from the top left. */
export interface Piece extends Size {
  x: number;
  y: number;
}

/** In pixels. The edges of triangles are smooth, and that can reach into the next pixel. */
const MARGIN = 1;

/** The part of the box that is on a canvas of this size, which shows this view. Null if there is none. */
export function pieceIn(box: Box, view: View, canvas: Size): Piece | null {
  const across = canvas.width / view.width;
  const down = canvas.height / view.height;
  const x = Math.max(0, Math.floor((box.left - view.x) * across) - MARGIN);
  const y = Math.max(0, Math.floor((view.y + view.height - box.top) * down) - MARGIN);
  const right = Math.min(canvas.width, Math.ceil((box.right - view.x) * across) + MARGIN);
  const bottom = Math.min(canvas.height, Math.ceil((view.y + view.height - box.bottom) * down) + MARGIN);
  return right > x && bottom > y ? { x, y, width: right - x, height: bottom - y } : null;
}

/** What they share. Its width or height is 0 if that is nothing. */
export function overlap(a: Piece, b: Piece): Piece {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const right = Math.min(a.x + a.width, b.x + b.width);
  const bottom = Math.min(a.y + a.height, b.y + b.height);
  return { x, y, width: Math.max(0, right - x), height: Math.max(0, bottom - y) };
}

/** Whether all of the inner one is in the outer one. */
export function contains(outer: Piece, inner: Piece): boolean {
  const shared = overlap(outer, inner);
  return shared.width * shared.height === inner.width * inner.height;
}

/** What the piece shows of the canvas's view. */
export function viewOfPiece({ x, y, width, height }: Piece, view: View, canvas: Size): View {
  const across = view.width / canvas.width;
  const down = view.height / canvas.height;
  return {
    x: view.x + x * across,
    y: view.y + (canvas.height - y - height) * down,
    width: width * across,
    height: height * down,
  };
}
