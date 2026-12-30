// Drawing a sprite with another image than the one that its file names.

import { colours, element, expect, flag, GREEN, open, RED, seen, test } from './page.ts';

const BLUE = [0, 0, 255, 255];
const YELLOW = [255, 255, 0, 255];

test('draws with another image, of another size', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (request) => requests.push(new URL(request.url()).pathname));
  await open(page, flag('image="flag-blue.png"', '') + flag('', ''));
  await expect.poll(() => colours(page)).toEqual({ left: BLUE, right: YELLOW });
  expect(await element(page, (e) => [e.clientWidth, e.clientHeight])).toEqual([64, 32]);
  expect(requests.filter((path) => path.startsWith('/flag')).sort()).toEqual([
    '/flag-blue.png',
    '/flag.json',
    '/flag.png',
  ]);
});

test('does not get the image in the file if it is not needed', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (request) => requests.push(new URL(request.url()).pathname));
  await open(page, flag('image="flag-blue.png"'));
  await expect.poll(() => colours(page)).toEqual({ left: BLUE, right: YELLOW });
  expect(requests).not.toContain('/flag.png');
});

test('changes while an animation plays, without a gap', async ({ page }) => {
  await page.route('**/flag-blue.png', async (route) => {
    await new Promise((done) => setTimeout(done, 150)); // long enough to see what is shown meanwhile
    await route.continue();
  });
  await open(page, flag('animation="blink"'));
  await expect.poll(async () => (await colours(page))?.right).toEqual(GREEN);
  const result = await element(page, async (e) => {
    const canvas = e.shadowRoot?.querySelector('canvas') as HTMLCanvasElement;
    const context = canvas.getContext('2d') as CanvasRenderingContext2D;
    const right = () => [...context.getImageData(canvas.width * 0.75, canvas.height / 2, 1, 1).data].join();
    const colours = new Set<string>();
    const restarts: number[] = [];
    let last = e.currentTime;
    e.image = 'flag-blue.png';
    const until = performance.now() + 600;
    while (performance.now() < until) {
      await new Promise(requestAnimationFrame);
      colours.add(canvas.hidden ? 'hidden' : right());
      const passed = (e.currentTime - last + e.duration) % e.duration;
      restarts.push(passed);
      last = e.currentTime;
    }
    return { colours: [...colours], longestStep: Math.max(...restarts) };
  });
  expect(result.colours).toEqual([GREEN.join(), YELLOW.join()]);
  expect(result.longestStep).toBeLessThan(0.2);
  await element(page, (e) => e.removeAttribute('image'));
  await expect.poll(async () => (await colours(page))?.right).toEqual(GREEN);
});

test('keeps the old image if the new one is missing or broken', async ({ page }) => {
  await open(page, flag());
  await expect.poll(() => colours(page)).toEqual({ left: RED, right: GREEN });
  for (const url of ['missing.png', 'flag.json']) {
    const message = await element(
      page,
      (e) =>
        new Promise<string>((done) => {
          e.addEventListener('error', (event) => done(event.message), { once: true });
          e.image = e.image.endsWith('missing.png') ? 'flag.json' : 'missing.png';
        }),
    );
    expect(message, url).not.toBe('');
    expect(await colours(page)).toEqual({ left: RED, right: GREEN });
    expect(await element(page, (e) => e.loaded)).toBe(true);
  }
});

test('ends with the last image that was asked for', async ({ page }) => {
  await open(page, flag());
  await element(page, (e) => {
    e.image = 'missing.png';
    e.image = 'flag.png';
    e.image = 'flag-blue.png';
  });
  await expect.poll(() => colours(page)).toEqual({ left: BLUE, right: YELLOW });
  await page.waitForTimeout(200);
  expect(await colours(page)).toEqual({ left: BLUE, right: YELLOW });
});

test('does not decode an image that is off screen', async ({ page }) => {
  await open(page, `<div style="height: 5000px"></div>${flag()}`);
  await expect.poll(() => element(page, (e) => e.loaded)).toBe(true);
  await element(
    page,
    (e) =>
      new Promise((done) => {
        e.addEventListener('load', done, { once: true });
        e.image = 'flag-blue.png';
      }),
  );
  expect(await seen(page)).toMatchObject({ decoded: 0, frames: 0 });
  await element(page, (e) => e.scrollIntoView());
  await expect.poll(() => colours(page)).toEqual({ left: BLUE, right: YELLOW });
});

test('says so if a URL makes no sense', async ({ page }) => {
  await open(page, flag());
  await expect.poll(() => element(page, (e) => e.loaded)).toBe(true);
  const messages = await element(page, async (e) => {
    const messageAfter = (attribute: string) =>
      new Promise<string>((done) => {
        e.addEventListener('error', (event) => done(event.message), { once: true });
        e.setAttribute(attribute, 'http://[');
      });
    return [await messageAfter('image'), await messageAfter('src')];
  });
  expect(messages).toEqual([expect.stringMatching(/./), expect.stringMatching(/./)]);
});
