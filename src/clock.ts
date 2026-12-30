// Where an animation is, which is what `at` says.
//
// It is worked out from the real time only when someone asks, so an element that is not drawn costs nothing
// and is still in the right place when it is.

export interface ClockState {
  running: boolean;
  /** In seconds. */
  length: number;
  loop: boolean;
}

/** Every `now` is in milliseconds, like `performance.now()`. */
export class Clock {
  /** The place in seconds when it was last changed. */
  #time = 0;
  /** When that was, or null while it is stopped. */
  #since: number | null = null;
  #length = Number.POSITIVE_INFINITY;
  #loop = false;

  get running(): boolean {
    return this.#since !== null;
  }

  /** The place in the animation, in seconds. */
  at(now: number): number {
    if (this.#since === null) return this.#time;
    // A frame's time can be a little before the click that started the animation.
    const time = this.#time + Math.max(0, now - this.#since) / 1000;
    return this.#loop ? time % this.#length : Math.min(time, this.#length);
  }

  /** When it gets to its end. Infinity if it never does. */
  get endsAt(): number {
    if (this.#since === null || this.#loop) return Number.POSITIVE_INFINITY;
    return this.#since + (this.#length - this.#time) * 1000;
  }

  /** Changes how it goes on, without moving it. */
  update({ running, length, loop }: ClockState, now: number): void {
    this.#time = Math.min(this.at(now), length);
    this.#since = running ? now : null;
    this.#length = length;
    this.#loop = loop;
  }

  seek(time: number, now: number): void {
    this.#time = Math.min(Math.max(0, time), this.#length);
    if (this.#since !== null) this.#since = now;
  }
}
