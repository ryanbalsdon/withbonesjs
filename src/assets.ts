// Files. Each one is loaded once, and every element that shows it shares the result.

import { Bounds, type Size, type View, viewOf } from './view.ts';
import { loadBones, type Mesh, type Sprite } from './wasm.ts';

export interface AnimationInfo {
  name: string;
  /** In seconds. */
  length: number;
  looping: boolean;
}

interface SpriteFile {
  image?: { size?: [number, number]; frame?: [number, number] };
  animations?: { name: string; looping?: boolean }[];
}

const POSES_TO_MEASURE = 32;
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
  const [bones, response] = await Promise.all([loadBones(), fetchOk(url)]);
  const text = await response.text();
  let sprite: Sprite;
  try {
    sprite = bones.load(text);
  } catch (error) {
    throw new Error(`${url}: ${(error as Error).message}`);
  }
  if (!sprite.imageFile) throw new Error(`${url}: it does not name an image`);
  const image = await fetchOk(new URL(sprite.imageFile, url).href);
  return new Asset(sprite, JSON.parse(text) as SpriteFile, await image.blob());
}

async function fetchOk(url: string): Promise<Response> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status} ${response.statusText}`);
  return response;
}

export class Asset {
  /** The size of the image that the places in the file are measured in. */
  readonly imageSize: Size;
  readonly animations: ReadonlyMap<string, AnimationInfo>;
  readonly #sprite: Sprite;
  /** The area that the artist meant to be seen. */
  readonly #frame: View | null;
  // The compressed file is kept, and only decoded while something needs it.
  readonly #file: Blob;
  #bitmap: ImageBitmap | null = null;
  #decoding: Promise<void> | null = null;
  #view: View | undefined;

  constructor(sprite: Sprite, file: SpriteFile, image: Blob) {
    this.#sprite = sprite;
    this.#file = image;
    const [width = 1, height = 1] = file.image?.size ?? [];
    this.imageSize = { width, height };
    const frame = file.image?.frame;
    this.#frame = frame ? viewOf(0, 0, { width: frame[0], height: frame[1] }, this.imageSize) : null;
    this.animations = new Map(
      (file.animations ?? []).map(({ name, looping = false }) => [
        name,
        { name, looping, length: sprite.lengthOf(name) },
      ]),
    );
  }

  pose(animation: string | null, time: number): Mesh {
    return this.#sprite.pose(animation, time);
  }

  /**
   * What to show unless an element chooses: the file's frame. Without one, it is the rectangle around the
   * layout and every animation, so that changing the animation keeps the size.
   */
  get defaultView(): View {
    this.#view ??= this.#frame ?? this.#measure();
    return this.#view;
  }

  #measure(): View {
    const bounds = new Bounds();
    bounds.add(this.pose(null, 0));
    for (const { name, length } of this.animations.values())
      for (let i = 0; i < POSES_TO_MEASURE; i++) bounds.add(this.pose(name, (i / POSES_TO_MEASURE) * length));
    return bounds.view ?? viewOf(0, 0, this.imageSize, this.imageSize);
  }

  /** The decoded image, or null if `decode` has to be called first. */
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
}
