// A sprite's JSON file: its animations, and which part of it to show. `loadFile` gets one.

import { Bounds } from './bounds.ts';
import { fetchOk, once } from './fetch.ts';
import type { Mesh } from './mesh.ts';
import { type Size, type View, viewOf } from './view.ts';
import { type AnimationInfo, type DrawnMesh, loadLibrary, loadSprite, type Sprite } from './wasm.ts';

const POSES_TO_MEASURE = 32;

/** Every element that shows it shares the result, whatever image it is drawn with. */
export const loadFile = once(async (url) => {
  const [response] = await Promise.all([fetchOk(url), loadLibrary()]);
  const sprite = await loadSprite(await response.text()).catch((error: Error) => {
    throw new Error(`${url}: ${error.message}`);
  });
  return new SpriteFile(sprite, url);
});

export class SpriteFile {
  /** Where the image is that the file names, or null if it does not. */
  readonly imageUrl: string | null;
  readonly animations: ReadonlyMap<string, AnimationInfo>;
  readonly #sprite: Sprite;
  #defaultView: View | null = null;
  #detail: number | null = null;

  constructor(sprite: Sprite, url: string) {
    this.#sprite = sprite;
    this.imageUrl = sprite.imageFile ? new URL(sprite.imageFile, url).href : null;
    this.animations = new Map(sprite.animations.map((animation) => [animation.name, animation]));
  }

  /** What the places in the file are measured in. The image that it is drawn with can be larger or smaller. */
  get imageSize(): Size {
    return this.#sprite.imageSize;
  }

  /** What to show unless an element chooses. */
  get defaultView(): View {
    this.#defaultView ??= this.#frame ?? this.#measure();
    return this.#defaultView;
  }

  /** How many pixels an image of this width has for this part of the sprite. Drawing more shows nothing new. */
  pixelsIn(view: View, imageWidth: number): Size {
    this.#detail ??= this.pose(null, 0).detail(this.imageSize.height / this.imageSize.width) || 1;
    const pixels = this.#detail * imageWidth;
    return { width: view.width * pixels, height: view.height * pixels };
  }

  /** Null shows the layout. The time is in seconds. */
  pose(animation: string | null, time: number): Mesh {
    return this.#sprite.pose(animation, time);
  }

  newDrawnMesh(): DrawnMesh {
    return this.#sprite.newDrawnMesh();
  }

  /** Like `Sprite.poseInto`. */
  poseInto(...pose: Parameters<Sprite['poseInto']>): boolean {
    return this.#sprite.poseInto(...pose);
  }

  /** The area that the artist meant to be seen, if the file says. */
  get #frame(): View | null {
    const { frameSize, imageSize } = this.#sprite;
    return frameSize && viewOf(0, 0, frameSize, imageSize);
  }

  /** The rectangle around the layout and every animation, so that changing the animation keeps the size. */
  #measure(): View {
    const bounds = new Bounds();
    bounds.add(this.pose(null, 0));
    for (const { name, length } of this.animations.values())
      for (let i = 0; i < POSES_TO_MEASURE; i++) bounds.add(this.pose(name, (i / POSES_TO_MEASURE) * length));
    return bounds.view ?? viewOf(0, 0, this.imageSize, this.imageSize);
  }
}
