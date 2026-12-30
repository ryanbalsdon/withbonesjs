// What happens when a browser has no WebGL to give, or takes it away.

import { colours, element, expect, flag, GREEN, open, RED, seen, test } from './page.ts';

test('draws with Canvas 2D when there is no WebGL', async ({ page }) => {
  await page.addInitScript(() => {
    OffscreenCanvas.prototype.getContext = () => null;
  });
  await open(page, flag('animation="lose green"'));
  await expect.poll(() => seen(page)).toMatchObject({ finished: 1, made: 0 });
  expect((await colours(page))?.left).toEqual(RED);
  expect((await colours(page))?.right[3]).toBe(0);
});

test('draws with Canvas 2D when there is no OffscreenCanvas', async ({ page }) => {
  await page.addInitScript(() => {
    Reflect.deleteProperty(window, 'OffscreenCanvas');
  });
  await open(page, flag());
  await expect.poll(() => colours(page)).toEqual({ left: RED, right: GREEN });
});

test('keeps going when its context is taken away, and gets another later', async ({ page }) => {
  await open(page, flag('animation="blink"'));
  await expect.poll(() => seen(page)).toMatchObject({ live: 1 });
  await page.evaluate(() => window.seen.contexts[0]?.getExtension('WEBGL_lose_context')?.loseContext());
  const time = await element(page, (e) => e.currentTime);
  await expect.poll(() => element(page, (e) => e.currentTime)).not.toBe(time);
  expect(await seen(page)).toMatchObject({ made: 1, live: 0 }); // it does not fight for it
  expect((await colours(page))?.right).toEqual(GREEN);
  await expect.poll(() => seen(page)).toMatchObject({ made: 2, live: 1 });
  expect((await colours(page))?.right).toEqual(GREEN);
});

test('works on a page that uses up every context', async ({ page }) => {
  await open(page, flag('animation="blink"'));
  await expect.poll(() => seen(page)).toMatchObject({ live: 1 });
  await page.evaluate(() => {
    const others = Array.from({ length: 40 }, () => document.createElement('canvas').getContext('webgl'));
    Object.assign(window, { others });
  });
  await page.waitForTimeout(300);
  const time = await element(page, (e) => e.currentTime);
  await expect.poll(() => element(page, (e) => e.currentTime)).not.toBe(time);
  expect((await colours(page))?.right).toEqual(GREEN);
});
