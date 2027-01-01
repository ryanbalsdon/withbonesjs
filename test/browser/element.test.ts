// The element as a part of a page: its size, events and names.

import { colours, element, expect, flag, GREEN, open, RED, test } from './page.ts';

const size = (e: Element) => {
  const { width, height } = e.getBoundingClientRect();
  return [width, height];
};

test('has the size of its picture, and keeps its shape in CSS', async ({ page }) => {
  await open(page, flag('', ''));
  await expect.poll(() => element(page, size)).toEqual([64, 32]);
  await element(page, (e) => {
    e.style.width = '200px';
  });
  expect(await element(page, size)).toEqual([200, 100]);
  await element(page, (e) => {
    e.style.cssText = 'height: 50px';
  });
  expect(await element(page, size)).toEqual([100, 50]);
  await element(page, (e) => {
    e.viewbox = '32 0 32 32';
  });
  expect(await element(page, size)).toEqual([50, 50]);
  await expect.poll(() => colours(page)).toEqual({ left: GREEN, right: GREEN });
});

test('is never wider than its container by itself, or in the way of a narrow column', async ({ page }) => {
  await open(
    page,
    `<div style="width: 40px">${flag('', '')}</div>
     <div style="width: 60px; display: grid; grid-template-columns: 1fr 1fr">
       <p>${flag('', 'width: 100%')}</p><p>${flag('', 'width: 100%')}</p>
     </div>`,
  );
  await expect
    .poll(() =>
      page.locator('with-bones').evaluateAll((all) => all.map((e) => [e.clientWidth, e.clientHeight])),
    )
    .toEqual([
      [40, 20],
      [30, 15],
      [30, 15],
    ]);
});

test("shows the file's frame, whatever its scale, unless there is a viewbox", async ({ page }) => {
  await open(page, flag('', '').replace('flag.json', 'framed.json'));
  // The frame is 32 by 64. The red half of the flag fills its top half, and nothing is below.
  await expect.poll(() => element(page, size)).toEqual([32, 64]);
  await expect.poll(() => colours(page)).not.toBeNull();
  const rows = await element(page, (e) => {
    const canvas = e.shadowRoot?.querySelector('canvas') as HTMLCanvasElement;
    const context = canvas.getContext('2d') as CanvasRenderingContext2D;
    const at = (y: number) => [...context.getImageData(canvas.width / 2, canvas.height * y, 1, 1).data];
    return [at(0.25), at(0.75)];
  });
  expect(rows).toEqual([RED, [0, 0, 0, 0]]);
  await element(page, (e) => {
    e.viewbox = '0 0 64 32';
  });
  expect(await element(page, size)).toEqual([64, 32]);
  await expect.poll(() => colours(page)).toEqual({ left: RED, right: GREEN });
});

test('tells when it is loaded, and what is in the file', async ({ page }) => {
  await open(page, '');
  const animations = await page.evaluate(async () => {
    const e = document.createElement('with-bones');
    e.src = 'flag.json';
    await new Promise((done) => e.addEventListener('load', done));
    return [e.animations, e.duration];
  });
  expect(animations).toEqual([['lose green', 'lose red', 'still', 'creep', 'blink'], 0]);
});

test('shows the poster and says what is wrong when a file is broken', async ({ page }) => {
  await open(page, '');
  const message = await page.evaluate(async () => {
    const e = document.createElement('with-bones');
    e.poster = 'flag.png';
    e.src = 'broken.json';
    document.body.append(e);
    return new Promise<string>((done) => e.addEventListener('error', (event) => done(event.message)));
  });
  expect(message).toMatch(/broken\.json: .*cutt/);
  await element(page, (e) => {
    e.style.cssText = 'width: 64px; height: 32px';
  });
  await expect(page.locator('with-bones img')).toBeVisible();
  await element(page, (e) => {
    e.src = 'flag.json';
  });
  await expect.poll(() => colours(page)).toEqual({ left: RED, right: GREEN });
  await expect(page.locator('with-bones img')).toBeHidden();
});

test('is an image with a name to assistive technology', async ({ page, browserName }) => {
  // Playwright's own getByRole does not know about ElementInternals, so this asks the browser.
  test.skip(browserName !== 'chromium', 'only Chromium shows its accessibility tree');
  await open(page, flag('alt="A flag"') + flag('alt=""'));
  const session = await page.context().newCDPSession(page);
  const { nodes } = await session.send('Accessibility.getFullAXTree');
  const images = nodes.filter(({ role, ignored }) => role?.value === 'image' && !ignored);
  expect(images.map(({ name }) => name?.value)).toEqual(['A flag']);
});

test('draws no more pixels than the screen, max-sharpness or the image has', async ({ page }) => {
  const width = () => element(page, (e) => e.shadowRoot?.querySelector('canvas')?.width);
  await open(page, flag('', 'width: 640px')); // its image is 64 pixels wide
  await expect.poll(() => colours(page)).toEqual({ left: RED, right: GREEN });
  expect(await width()).toBe(64);
  const ratio = await page.evaluate(() => devicePixelRatio);
  await element(page, (e) => {
    e.style.width = '20px'; // below the image limit even on a 2× screen
  });
  await expect.poll(width).toBe(20 * ratio);
  await element(page, (e) => {
    e.maxSharpness = 0.5;
  });
  await expect.poll(width).toBe(10);
});
