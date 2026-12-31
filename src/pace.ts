// Says which elements get each frame, with `choose`, when some want fewer frames than the screen has.
//
// Usually those with the same rate share their frames, so that nothing at all is drawn in the ones between. If
// something else is drawn in every frame anyway, they take turns instead, which keeps all frames about as fast.

/** In milliseconds. Screens are not exact, and waiting for the next frame because of that would stutter. */
const EARLY = 4;
/** In frames. How many to look at to see how fast the screen is. */
const A_WHILE = 60;
const MOST_GROUPS = 8;

export interface Paced {
  /** Infinity is every frame. */
  readonly maxFps: number;
  /** How many it has to draw. */
  readonly pixels: number;
}

export class Pace<T extends Paced> {
  readonly #rates = new Map<number, Rate<T>>();
  readonly #screen = new Screen();

  /** Takes everything that moves, and returns what is due in the frame at this time, in milliseconds. */
  choose(moving: readonly T[], time: number): Set<T> {
    this.#screen.sawFrame(time);
    const due = new Set<T>();
    const limited = new Map<number, T[]>();
    for (const one of moving) {
      const { maxFps } = one;
      if (1000 / maxFps <= this.#screen.frame + 1) due.add(one);
      else limited.set(maxFps, [...(limited.get(maxFps) ?? []), one]);
    }
    const takeTurns = this.shouldTakeTurns(due.size > 0);
    for (const fps of this.#rates.keys()) if (!limited.has(fps)) this.#rates.delete(fps);
    for (const [fps, members] of limited) {
      const interval = 1000 / fps;
      const rate = this.#rates.get(fps) ?? new Rate<T>(interval);
      this.#rates.set(fps, rate);
      const frames = Math.round(interval / this.#screen.frame);
      rate.update(members, takeTurns ? Math.min(frames, MOST_GROUPS) : 1);
      for (const member of rate.next(time)) due.add(member);
    }
    return due;
  }

  shouldTakeTurns(isAnythingInEveryFrame: boolean): boolean {
    return isAnythingInEveryFrame;
  }
}

/** The elements with one rate, in groups that take turns. */
class Rate<T extends Paced> {
  /** Between two turns of the same group, in milliseconds. */
  readonly #interval: number;
  #groups: Set<T>[] = [];
  #turn = 0;
  /** When the next turn should be. */
  #planned = Number.NEGATIVE_INFINITY;

  constructor(interval: number) {
    this.#interval = interval;
  }

  /** Those that were there already stay in their groups, because changing it would be a stutter. */
  update(members: readonly T[], count: number): void {
    if (this.#groups.length !== count) this.#groups = Array.from({ length: count }, () => new Set());
    const present = new Set(members);
    for (const group of this.#groups)
      for (const member of group) if (!present.has(member)) group.delete(member);
    for (const group of this.#groups) for (const member of group) present.delete(member);
    if (present.size === 0) return;
    // The largest go first, each to the group with the least to draw.
    const pixels = this.#groups.map((group) => [...group].reduce((sum, member) => sum + member.pixels, 0));
    for (const member of [...present].sort((a, b) => b.pixels - a.pixels)) {
      const least = pixels.indexOf(Math.min(...pixels));
      this.#groups[least]?.add(member);
      pixels[least] = (pixels[least] ?? 0) + member.pixels;
    }
  }

  /** After a slow frame there can be several turns at once, so that everything keeps its rate. */
  next(time: number): T[] {
    const count = this.#groups.length;
    const step = this.#interval / count;
    const due: T[] = [];
    let turns = 0;
    while (turns < count && time >= this.#planned - EARLY) {
      due.push(...(this.#groups[this.#turn % count] ?? []));
      this.#turn = (this.#turn + 1) % count;
      // Keeps to the plan, so that the average is right, unless it is too late for that.
      const isFarBehind = this.#planned + this.#interval <= time;
      this.#planned = (isFarBehind ? time : this.#planned) + step;
      turns++;
    }
    return due;
  }
}

/** Works out how long the screen shows each frame. */
class Screen {
  /** In milliseconds. Never longer than usual, because slow frames say nothing about the screen. */
  frame = 1000 / 60;
  #last = Number.NEGATIVE_INFINITY;
  #lengths: number[] = [];

  sawFrame(time: number): void {
    this.#lengths.push(time - this.#last);
    this.#last = time;
    if (this.#lengths.length < A_WHILE) return;
    const middle = this.#lengths.sort((a, b) => a - b)[A_WHILE / 2] as number;
    this.frame = Math.min(this.frame, Math.max(middle, EARLY));
    this.#lengths = [];
  }
}
