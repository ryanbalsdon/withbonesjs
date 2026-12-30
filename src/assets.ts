// A sprite and its image. `loadAsset` gets them, once for each URL, and every element that shows it shares the
// result.

import { Bounds } from './bounds.ts';
import type { Mesh } from './mesh.ts';
import { type Size, type View, viewOf } from './view.ts';
import { type AnimationInfo, loadLibrary, loadSprite, type Sprite } from './wasm.ts';

const POSES_TO_MEASURE = 32;

export class Asset {
  readonly animations: ReadonlyMap<string, AnimationInfo>;
  readonly #sprite: Sprite;
  /** The image as it was downloaded. It is kept, and only decoded while something needs it. */
  readonly #file: Blob;
  #bitmap: ImageBitmap | null = null;
  #decoding: Promise<void> | null = null;
  #defaultView: View | null = null;

  constructor(sprite: Sprite, file: Blob) {
    this.#sprite = sprite;
    this.#file = file;
    this.animations = new Map(sprite.animations.map((animation) => [animation.name, animation]));
  }

  /** The size of the image that the places in the file are measured in. */
  get imageSize(): Size {
    return this.#sprite.imageSize;
  }

  /** What to show unless an element chooses. */
  get defaultView(): View {
    this.#defaultView ??= this.#frame ?? this.#measure();
    return this.#defaultView;
  }

  /** Null shows the layout. The time is in seconds. */
  pose(animation: string | null, time: number): Mesh {
    return this.#sprite.pose(animation, time);
  }

  /** The decoded image, or null until `decode` is done. */
  get bitmap(): ImageBitmap | null {
    return this.#bitmap;
  }

  decode(): Promise<void> {
    this.#decoding ??= createImageBitmap(this.#file, { premultiplyAlpha: 'premultiply' }).then((bitmap) => {
      this.#bitmap = bitmap;
    });
    return this.#decoding;
  }

  /** Drops the decoded image, which is much larger than the file. */
  dropBitmap(): void {
    if (!this.#bitmap) return;
    this.#bitmap.close();
    this.#bitmap = null;
    this.#decoding = null;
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

const assets = new Map<string, Promise<Asset>>();

export function loadAsset(url: string): Promise<Asset> {
  let asset = assets.get(url);
  if (!asset) {
    asset = fetchAsset(url);
    assets.set(url, asset);
    asset.catch(() => assets.delete(url)); // so that the next element tries again
  }
  return asset;
}

async function fetchAsset(url: string): Promise<Asset> {
  const [response] = await Promise.all([fetchOk(url), loadLibrary()]);
  const sprite = await loadSprite(await response.text()).catch((error: Error) => {
    throw new Error(`${url}: ${error.message}`);
  });
  if (!sprite.imageFile) throw new Error(`${url}: it does not name an image`);
  const image = await fetchOk(new URL(sprite.imageFile, url).href);
  return new Asset(sprite, await image.blob());
}

async function fetchOk(url: string): Promise<Response> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status} ${response.statusText}`);
  return response;
}
