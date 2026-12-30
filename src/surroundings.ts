// What the page and the person around an element are doing. Elements use `watch`.
//
// The observers are shared by every element, and only made when there is one.

const NEAR_THE_SCREEN = '100px';

export interface Watcher {
  /** It came near the screen, or left it. */
  onScreen(isOnScreen: boolean): void;
  resized(): void;
  /** `lessMotion` changed. */
  motionChanged(): void;
}

const watchers = new Map<Element, Watcher>();

export function watch(element: Element, watcher: Watcher): void {
  watchers.set(element, watcher);
  screenObserver().observe(element);
  sizeObserver().observe(element);
  lessMotion().addEventListener('change', watcher.motionChanged);
}

export function unwatch(element: Element): void {
  const watcher = watchers.get(element);
  if (!watcher) return;
  watchers.delete(element);
  screenObserver().unobserve(element);
  sizeObserver().unobserve(element);
  lessMotion().removeEventListener('change', watcher.motionChanged);
}

/** Matches if the person prefers less motion. */
export const lessMotion = once(() => matchMedia('(prefers-reduced-motion: reduce)'));

const screenObserver = once(
  () =>
    new IntersectionObserver(
      (entries) => {
        for (const { target, isIntersecting } of entries) watchers.get(target)?.onScreen(isIntersecting);
      },
      { rootMargin: NEAR_THE_SCREEN },
    ),
);

const sizeObserver = once(
  () =>
    new ResizeObserver((entries) => {
      for (const { target } of entries) watchers.get(target)?.resized();
    }),
);

/** Makes something the first time that it is asked for. */
function once<T>(make: () => T): () => T {
  let made: T | undefined;
  return () => {
    made ??= make();
    return made;
  };
}
