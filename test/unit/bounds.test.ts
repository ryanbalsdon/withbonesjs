// Measuring what can be seen in some poses.

import { describe, expect, it } from 'vitest';
import { Bounds } from '../../src/bounds.ts';
import { Mesh } from '../../src/mesh.ts';

describe('Bounds', () => {
  const mesh = (points: [x: number, y: number, alpha: number][]) =>
    new Mesh(points.length, {
      positions: new Float32Array(points.flatMap(([x, y]) => [x, y, 0])),
      uvs: new Float32Array(points.length * 2),
      colours: new Float32Array(points.flatMap(([, , alpha]) => [alpha, alpha, alpha, alpha])),
    });

  it('is nothing without any triangles', () => {
    expect(new Bounds().view).toBeNull();
  });

  it('goes around every mesh, and leaves out what cannot be seen', () => {
    const bounds = new Bounds();
    bounds.add(
      mesh([
        [0, 0, 1],
        [1, 2, 1],
        [50, 50, 0],
      ]),
    );
    bounds.add(mesh([[-1, 1, 0.5]]));
    expect(bounds.view).toEqual({ x: -1, y: 0, width: 2, height: 2 });
  });
});
