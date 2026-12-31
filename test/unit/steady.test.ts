import { expect, test } from 'vitest';
import { SteadySize } from '../../src/steady.ts';

const small = { width: 200, height: 100 };
const large = { width: 900, height: 300 };

test('goes in steps', () => {
  expect(new SteadySize().fit(large, 0)).toEqual({ width: 1024, height: 512 });
});

test('stays the same when frames take turns needing more and less', () => {
  const steady = new SteadySize();
  const sizes = new Set<string>();
  for (let i = 0; i < 600; i++) {
    const { width, height } = steady.fit(i % 4 === 0 ? large : small, i * 16.7);
    sizes.add(`${width}x${height}`);
  }
  expect([...sizes]).toEqual(['1024x512']);
});

test('grows at once, and shrinks after a while', () => {
  const steady = new SteadySize();
  expect(steady.fit(small, 0)).toEqual({ width: 256, height: 256 });
  expect(steady.fit(large, 10)).toEqual({ width: 1024, height: 512 });
  expect(steady.fit(small, 500)).toEqual({ width: 1024, height: 512 });
  steady.fit(small, 1100);
  expect(steady.fit(small, 2200)).toEqual({ width: 256, height: 256 });
});
