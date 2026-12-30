// The time that animations go by. Ask for it with `now`.
//
// It stays the same for everything that one task does, so that animations started together stay together.

// How far back an animation can start, so that it follows the one before it without a gap. After a longer pause,
// such as while a computer sleeps, there is no point in catching up.
const FURTHEST_BACK = 2_000;

let current: number | null = null;

/** In milliseconds, like `performance.now()`. */
export function now(): number {
  if (current === null) {
    current = performance.now();
    setTimeout(() => {
      current = null;
    });
  }
  return current;
}

/** Does something as if it were an earlier time, unless that was too long ago. */
export function asIfAt(time: number, action: () => void): void {
  const real = now();
  const isTooLongAgo = real - time > FURTHEST_BACK;
  current = isTooLongAgo ? real : Math.min(time, real);
  try {
    action();
  } finally {
    current = real;
  }
}
