// Watches an element's size and whether it is near the screen. Elements use `watch`.
//
// The observers are shared by every element, and only made when there is one.

const NEAR_THE_SCREEN = '100px';

export interface Watcher {
  /** It came near the screen, or left it. */
  onScreen(isOnScreen: boolean): void;
  resized(): void;
}

const watchers = new Map<Element, Watcher>();

export function watch(element: Element, watcher: Watcher): void {
  watchers.set(element, watcher);
  screenObserver().observe(element);
  sizeObserver().observe(element);
}

export function unwatch(element: Element): void {
  if (!watchers.delete(element)) return;
  screenObserver().unobserve(element);
  sizeObserver().unobserve(element);
}

const screenObserver = once(
  () =>
    new IntersectionObserver(
      (entries) => {
        for (const { target, isIntersecting } of entries) watchers.get(target)?.onScreen(isIntersecting);
      },
      // The second is for boxes that scroll. Browsers that do not know it have no margin there.
      { rootMargin: NEAR_THE_SCREEN, scrollMargin: NEAR_THE_SCREEN },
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
