// Reading the viewbox attribute.

import { describe, expect, it } from 'vitest';
import { parseViewbox } from '../../src/view.ts';

const image = { width: 200, height: 100 };

describe('parseViewbox', () => {
  it('turns pixels from the top left into widths of the image from the lower left', () => {
    expect(parseViewbox('20 10 100 50', image)).toEqual({ x: 0.1, y: 0.2, width: 0.5, height: 0.25 });
  });

  it('takes commas and places outside the image', () => {
    expect(parseViewbox(' -20, 0, 200,100 ', image)).toEqual({ x: -0.1, y: 0, width: 1, height: 0.5 });
  });

  it.each(['', '1 2 3', '1 2 3 4 5', 'a b c d', '0 0 0 10', '0 0 10 -1'])('refuses %j', (text) => {
    expect(parseViewbox(text, image)).toBeNull();
  });
});
