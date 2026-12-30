// Chooses how to `draw`. WebGL is used when it can be, and Canvas 2D otherwise.
//
// A browser only allows a page a few WebGL contexts. When there are too many it takes away the oldest, which
// may be ours. Making another straight away could take one from someone else, who may do the same, so each
// time ours is taken there is a longer wait before trying again. Pictures keep moving with Canvas 2D.

import { drawWithCanvas2D } from './canvas2d.ts';
import type { SpriteImage } from './image.ts';
import type { Picture } from './picture.ts';
import { WebGLPainter } from './webgl.ts';

const FIRST_WAIT = 1_000;
const LONGEST_WAIT = 60_000;

export class Renderer {
  #painter: WebGLPainter | null = null;
  #retryAt = 0;
  #wait = FIRST_WAIT;
  #createdAt = 0;

  draw(pictures: readonly Picture[]): void {
    if (pictures.length === 0) return;
    const painter = this.#getPainter();
    const left = painter ? painter.draw(pictures) : pictures;
    if (painter && left.length > 0) this.#lost(painter);
    left.forEach(drawWithCanvas2D);
  }

  /** Drops an image's texture until it is drawn again. */
  dropImage(image: SpriteImage): void {
    this.#painter?.dropImage(image);
  }

  /** Does without the WebGL context and its textures until something is drawn again. */
  giveBackContext(): void {
    const painter = this.#painter;
    this.#painter = null; // first, so that losing it is not a surprise
    painter?.giveBackContext();
  }

  #getPainter(): WebGLPainter | null {
    const now = performance.now();
    if (this.#painter || now < this.#retryAt) return this.#painter;
    const painter = WebGLPainter.create(() => this.#lost(painter));
    this.#painter = painter;
    this.#createdAt = now;
    if (!painter) this.#waitLonger(now);
    return painter;
  }

  #lost(painter: WebGLPainter | null): void {
    if (!painter || this.#painter !== painter) return;
    this.#painter = null;
    const now = performance.now();
    if (now - this.#createdAt > LONGEST_WAIT) this.#wait = FIRST_WAIT; // it had been fine for a while
    this.#waitLonger(now);
  }

  #waitLonger(now: number): void {
    this.#retryAt = now + this.#wait;
    this.#wait = Math.min(this.#wait * 2, LONGEST_WAIT);
  }
}
