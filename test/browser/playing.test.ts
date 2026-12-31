// Playing animations: when they are drawn, when they end and what that costs.

import type { Page } from '@playwright/test';
import type { WithBonesElement } from '../../src/element.ts';
import { colours, element, expect, flag, GREEN, open, RED, seen, test } from './page.ts';

test('shows the layout without an animation, and then rests', async ({ page }) => {
  await open(page, flag());
  await expect.poll(() => colours(page)).toEqual({ left: RED, right: GREEN });
  await page.waitForTimeout(200);
  const { frames } = await seen(page);
  await page.waitForTimeout(300);
  expect((await seen(page)).frames).toBe(frames);
});

test('does nothing more when an animation ends, but is ready to start again', async ({ page }) => {
  await open(page, flag('animation="lose green"'));
  await expect.poll(() => seen(page)).toMatchObject({ finished: 1 });
  await page.waitForTimeout(100);
  const { frames } = await seen(page);
  expect(await element(page, (e) => [e.ended, e.currentTime === e.duration])).toEqual([true, true]);
  await page.waitForTimeout(3_500);
  expect(await seen(page)).toMatchObject({ frames, finished: 1, made: 1, live: 1, decoded: 1 });
  const { left, right } = (await colours(page)) ?? {};
  expect(left).toEqual(RED);
  expect(right?.[3]).toBe(0);
  await element(page, (e) => e.play());
  await expect.poll(() => seen(page)).toMatchObject({ finished: 2, made: 1, decoded: 1 });
});

