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
}
