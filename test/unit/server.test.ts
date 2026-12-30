// What happens without a browser.

import { expect, it } from 'vitest';

it('can be imported where there is no browser', async () => {
  expect(globalThis.HTMLElement).toBeUndefined();
  const { WithBonesElement } = await import('../../src/index.ts');
  expect(WithBonesElement).toBeTypeOf('function');
});