test('lets its image go off screen, and gets it back', async ({ page }) => {
  await open(page, `${flag('animation="lose green"')}<div style="height: 5000px"></div>`);
  await expect.poll(() => seen(page)).toMatchObject({ finished: 1, live: 1 });
  await page.evaluate(() => scrollTo(0, 4000));
  await expect.poll(() => seen(page), { timeout: 6_000 }).toMatchObject({ made: 1, live: 0 });
  await page.evaluate(() => scrollTo(0, 0));
  await expect.poll(async () => (await colours(page))?.left).toEqual(RED);
  await element(page, (e) => e.setAnimation('lose red'));
  await expect.poll(() => seen(page)).toMatchObject({ finished: 2, made: 2, live: 1, decoded: 2 });
  expect((await colours(page))?.right).toEqual(GREEN);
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
  await open(page, flag('animation="lose green" paused'));
  await element(page, (e) => {
    e.onfinish = () => {
      if (e.animation === 'lose green') e.setAnimation('lose red');
    };
    e.play();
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

test('finishes off screen, without drawing', async ({ page }) => {
  await open(page, `<div style="height: 5000px"></div>${flag('animation="lose green"')}`);
  await expect.poll(() => seen(page)).toMatchObject({ frames: 0, finished: 1, made: 0, decoded: 0 });
  expect(await element(page, (e) => [e.ended, e.shadowRoot?.querySelector('canvas')?.width])).toEqual([
    true,
    0,
  ]);
  await element(page, (e) => e.scrollIntoView());
  await expect.poll(async () => (await colours(page))?.right[3]).toBe(0);
  expect((await seen(page)).finished).toBe(1);
});

test('finishes in a hidden tab, which has no frames', async ({ page }) => {
  await open(page, flag('animation="lose green" paused'));
  await expect.poll(() => colours(page)).not.toBeNull();
  await page.waitForTimeout(100);
  await element(page, (e) => {
    Object.defineProperty(document, 'hidden', { value: true });
    window.requestAnimationFrame = () => 1;
    e.play();
  });
  await expect.poll(() => seen(page)).toMatchObject({ finished: 1 });
});

test('stays together with others, on screen or not', async ({ page }) => {
  await open(page, `${flag()}<div style="height: 5000px"></div>${flag()}`);
  await expect.poll(() => colours(page)).not.toBeNull();
  const apart = () =>
    page.evaluate(() => {
      const [a, b] = [...document.querySelectorAll('with-bones')].map((e) => e.currentTime);
      return (a as number) - (b as number);
    });
  // One starts after the page was busy, but in the same task.
  await page.evaluate(() => {
    for (const e of document.querySelectorAll('with-bones')) {
      e.setAnimation('blink');
      const until = performance.now() + 50;
      while (performance.now() < until);
    }
  });
  await page.waitForTimeout(500);
  expect(await apart()).toBe(0);

  // A chain that starts each animation when the one before it ends.
  await page.evaluate(() => {
    for (const e of document.querySelectorAll('with-bones')) {
      let left = 5;
      e.onfinish = () => e.setAnimation(--left > 0 ? 'lose red' : 'blink');
      e.setAnimation('lose green');
    }
  });
  await expect
    .poll(() =>
      page.evaluate(() => [...document.querySelectorAll('with-bones')].every((e) => e.animation === 'blink')),
    )
    .toBe(true);
  expect(Math.abs(await apart())).toBeLessThan(0.0001);
});

for (const [name, change] of [
  ['null', (e: WithBonesElement) => e.setAnimation(null)],
  ['an empty name', (e: WithBonesElement) => e.setAnimation('')],
  ['an empty attribute', (e: WithBonesElement) => e.setAttribute('animation', '')],
  ['no attribute', (e: WithBonesElement) => e.removeAttribute('animation')],
] as const)
  test(`shows the layout with ${name}`, async ({ page }) => {
    const warnings: string[] = [];
    page.on('console', (message) => warnings.push(message.text()));
    await open(page, flag('animation="lose green"'));
    await expect.poll(async () => (await colours(page))?.right[3]).toBe(0);
    await element(page, change);
    await expect.poll(() => colours(page)).toEqual({ left: RED, right: GREEN });
    expect(await element(page, (e) => [e.animation, e.duration, e.currentTime])).toEqual([null, 0, 0]);
    expect(warnings.filter((text) => text.includes('with-bones'))).toEqual([]);
  });

test('setting the time is cheap, and draws once at most', async ({ page }) => {
  await open(page, `${flag('animation="lose green" paused')}<div style="height: 5000px"></div>`);
  await expect.poll(() => colours(page)).not.toBeNull();
  await page.waitForTimeout(100);
  const set = (times: number, step: number) =>
    page.evaluate(
      ([times, step]) => {
        const e = document.querySelector('with-bones') as WithBonesElement;
        const start = performance.now();
        for (let i = 0; i < times; i++) e.currentTime = 0.1 + (i % 100) * step;
        return (performance.now() - start) / times;
      },
      [times, step] as const,
    );
  const before = (await seen(page)).frames;
  expect(await set(10_000, 0.001)).toBeLessThan(0.05); // milliseconds each
  await page.waitForTimeout(100);
  expect((await seen(page)).frames).toBe(before + 1);
  // The time that it has already, and any time off screen, need no drawing.
  await element(page, (e) => {
    e.currentTime = 0.1;
  });
  await page.waitForTimeout(100);
  const { frames } = await seen(page);
  await set(100, 0);
  await page.evaluate(() => scrollTo(0, 4000));
  await expect.poll(() => element(page, (e) => e.shadowRoot?.querySelector('canvas')?.width)).toBe(0);
  await set(100, 0.001);
  await page.waitForTimeout(100);
  expect((await seen(page)).frames).toBe(frames);
});

test('hundreds share one WebGL context', async ({ page }) => {
  await open(page, flag('animation="blink"', 'width: 16px').repeat(300));
  await expect.poll(() => colours(page)).not.toBeNull();
  await page.waitForTimeout(300);
  expect(await seen(page)).toMatchObject({ made: 1, live: 1 });
  await page.evaluate(() => document.body.replaceChildren());
  await expect.poll(() => seen(page), { timeout: 6_000 }).toMatchObject({ live: 0 });
});

test('a loop keeps playing when reduced motion is turned on', async ({ page }) => {
  await open(page, flag('animation="blink"'));
  await expect.poll(() => colours(page)).not.toBeNull();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const { frames } = await seen(page);
  await expect.poll(async () => (await seen(page)).frames).toBeGreaterThan(frames + 3);
});

test('a non-looping animation plays from the start with reduced motion enabled', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, flag('animation="lose green" paused'));
  await expect.poll(() => colours(page)).toEqual({ left: RED, right: GREEN });
  const start = await element(page, (e) => {
    e.play();
    return e.currentTime;
  });
  expect(start).toBe(0);
  await expect.poll(() => seen(page)).toMatchObject({ finished: 1 });
  expect((await colours(page))?.right[3]).toBe(0);
});

/** How often the first element was drawn in a second. */
const drawsPerSecond = (page: Page) =>
  page.evaluate(async () => {
    const draw = CanvasRenderingContext2D.prototype.drawImage;
    let draws = 0;
    CanvasRenderingContext2D.prototype.drawImage = function (this: unknown, ...args: unknown[]) {
      draws++;
      return Reflect.apply(draw, this, args);
    } as typeof draw;
    await new Promise((done) => setTimeout(done, 1000));
    CanvasRenderingContext2D.prototype.drawImage = draw;
    return draws;
  });

test('max-fps draws less often, and still ends on time with the last picture', async ({ page }) => {
  await open(page, flag('animation="blink" max-fps="5"'));
  await expect.poll(() => colours(page)).not.toBeNull();
  const draws = await drawsPerSecond(page);
  expect(draws).toBeGreaterThanOrEqual(3);
  expect(draws).toBeLessThanOrEqual(7);
  // One frame every ten seconds, but the end does not wait for it.
  await element(page, (e) => {
    e.maxFps = 0.1;
    e.setAnimation('lose green', { loop: false });
  });
  await expect.poll(() => seen(page), { timeout: 2_000 }).toMatchObject({ finished: 1 });
  expect((await colours(page))?.right[3]).toBe(0);
});
