// What a renderer needs to draw one element, or the piece of it that has changed.

import type { SpriteImage } from './image.ts';
import type { Mesh } from './mesh.ts';
import type { Piece } from './piece.ts';
import type { View } from './view.ts';

/** It goes into this piece of the canvas, and nothing outside may change. */
export interface Picture extends Piece {
  /** Of the element's own canvas, which already has the right size. */
  context: CanvasRenderingContext2D;
  /** Its bitmap is ready. */
  image: SpriteImage;
  /** What the piece shows. */
  view: View;
  /** Get it again for each picture that is drawn, because C's memory can move in between. */
  readonly mesh: Mesh;
}
