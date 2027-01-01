// The C library, compiled to WebAssembly. `loadSprite` reads a sprite's file, and the sprite's `pose` turns a
// time into triangles.

import { MESH_SIZES, Mesh, type MeshArray } from './mesh.ts';
import type { Box } from './piece.ts';
import type { Size } from './view.ts';

export interface AnimationInfo {
  name: string;
  /** In seconds. */
  length: number;
  looping: boolean;
}

export class Sprite {
  /** A path from the folder of the sprite's file, or empty. */
  readonly imageFile: string;
  /** What places in the file are measured in. */
  readonly imageSize: Size;
  /** The area that the artist meant to be seen, from the top left of the image. Null if the file does not say. */
  readonly frameSize: Size | null;
  readonly animations: readonly AnimationInfo[];
  readonly #library: Library;
  readonly #pointer: number;
  /** The names of the animations as C strings. */
  readonly #names = new Map<string, number>();

  /** Throws an error that says what is wrong with the text, and where. */
  constructor(library: Library, text: string) {
    const { c } = library;
    this.#library = library;
    this.#pointer = library.loadSprite(text);
    this.imageFile = library.readString(c.bones_image_file(this.#pointer));
    this.imageSize = {
      width: c.bones_image_width(this.#pointer),
      height: c.bones_image_height(this.#pointer),
    };
    const frame = { width: c.bones_frame_width(this.#pointer), height: c.bones_frame_height(this.#pointer) };
    this.frameSize = frame.width > 0 ? frame : null;
    this.animations = this.#readAnimations();
  }

  /** Null shows the layout, where the pieces are before anything moves them. The time is in seconds. */
  pose(animation: string | null, time: number): Mesh {
    const { c } = this.#library;
    const name = animation === null ? 0 : (this.#names.get(animation) ?? 0);
    const count = c.bones_pose(this.#pointer, name, time);
    return meshAt(c, count, {
      positions: c.bones_positions(),
      uvs: c.bones_uvs(),
      colours: c.bones_colours(),
    });
  }

  /** For an element that shows this sprite. Free it when it does not any more. */
  newDrawnMesh(): DrawnMesh {
    return new DrawnMesh(this.#library);
  }

  /**
   * Poses the sprite, and copies what looks different to `drawn`, or everything. Returns whether there is anything
   * to draw. Nobody sees a corner move by less than the distance.
   */
  poseInto(
    drawn: DrawnMesh,
    {
      animation,
      time,
      distance,
      everything,
    }: { animation: string | null; time: number; distance: number; everything: boolean },
  ): boolean {
    const name = animation === null ? 0 : (this.#names.get(animation) ?? 0);
    this.#library.c.bones_pose(this.#pointer, name, time);
    return drawn.update(distance, everything);
  }

  #readAnimations(): AnimationInfo[] {
    const { c } = this.#library;
    const animations: AnimationInfo[] = [];
    for (let i = 0; i < c.bones_animation_count(this.#pointer); i++) {
      const name = this.#library.readString(c.bones_animation_name(this.#pointer, i));
      const pointer = this.#library.newString(name);
      this.#names.set(name, pointer);
      animations.push({
        name,
        length: c.bones_animation_length(this.#pointer, pointer),
        looping: c.bones_is_looping(this.#pointer, pointer) !== 0,
      });
    }
    return animations;
  }
}

/** The triangles that an element was last drawn with. */
export class DrawnMesh {
  readonly #library: Library;
  #pointer: number;

  constructor(library: Library) {
    this.#library = library;
    this.#pointer = library.c.bones_drawn_new();
    if (!this.#pointer) throw new Error('out of memory');
  }

  /** Call it after posing the sprite. */
  update(distance: number, everything: boolean): boolean {
    return this.#library.c.bones_drawn_update(this.#pointer, distance, everything ? 1 : 0) !== 0;
  }

  /** The area with everything that the last update changed. It can be infinite. */
  get changed(): Box {
    const { c } = this.#library;
    const numbers = new Float32Array(c.memory.buffer as ArrayBuffer, c.bones_drawn_changed(this.#pointer), 4);
    const [left, bottom, right, top] = numbers as unknown as [number, number, number, number];
    return { left, bottom, right, top };
  }

  /** Only good until something else is posed or drawn, because C's memory can move. */
  get mesh(): Mesh {
    const { c } = this.#library;
    const pointers = {
      positions: c.bones_drawn_positions(this.#pointer),
      uvs: c.bones_drawn_uvs(this.#pointer),
      colours: c.bones_drawn_colours(this.#pointer),
    };
    return meshAt(c, c.bones_drawn_count(this.#pointer), pointers);
  }

  free(): void {
    this.#library.c.bones_drawn_free(this.#pointer);
    this.#pointer = 0;
  }
}

function meshAt({ memory }: Exports, count: number, pointers: Record<MeshArray, number>): Mesh {
  const arrayAt = (array: MeshArray) =>
    new Float32Array(memory.buffer as ArrayBuffer, pointers[array], count * MESH_SIZES[array]);
  return new Mesh(count, {
    positions: arrayAt('positions'),
    uvs: arrayAt('uvs'),
    colours: arrayAt('colours'),
  });
}

/** Throws an error that says what is wrong with the text, and where. */
export async function loadSprite(text: string): Promise<Sprite> {
  return new Sprite(await loadLibrary(), text);
}

// ---- The library itself, which is only loaded once ----

let wasmUrl: string | URL | undefined;
let loading: Promise<Library> | undefined;

/**
 * Says where `withbones.wasm` is. Only needed if your bundler does not copy it, and only works before the
 * first element loads.
 */
export function setWasmUrl(url: string | URL): void {
  wasmUrl = url;
}

/** Starts loading before there is a sprite to read, to save time. */
export function loadLibrary(): Promise<Library> {
  loading ??= instantiate().catch((error: unknown) => {
    loading = undefined; // so that the next element tries again
    throw error;
  });
  return loading;
}

async function instantiate(): Promise<Library> {
  // Bundlers look for exactly this expression, and copy the file.
  const url = wasmUrl ?? new URL('./withbones.wasm', import.meta.url);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  // Not instantiateStreaming, because it fails on servers that do not know the MIME type.
  const { instance } = await WebAssembly.instantiate(await response.arrayBuffer(), {
    env: { emscripten_notify_memory_growth() {} },
  });
  return new Library(instance.exports as unknown as Exports);
}

/** The C functions, and what it takes to give them text. */
class Library {
  readonly c: Exports;

  constructor(exports: Exports) {
    this.c = exports;
    exports._initialize();
  }

  loadSprite(text: string): number {
    const sprite = this.c.bones_new();
    if (!sprite) throw new Error('out of memory');
    const pointer = this.newString(text);
    const isLoaded = this.c.bones_load(sprite, pointer) !== 0;
    this.c.free(pointer);
    if (isLoaded) return sprite;
    const message = this.readString(this.c.bones_error(sprite));
    this.c.bones_free(sprite);
    throw new Error(message);
  }

  /** Copies text into C's memory, where it stays until it is freed. */
  newString(text: string): number {
    const bytes = new TextEncoder().encode(text);
    const pointer = this.c.malloc(bytes.length + 1);
    if (!pointer) throw new Error('out of memory');
    const memory = new Uint8Array(this.c.memory.buffer, pointer, bytes.length + 1);
    memory.set(bytes);
    memory[bytes.length] = 0;
    return pointer;
  }

  /** Empty for a null pointer. */
  readString(pointer: number): string {
    if (!pointer) return '';
    const memory = new Uint8Array(this.c.memory.buffer);
    return new TextDecoder().decode(memory.subarray(pointer, memory.indexOf(0, pointer)));
  }
}

/** The functions in native/glue.c. Sprites, drawn meshes, names and arrays are pointers. */
interface Exports {
  memory: WebAssembly.Memory;
  _initialize(): void;
  malloc(size: number): number;
  free(pointer: number): void;
  bones_new(): number;
  bones_free(sprite: number): void;
  bones_load(sprite: number, text: number): number;
  bones_error(sprite: number): number;
  bones_pose(sprite: number, animation: number, time: number): number;
  bones_positions(): number;
  bones_uvs(): number;
  bones_colours(): number;
  bones_drawn_new(): number;
  bones_drawn_free(drawn: number): void;
  bones_drawn_update(drawn: number, distance: number, everything: number): number;
  bones_drawn_changed(drawn: number): number;
  bones_drawn_count(drawn: number): number;
  bones_drawn_positions(drawn: number): number;
  bones_drawn_uvs(drawn: number): number;
  bones_drawn_colours(drawn: number): number;
  bones_image_file(sprite: number): number;
  bones_image_width(sprite: number): number;
  bones_image_height(sprite: number): number;
  bones_frame_width(sprite: number): number;
  bones_frame_height(sprite: number): number;
  bones_animation_count(sprite: number): number;
  bones_animation_name(sprite: number, index: number): number;
  bones_animation_length(sprite: number, name: number): number;
  bones_is_looping(sprite: number, name: number): number;
}
