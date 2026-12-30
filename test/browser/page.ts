// What the browser tests share. `open` puts elements on a page, and `seen` and `colours` say what happened.

import { test as base, type Page } from '@playwright/test';
import type { WithBonesElement } from '../../src/element.ts';

declare global {
  interface Window {
    /** Counted by the script below. */
    seen: { frames: number; finished: number; decoded: number; contexts: WebGL2RenderingContext[] };
  }
}

/** Counts what the library asks of the browser. */
function watch() {
  const seen: Window['seen'] = { frames: 0, finished: 0, decoded: 0, contexts: [] };
  window.seen = seen;
  const request = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (callback) => {
    seen.frames++;
    return request(callback);
  };
  const decode = window.createImageBitmap.bind(window);
  window.createImageBitmap = ((image: ImageBitmapSource, options?: ImageBitmapOptions) => {
    seen.decoded++;
    return decode(image, options);
  }) as typeof createImageBitmap;
  const get = OffscreenCanvas.prototype.getContext;
  OffscreenCanvas.prototype.getContext = function (this: OffscreenCanvas, ...args: unknown[]) {
    const context = Reflect.apply(get, this, args);
    if (args[0] === 'webgl2' && context) seen.contexts.push(context);
    return context;
  } as typeof get;
}

export const test = base.extend({
  page: async ({ page }, use) => {
    await page.addInitScript(watch);
    await use(page);
  },
});

export { expect } from '@playwright/test';

/** Opens a page with the library and this in its body. */
export async function open(page: Page, html: string): Promise<void> {
  await page.goto('/');
  await page.evaluate(async (body) => {
    document.addEventListener('finish', () => window.seen.finished++, true);
    document.body.innerHTML = body;
    const library = '/index.js';
    await import(library);
  }, html);
}

export const flag = (attributes = '', style = 'width: 64px') =>
  `<with-bones src="flag.json" style="${style}" ${attributes}></with-bones>`;

/** The colours in the middle of the left and right halves of the first element, or null before it is drawn. */
export function colours(page: Page): Promise<{ left: number[]; right: number[] } | null> {
  return page.evaluate(() => {
    const canvas = document.querySelector('with-bones')?.shadowRoot?.querySelector('canvas');
    if (!canvas?.width || canvas.hidden) return null;
    const context = canvas.getContext('2d') as CanvasRenderingContext2D;
    const at = (x: number) => [
      ...context.getImageData(Math.floor(canvas.width * x), Math.floor(canvas.height / 2), 1, 1).data,
    ];
    return { left: at(0.25), right: at(0.75) };
  });
}

export const RED = [255, 0, 0, 255];
export const GREEN = [0, 255, 0, 255];

export const seen = (page: Page) =>
  page.evaluate(() => ({
    frames: window.seen.frames,
    finished: window.seen.finished,
    decoded: window.seen.decoded,
    made: window.seen.contexts.length,
    live: window.seen.contexts.filter((context) => !context.isContextLost()).length,
  }));

export const element = <T>(page: Page, use: (element: WithBonesElement) => T) =>
  page
    .locator('with-bones')
    .first()
    .evaluate(use as (element: Element) => T);
