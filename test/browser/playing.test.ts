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
  // Not a rate that fits the blinking, or it could look the same each time and not be drawn at all.
  await open(page, flag('animation="blink" max-fps="7"'));
  await expect.poll(() => colours(page)).not.toBeNull();
  const draws = await drawsPerSecond(page);
  expect(draws).toBeGreaterThanOrEqual(3);
  expect(draws).toBeLessThanOrEqual(9);
  // One frame every ten seconds, but the end does not wait for it.
  await element(page, (e) => {
    e.maxFps = 0.1;
    e.setAnimation('lose green', { loop: false });
  });
  await expect.poll(() => seen(page), { timeout: 2_000 }).toMatchObject({ finished: 1 });
  expect((await colours(page))?.right[3]).toBe(0);
});

test('is not drawn again while it looks the same, but slow movement is not lost', async ({ page }) => {
  await open(page, flag('animation="still"'));
  await expect.poll(() => colours(page)).toEqual({ left: RED, right: GREEN });
  await page.waitForTimeout(100);
  expect(await drawsPerSecond(page)).toBe(0);
  await element(page, (e) => e.setAnimation('creep')); // one pixel each second
  await page.waitForTimeout(100);
  const draws = await drawsPerSecond(page);
  expect(draws).toBeGreaterThanOrEqual(5);
  expect(draws).toBeLessThanOrEqual(12);
});

test('puts the background back where something has moved away, and draws only around it', async ({
  page,
}) => {
  // A green square that slides over a red background.
  const scene = {
    image: { file: 'flag.png', size: [64, 32] },
    layers: [
      { name: 'Background', cut: [2, 2, 30, 30], shape: [0, 0, 64, 32] },
      { name: 'Square', cut: [40, 8, 48, 16], shape: [4, 12, 12, 20], pivot: [8, 16] },
    ],
    animations: [
      {
        name: 'slide',
        length: 1,
        layers: {
          Square: [
            { time: 0, translation: [0, 0], easing: 'linear' },
            { time: 1, translation: [48, 0] },
          ],
        },
      },
    ],
  };
  await page.route('**/flag.json', (route) => route.fulfill({ json: scene }));
  await open(page, flag('animation="slide" paused'));
  await expect.poll(() => colours(page)).not.toBeNull();
  const { rows, areas } = await element(page, async (e) => {
    const canvas = e.shadowRoot?.querySelector('canvas') as HTMLCanvasElement;
    const context = canvas.getContext('2d') as CanvasRenderingContext2D;
    const areas: number[] = [];
    const clear = context.clearRect;
    context.clearRect = (x, y, width, height) => {
      areas.push((width * height) / (canvas.width * canvas.height));
      clear.call(context, x, y, width, height);
    };
    const rows: string[] = [];
    e.play();
    while (!e.ended) {
      await new Promise(requestAnimationFrame);
      const pixels = context.getImageData(0, canvas.height / 2, canvas.width, 1).data;
      let row = '';
      for (let i = 0; i < pixels.length; i += 4) {
        const [red = 0, green = 0, , alpha = 0] = pixels.subarray(i, i + 4);
        row += alpha < 250 ? '?' : green < 5 ? 'r' : red < 5 ? 'g' : '/'; // the edges of the square are mixed
      }
      rows.push(row);
    }
    return { rows, areas: areas.slice(1) }; // playing draws everything once
  });
  expect(rows.length).toBeGreaterThan(5);
  for (const row of rows) expect(row).toMatch(/^r+\/{0,2}g{5,8}\/{0,2}r+$/);
  expect(rows[0]?.indexOf('g')).toBeLessThan(30);
  expect(rows.at(-1)?.indexOf('g')).toBeGreaterThan(48);
  const typical = areas.sort((a, b) => a - b)[Math.floor(areas.length / 2)];
  expect(typical).toBeLessThan(0.3);
});

// The sprite is one colour that fades, so what is out of date has another alpha than the rest.
const fading = {
  image: { file: 'flag.png', size: [64, 32] },
  layers: [{ name: 'All', cut: [2, 2, 30, 30], shape: [0, 0, 64, 32] }],
  animations: [
    {
      name: 'fade',
      length: 20,
      layers: {
        All: [
          { time: 0, alpha: 1, easing: 'linear' },
          { time: 20, alpha: 0 },
        ],
      },
    },
  ],
};

/** The alpha near the four corners of the canvas, in reading order. */
const corners = (page: Page) =>
  element(page, (e) => {
    const canvas = e.shadowRoot?.querySelector('canvas') as HTMLCanvasElement;
    const context = canvas.getContext('2d') as CanvasRenderingContext2D;
    const { width, height } = canvas;
    const places = [2, height - 3].flatMap((y) => [2, width - 3].map((x) => [x, y] as const));
    return places.map(([x, y]) => context.getImageData(x, y, 1, 1).data[3] ?? 0);
  });

