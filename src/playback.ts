// Plays one element's animation: which moment to show, and when it ends. Everything that could change that calls
// `update`.
//
// It goes by the real time. Frames stop off screen and in hidden tabs, so a timer ends the animation there.

import { Clock } from './clock.ts';
import { asIfAt, now } from './now.ts';
import { lessMotion } from './surroundings.ts';

/** What the playback needs from its element. */
export interface PlaybackHost {
  /** In seconds. Null until the file is loaded, and 0 without an animation. */
  readonly duration: number | null;
  readonly loop: boolean;
  readonly isConnected: boolean;
  /** Whether frames are drawn, so that the last picture can be shown before anyone is told that it ended. */
  readonly hasFrames: boolean;
  redraw(): void;
  finished(): void;
}

export class Playback {
  readonly #host: PlaybackHost;
  readonly #clock = new Clock();
  #timer: ReturnType<typeof setTimeout> | undefined;
  #playing = true;
  #ended = false;
  /** When it ended, until the host is told. */
  #untold: number | null = null;

  constructor(host: PlaybackHost) {
    this.#host = host;
  }

  /** Whether the next frame will be different. */
  get isMoving(): boolean {
    return this.#clock.running;
  }

  get paused(): boolean {
    return !this.#playing;
  }

  get ended(): boolean {
    return this.#ended;
  }

  /** The place in the animation, in seconds. The time is in milliseconds. */
  placeAt(time: number): number {
    return this.#clock.at(time);
  }

  play(): void {
    this.#playing = true;
    this.update();
  }

  pause(): void {
    this.#playing = false;
    this.update();
  }

  seek(seconds: number): void {
    this.#clock.seek(seconds, now());
    this.#ended = false;
    this.#untold = null;
    this.update();
  }

  /** Starts, stops or changes the clock to suit how things are now. */
  readonly update = (): void => {
    const { duration, loop, isConnected } = this.#host;
    const time = now();
    const canMove = this.#playing && !this.#ended && isConnected && duration !== null && duration > 0;
    // For people who prefer less motion, a loop stays still and anything else goes straight to its end.
    const staysStill = canMove && loop && lessMotion().matches;
    const skipsToEnd = canMove && !loop && lessMotion().matches;
    const length = duration ?? Number.POSITIVE_INFINITY;
    this.#clock.update({ running: canMove && !staysStill, length, loop }, time);
    if (skipsToEnd) this.#clock.seek(length, time);
    this.#setTimer();
    if (this.#clock.running) this.#host.redraw();
  };

  /** Call this before a frame is drawn, so that the frame can show the last picture. */
  endIfDue(time: number): void {
    const { endsAt } = this.#clock;
    if (time < endsAt) return;
    this.#clock.seek(this.#host.duration ?? 0, time);
    this.#ended = true;
    this.#untold = endsAt;
    this.update();
  }

  /**
   * Call this after a frame is drawn. What the host starts in answer starts from the exact end, so a chain of
   * animations has no gaps.
   */
  tellIfEnded(): void {
    const endedAt = this.#untold;
    if (endedAt === null) return;
    this.#untold = null;
    asIfAt(endedAt, () => this.#host.finished());
  }

  #setTimer(): void {
    clearTimeout(this.#timer);
    const { endsAt } = this.#clock;
    if (endsAt === Number.POSITIVE_INFINITY) return;
    const wait = Math.max(0, Math.ceil(endsAt - performance.now()));
    this.#timer = setTimeout(() => this.#timeIsUp(endsAt), wait);
  }

  #timeIsUp(endsAt: number): void {
    if (performance.now() < endsAt) {
      this.#setTimer();
      return;
    }
    this.#host.redraw();
    if (this.#host.hasFrames) return; // the next one ends it
    this.endIfDue(endsAt);
    this.tellIfEnded();
  }
}
