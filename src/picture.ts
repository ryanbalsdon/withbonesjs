// What a renderer needs to draw one element.

import type { SpriteImage } from './image.ts';
import type { Mesh } from './mesh.ts';
import type { View } from './view.ts';

export interface Picture {
  /** Of the element's own canvas, which already has the right size. */
  context: CanvasRenderingContext2D;
  /** Its bitmap is ready. */
  image: SpriteImage;
  view: View;
  width: number;
  height: number;
  pose(): Mesh;
}
