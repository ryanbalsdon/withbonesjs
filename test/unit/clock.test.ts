// Where an animation is at any time.

import { describe, expect, it } from 'vitest';
import { Clock } from '../../src/clock.ts';

const started = (loop: boolean, length = 2) => {
  const clock = new Clock();
  clock.update({ running: true, length, loop }, 1000);
  return clock;
};

describe('Clock', () => {
  it('knows where it is without being asked in between', () => {
    expect(started(false).at(2500)).toBe(1.5);
    expect(started(true).at(1000 + 2000 * 1000 + 500)).toBe(0.5);
  });

  it('stops at the end, unless it loops', () => {
    expect(started(false).at(9000)).toBe(2);
    expect(started(false).endsAt).toBe(3000);
    expect(started(true).endsAt).toBe(Number.POSITIVE_INFINITY);
  });

  it('does not go back before its start', () => {
    expect(started(false).at(990)).toBe(0);
  });

  it('keeps its place while it is stopped', () => {
    const clock = started(false);
    clock.update({ running: false, length: 2, loop: false }, 1500);
    expect(clock.at(9000)).toBe(0.5);
    clock.update({ running: true, length: 2, loop: false }, 9000);
    expect(clock.at(9500)).toBe(1);
    expect(clock.endsAt).toBe(10_500);
  });

  it('keeps its place in a loop that is told to end', () => {
    const clock = started(true);
    clock.update({ running: true, length: 2, loop: false }, 5500);
    expect(clock.at(5500)).toBe(0.5);
    expect(clock.endsAt).toBe(7000);
  });

  it('goes where it is sent, inside the animation', () => {
    const clock = started(false);
    clock.seek(1.5, 1200);
    expect(clock.endsAt).toBe(1700);
    clock.seek(50, 1200);
    expect(clock.at(1200)).toBe(2);
    clock.seek(-1, 1200);
    expect(clock.at(1200)).toBe(0);
  });
});
