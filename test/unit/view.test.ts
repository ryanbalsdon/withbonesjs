import { describe, expect, it } from 'vitest';
import { Bounds, parseViewbox } from '../../src/view.ts';

const image = { width: 200, height: 100 };

describe('parseViewbox', () => {
  it('turns pixels from the top left into widths of the image from the lower left', () => {
    expect(parseViewbox('20 10 100 50', image)).toEqual({ x: 0.1, y: 0.2, width: 0.5, height: 0.25 });
  });

  it('takes commas and places outside the image', () => {
    expect(parseViewbox(' -20, 0, 200,100 ', image)).toEqual({ x: -0.1, y: 0, width: 1, height: 0.5 });
  });

  it.each([null, '', '1 2 3', '1 2 3 4 5', 'a b c d', '0 0 0 10', '0 0 10 -1'])('refuses %j', (text) => {
    expect(parseViewbox(text, image)).toBeNull();
  });
});

describe('Bounds', () => {
  const mesh = (points: [x: number, y: number, alpha: number][]) => ({
    count: points.length,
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
