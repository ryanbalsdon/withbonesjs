import { colours, element, expect, flag, GREEN, open, RED, seen, test } from './page.ts';

test('shows the layout without an animation, and then rests', async ({ page }) => {
  await open(page, flag());
  await expect.poll(() => colours(page)).toEqual({ left: RED, right: GREEN });
  await page.waitForTimeout(200);
  const { frames } = await seen(page);
  await page.waitForTimeout(300);
  expect((await seen(page)).frames).toBe(frames);
});

test('stops using anything when an animation ends', async ({ page }) => {
  await open(page, flag('animation="lose green"'));
  await expect.poll(() => seen(page)).toMatchObject({ finished: 1 });
  const { frames } = await seen(page);
  expect(await element(page, (e) => [e.ended, e.currentTime === e.duration])).toEqual([true, true]);
  // The WebGL context is let go too, and the last picture stays.
  await expect.poll(() => seen(page), { timeout: 6_000 }).toMatchObject({ made: 1, live: 0 });
  expect(await seen(page)).toMatchObject({ frames, finished: 1 });
  const { left, right } = (await colours(page)) ?? {};
  expect(left).toEqual(RED);
  expect(right?.[3]).toBe(0);
});

test('starts again after everything was let go', async ({ page }) => {
  await open(page, flag('animation="lose green"'));
  await expect.poll(() => seen(page), { timeout: 6_000 }).toMatchObject({ finished: 1, live: 0, made: 1 });
  await element(page, (e) => e.play());
  await expect.poll(() => seen(page)).toMatchObject({ finished: 2, made: 2 });
});

test('loops if the file says so, and the attribute decides otherwise', async ({ page }) => {
  await open(page, flag('animation="blink"'));
  await expect.poll(() => colours(page)).not.toBeNull();
  await page.waitForTimeout(700);
  expect(await element(page, (e) => [e.loop, e.ended])).toEqual([true, false]);
  await element(page, (e) => {
    e.loop = false;
  });
  await expect.poll(() => seen(page)).toMatchObject({ finished: 1 });
});

test('setAnimation starts another, with its own choice of looping', async ({ page }) => {
  await open(page, flag('animation="blink"'));
  await expect.poll(() => colours(page)).not.toBeNull();
  await element(page, (e) => e.setAnimation('lose red'));
  await expect.poll(() => seen(page)).toMatchObject({ finished: 1 });
  expect((await colours(page))?.left[3]).toBe(0);
  await element(page, (e) => e.setAnimation('lose green', { loop: true }));
  await page.waitForTimeout(500);
  expect(await element(page, (e) => [e.animation, e.loop, e.ended])).toEqual(['lose green', true, false]);
});

test('onfinish can start the next animation', async ({ page }) => {
  await open(page, flag('animation="lose green"'));
  await element(page, (e) => {
    e.onfinish = () => {
      if (e.animation === 'lose green') e.setAnimation('lose red');
    };
  });
  await expect.poll(() => seen(page)).toMatchObject({ finished: 2 });
  const { left, right } = (await colours(page)) ?? {};
  expect(left?.[3]).toBe(0);
  expect(right).toEqual(GREEN);
});

test('pauses, seeks and goes on', async ({ page }) => {
  await open(page, flag('animation="lose green" paused'));
  await expect.poll(() => colours(page)).toEqual({ left: RED, right: GREEN });
  await element(page, (e) => {
    e.currentTime = 0.15;
  });
  await expect.poll(async () => (await colours(page))?.right[3]).toBeLessThan(200);
  expect(await element(page, (e) => [e.paused, e.currentTime])).toEqual([true, 0.15]);
  await element(page, (e) => e.play());
  await expect.poll(() => seen(page)).toMatchObject({ finished: 1 });
});

test('waits off screen, without any canvas memory', async ({ page }) => {
  await open(page, `<div style="height: 5000px"></div>${flag('animation="lose green"')}`);
  await expect.poll(() => element(page, (e) => e.loaded)).toBe(true);
  await page.waitForTimeout(500);
  expect(await seen(page)).toMatchObject({ frames: 0, finished: 0, made: 0 });
  await element(page, (e) => e.scrollIntoView());
  await expect.poll(() => seen(page)).toMatchObject({ finished: 1 });
  await page.evaluate(() => scrollTo(0, 0));
  await expect.poll(() => element(page, (e) => e.shadowRoot?.querySelector('canvas')?.width)).toBe(0);
  await element(page, (e) => e.scrollIntoView());
  await expect.poll(async () => (await colours(page))?.left).toEqual(RED);
  expect((await seen(page)).finished).toBe(1);
});

test('hundreds share one WebGL context', async ({ page }) => {
  await open(page, flag('animation="blink"', 'width: 16px').repeat(300));
  await expect.poll(() => colours(page)).not.toBeNull();
  await page.waitForTimeout(300);
  expect(await seen(page)).toMatchObject({ made: 1, live: 1 });
  await page.evaluate(() => document.body.replaceChildren());
  await expect.poll(() => seen(page), { timeout: 6_000 }).toMatchObject({ live: 0 });
});

test.describe('for people who prefer less motion', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } });

  test('loops stay still', async ({ page }) => {
    await open(page, flag('animation="blink"'));
    await expect.poll(() => colours(page)).toEqual({ left: RED, right: GREEN });
    const { frames } = await seen(page);
    await page.waitForTimeout(300);
    expect((await seen(page)).frames).toBe(frames);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await expect.poll(async () => (await seen(page)).frames).toBeGreaterThan(frames + 3);
  });

  test('others go straight to their end, and still finish', async ({ page }) => {
    await open(page, flag('animation="lose green"'));
    await expect.poll(() => seen(page)).toMatchObject({ finished: 1 });
    expect((await colours(page))?.right[3]).toBe(0);
  });
});
