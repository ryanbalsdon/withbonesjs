// The triangles of one pose. Only this file knows how the C library lays them out in memory.

/** How many numbers each vertex has in each array. */
export const MESH_SIZES = { positions: 3, uvs: 2, colours: 4 } as const;

export type MeshArray = keyof typeof MESH_SIZES;

/** Three vertices for each triangle. Only good until the next pose. */
export class Mesh implements Record<MeshArray, Float32Array<ArrayBuffer>> {
  /** The number of vertices. */
  readonly count: number;
  /** x, y and z, with y pointing up. The width of the sprite's image is 1. */
  readonly positions: Float32Array<ArrayBuffer>;
  /** From (0, 0) at the top left of the image to (1, 1). */
  readonly uvs: Float32Array<ArrayBuffer>;
  /** Red, green, blue and alpha, already multiplied by alpha. */
  readonly colours: Float32Array<ArrayBuffer>;

  constructor(count: number, arrays: Record<MeshArray, Float32Array<ArrayBuffer>>) {
    this.count = count;
    this.positions = arrays.positions;
    this.uvs = arrays.uvs;
    this.colours = arrays.colours;
  }

  x(vertex: number): number {
    return this.positions[MESH_SIZES.positions * vertex] as number;
  }

  y(vertex: number): number {
    return this.positions[MESH_SIZES.positions * vertex + 1] as number;
  }

  u(vertex: number): number {
    return this.uvs[MESH_SIZES.uvs * vertex] as number;
  }

  v(vertex: number): number {
    return this.uvs[MESH_SIZES.uvs * vertex + 1] as number;
  }

  alpha(vertex: number): number {
    return this.colours[MESH_SIZES.colours * vertex + 3] as number;
  }

  /**
   * How much smaller the most detailed triangle is than its piece of the image. It is 1 if they are the same
   * size, and 0 without triangles. The shape is the image's height divided by its width.
   */
  detail(shape: number): number {
    let most = 0;
    for (let i = 0; i < this.count; i += 3) {
      const drawn = area(this.x(i), this.y(i), this.x(i + 1), this.y(i + 1), this.x(i + 2), this.y(i + 2));
      const cut = area(this.u(i), this.v(i), this.u(i + 1), this.v(i + 1), this.u(i + 2), this.v(i + 2));
      if (drawn > 0) most = Math.max(most, (cut * shape) / drawn);
    }
    return Math.sqrt(most);
  }
}

/** Of a triangle, twice. */
function area(x0: number, y0: number, x1: number, y1: number, x2: number, y2: number): number {
  return Math.abs((x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0));
}
