import type { Asset } from './assets.ts';
import type { View } from './view.ts';
import type { Mesh } from './wasm.ts';

/** One element's next picture. The canvas already has the right size. */
export interface Picture {
  context: CanvasRenderingContext2D;
  /** Its bitmap is ready. */
  asset: Asset;
  view: View;
  width: number;
  height: number;
  pose(): Mesh;
}
