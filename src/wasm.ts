// The C library, compiled to WebAssembly. It turns a sprite and a time into triangles.

interface Exports {
  memory: WebAssembly.Memory;
  _initialize(): void;
  malloc(size: number): number;
  free(pointer: number): void;
  bones_new(): number;
  bones_load(sprite: number, text: number): number;
  bones_error(sprite: number): number;
  bones_image(sprite: number): number;
  bones_length(sprite: number, name: number): number;
  bones_pose(sprite: number, name: number, time: number): number;
  bones_positions(): number;
  bones_uvs(): number;
  bones_colours(): number;
}

/** Three vertices for each triangle. Only good until the next pose. */
export interface Mesh {
  count: number;
  /** x, y and z, with y pointing up. The width of the sprite's image is 1. */
  positions: Float32Array<ArrayBuffer>;
  /** From (0, 0) at the top left of the image to (1, 1). */
  uvs: Float32Array<ArrayBuffer>;
  /** Red, green, blue and alpha, already multiplied by alpha. */
  colours: Float32Array<ArrayBuffer>;
}

let wasmUrl: string | URL | undefined;
let loading: Promise<Bones> | undefined;

/**
 * Says where `withbones.wasm` is. Only needed if your bundler does not copy it, and only works before the
 * first element loads.
 */
export function setWasmUrl(url: string | URL): void {
  wasmUrl = url;
}

export function loadBones(): Promise<Bones> {
  loading ??= instantiate().catch((error: unknown) => {
    loading = undefined; // so that the next element tries again
    throw error;
  });
  return loading;
}

async function instantiate(): Promise<Bones> {
  // Bundlers look for exactly this expression, and copy the file.
  const url = wasmUrl ?? new URL('./withbones.wasm', import.meta.url);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  // Not instantiateStreaming, because it fails on servers that do not know the MIME type.
  const { instance } = await WebAssembly.instantiate(await response.arrayBuffer(), {
    env: { emscripten_notify_memory_growth() {} },
  });
  return new Bones(instance.exports as unknown as Exports);
}

export class Bones {
  readonly #c: Exports;

  constructor(exports: Exports) {
    this.#c = exports;
    exports._initialize();
  }

  /** Throws an error that says what is wrong with the text, and where. */
  load(text: string): Sprite {
    const c = this.#c;
    const sprite = c.bones_new();
    const pointer = this.#newString(text);
    const loaded = sprite && c.bones_load(sprite, pointer);
    c.free(pointer);
    if (!loaded) throw new Error(sprite ? this.#read(c.bones_error(sprite)) : 'out of memory');
    return new Sprite(c, sprite, this.#read(c.bones_image(sprite)), (name) => this.#newString(name));
  }

  #newString(text: string): number {
    const bytes = new TextEncoder().encode(text);
    const pointer = this.#c.malloc(bytes.length + 1);
    if (!pointer) throw new Error('out of memory');
    const memory = new Uint8Array(this.#c.memory.buffer, pointer, bytes.length + 1);
    memory.set(bytes);
    memory[bytes.length] = 0;
    return pointer;
  }

  #read(pointer: number): string {
    if (!pointer) return '';
    const memory = new Uint8Array(this.#c.memory.buffer);
    return new TextDecoder().decode(memory.subarray(pointer, memory.indexOf(0, pointer)));
  }
}

export class Sprite {
  readonly imageFile: string;
  readonly #c: Exports;
  readonly #pointer: number;
  readonly #newString: (text: string) => number;
  readonly #names = new Map<string, number>();

  constructor(c: Exports, pointer: number, imageFile: string, newString: (text: string) => number) {
    this.#c = c;
    this.#pointer = pointer;
    this.imageFile = imageFile;
    this.#newString = newString;
  }

  /** In seconds. */
  lengthOf(animation: string): number {
    return this.#c.bones_length(this.#pointer, this.#name(animation));
  }

  /** Null shows the layout, where the pieces are before anything moves them. */
  pose(animation: string | null, time: number): Mesh {
    const c = this.#c;
    const count = c.bones_pose(this.#pointer, animation === null ? 0 : this.#name(animation), time);
    const floats = (pointer: number, size: number) =>
      new Float32Array(c.memory.buffer as ArrayBuffer, pointer, count * size);
    return {
      count,
      positions: floats(c.bones_positions(), 3),
      uvs: floats(c.bones_uvs(), 2),
      colours: floats(c.bones_colours(), 4),
    };
  }

  #name(text: string): number {
    let pointer = this.#names.get(text);
    if (pointer === undefined) {
      pointer = this.#newString(text);
      this.#names.set(text, pointer);
    }
    return pointer;
  }
}
