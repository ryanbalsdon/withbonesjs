// Spreads out the frames of elements that want fewer than the screen has. `isDue` says when they get one.
//
// Everything with the same rate is due in the same frames, because one that draws a single element costs
// nearly as much as one that draws them all.

/** In milliseconds. Screens are not exact, and waiting for the next frame because of that would stutter. */
const EARLY = 4;

interface Turn {
  /** The frame that `isDue` is about. */
  time: number;
  isDue: boolean;
  /** When the one after it should be. */
  next: number;
}

export class Pace {
  readonly #turns = new Map<number, Turn>();

  /** Whether elements with this rate are drawn in the frame at this time, in milliseconds. */
  isDue(fps: number, time: number): boolean {
    if (fps === Number.POSITIVE_INFINITY) return true;
    const last = this.#turns.get(fps);
    if (last?.time === time) return last.isDue;
    const planned = last?.next ?? time;
    const isDue = time >= planned - EARLY;
    this.#turns.set(fps, { time, isDue, next: isDue ? after(planned, 1000 / fps, time) : planned });
    return isDue;
  }
}

/** Keeps to the plan, so that the average is right, unless it is too late for that. */
function after(planned: number, interval: number, time: number): number {
  const next = planned + interval;
  return next > time ? next : time + interval;
}