for (const [name, transform, seen, scrolled] of [
  ['as it is', 'none', 0, 3],
  ['mirrored', 'scaleX(-1)', 1, 2],
  ['upside down', 'scaleY(-1)', 2, 1],
  ['turned around', 'rotate(180deg)', 3, 0],
] as const)
  test(`draws only what is in the window while a huge one plays, ${name}`, async ({ page }) => {
    await page.route('**/flag.json', (route) => route.fulfill({ json: fading }));
    await open(page, flag('animation="fade"', `width: 6000px; transform: ${transform}`));
    await expect.poll(() => colours(page)).not.toBeNull();
    await page.waitForTimeout(300);
    const first = await corners(page);
    expect(first[seen]).toBeGreaterThan(200);
    expect(first[seen]).toBeLessThan(255);
    for (const corner of [0, 1, 2, 3]) if (corner !== seen) expect(first[corner]).toBe(0);

    await page.evaluate(() => scrollTo(1e6, 1e6));
    await expect.poll(async () => (await corners(page))[scrolled]).toBeGreaterThan(200);
    await page.waitForTimeout(200);
    const second = await corners(page);
    expect(second[seen]).toBeGreaterThan(second[scrolled] ?? 0); // it was left as it was

    await element(page, (e) => e.pause());
    await expect.poll(async () => new Set(await corners(page)).size).toBe(1);
  });

test('draws all of a huge one that is turned by another angle', async ({ page }) => {
  await page.route('**/flag.json', (route) => route.fulfill({ json: fading }));
  await open(
    page,
    flag('animation="fade"', 'width: 6000px; transform: rotate(90deg); transform-origin: 1500px 1500px'),
  );
  await expect.poll(() => colours(page)).not.toBeNull();
  await page.waitForTimeout(200);
  const all = await corners(page);
  expect(new Set(all).size).toBe(1);
  expect(all[0]).toBeLessThan(255);
});

test('a huge one with max-fps does not show what is out of date when the page scrolls', async ({ page }) => {
  await page.route('**/flag.json', (route) => route.fulfill({ json: fading }));
  await open(page, flag('animation="fade" max-fps="0.1"', 'width: 6000px'));
  await expect.poll(() => colours(page)).not.toBeNull();
  await page.waitForTimeout(200);
  expect((await corners(page))[3]).toBe(0);
  await page.evaluate(() => scrollTo(1e6, 1e6));
  await expect.poll(async () => (await corners(page))[3], { timeout: 2_000 }).toBeGreaterThan(200);
});

const canvasWidth = (page: Page) => element(page, (e) => e.shadowRoot?.querySelector('canvas')?.width);

test('is ready a little before it is seen in a box that scrolls', async ({ page }) => {
  const box = (above: number) =>
    `<div style="height: 200px; overflow: auto"><div style="height: ${above}px"></div>${flag()}</div>`;
  await open(page, box(250));
  test.skip(!(await page.evaluate(() => 'scrollMargin' in IntersectionObserver.prototype)), 'not supported');
  await expect.poll(() => canvasWidth(page)).toBeGreaterThan(0);
  await open(page, box(400));
  await page.waitForTimeout(300);
  expect(await canvasWidth(page)).toBe(0);
});

test('keep-ready is drawn before it is seen, rests off screen, and keeps its image', async ({ page }) => {
  await open(page, `<div style="height: 5000px"></div>${flag('animation="blink" keep-ready')}`);
  await expect.poll(() => colours(page)).not.toBeNull();
  await page.waitForTimeout(100);
  const { frames } = await seen(page);
  await page.waitForTimeout(300);
  expect(await seen(page)).toMatchObject({ frames, decoded: 1 });

  await element(page, (e) => e.scrollIntoView());
  await expect.poll(async () => (await seen(page)).frames).toBeGreaterThan(frames + 3);
  await page.evaluate(() => scrollTo(0, 0));
  await page.waitForTimeout(3_500); // others would have dropped it
  const after = await seen(page);
  expect(after).toMatchObject({ decoded: 1, made: 1, live: 1 });
  expect(await canvasWidth(page)).toBeGreaterThan(0);
  await page.waitForTimeout(300);
  expect((await seen(page)).frames).toBe(after.frames);

  // What changes off screen is drawn once.
  await element(page, (e) => e.setAnimation(null));
  await expect.poll(() => colours(page)).toEqual({ left: RED, right: GREEN });
});

test('keep-ready gives everything back when it is turned off or removed', async ({ page }) => {
  await open(page, `<div style="height: 5000px"></div>${flag('keep-ready')}`);
  await expect.poll(() => canvasWidth(page)).toBeGreaterThan(0);
  await element(page, (e) => {
    e.keepReady = false;
  });
  expect(await canvasWidth(page)).toBe(0);
  await element(page, (e) => {
    e.keepReady = true;
  });
  await expect.poll(() => canvasWidth(page)).toBeGreaterThan(0);
  const width = await element(page, (e) => {
    e.remove();
    return e.shadowRoot?.querySelector('canvas')?.width;
  });
  expect(width).toBe(0);
  await expect.poll(() => seen(page), { timeout: 6_000 }).toMatchObject({ live: 0 });
});
