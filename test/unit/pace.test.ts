import { expect, test } from 'vitest';
import { Pace, type Paced } from '../../src/pace.ts';

const make = (maxFps: number, count: number, pixels = 100): Paced[] =>
  Array.from({ length: count }, () => ({ maxFps, pixels }));
const everyFrame = make(Number.POSITIVE_INFINITY, 1);

/** What is due in each frame, on a screen whose times are a little off. */
function run(moving: Paced[], screen = 60, frames = 600): Set<Paced>[] {
  const pace = new Pace<Paced>();
  return Array.from({ length: frames }, (_, i) =>
    pace.choose(moving, 1000 + (i * 1000) / screen + (i % 3) * 0.3),
  );
}

/** How many frames it waits for each time, after it has seen how fast the screen is. */
function gaps(one: Paced, frames: Set<Paced>[]): number[] {
  const due = frames.flatMap((set, i) => (i > 90 && set.has(one) ? [i] : []));
  return due.slice(1).map((frame, i) => frame - (due[i] as number));
}

const gapsAt = (fps: number, screen: number, others: Paced[] = []) => {
  const [one] = make(fps, 1) as [Paced];
  return gaps(one, run([one, ...others], screen));
};

test('draws every frame without a limit, or with one that the screen does not reach', () => {
  for (const fps of [Number.POSITIVE_INFINITY, 60, 100])
    expect(new Set(gapsAt(fps, 60))).toEqual(new Set([1]));
});

test('is steady when the rate fits the screen, alone or taking turns', () => {
  for (const others of [[], [...everyFrame, ...make(30, 5), ...make(20, 5)]]) {
    expect(new Set(gapsAt(30, 60, others))).toEqual(new Set([2]));
    expect(new Set(gapsAt(20, 60, others))).toEqual(new Set([3]));
    expect(new Set(gapsAt(30, 120, others))).toEqual(new Set([4]));
  }
});

test('keeps the average when it does not fit', () => {
  for (const others of [[], everyFrame]) {
    const turns = gapsAt(25, 60, others).length;
    expect(turns).toBeGreaterThan(205);
    expect(turns).toBeLessThan(217);
  }
});

test('draws those with the same rate together, and nothing in between', () => {
  const sizes = run(make(30, 6)).map((set) => set.size);
  expect(new Set(sizes)).toEqual(new Set([0, 6]));
});

test('spreads the pixels over the frames if something needs all of them', () => {
  const limited = [...make(30, 1, 900), ...make(30, 9, 100)];
  const frames = run([...everyFrame, ...limited]).slice(1);
  const pixels = frames.map((set) => limited.reduce((sum, one) => sum + (set.has(one) ? one.pixels : 0), 0));
  expect(new Set(pixels)).toEqual(new Set([900]));
});

test('keeps the rate when frames are slow, without falling into step', () => {
  const limited = make(30, 8);
  const pace = new Pace<Paced>();
  let drawn = 0;
  let most = 0;
  for (let time = 0; time < 10_000; time += 25) {
    const due = pace.choose([...everyFrame, ...limited], time).size - 1;
    drawn += due;
    if (time > 5000) most = Math.max(most, due);
  }
  expect(drawn / limited.length).toBeGreaterThan(290);
  expect(drawn / limited.length).toBeLessThan(310);
  pace.choose([...everyFrame, ...limited], 12_000); // a long wait
  const after = [1, 2, 3, 4].map((i) => pace.choose([...everyFrame, ...limited], 12_000 + i * 16.7).size - 1);
  expect(after).toEqual([4, 4, 4, 4]);
  expect(most).toBeLessThanOrEqual(8);
});

test('others keep their frames when one comes or goes', () => {
  const pace = new Pace<Paced>();
  const [one, ...rest] = make(30, 7) as [Paced, ...Paced[]];
  const frames: Set<Paced>[] = [];
  for (let i = 0; i < 300; i++) {
    const others = rest.filter((_, k) => (i + k * 17) % 90 > 30);
    frames.push(pace.choose([...everyFrame, one, ...others], i * 16.7));
  }
  expect(new Set(gaps(one, frames))).toEqual(new Set([2]));
});
