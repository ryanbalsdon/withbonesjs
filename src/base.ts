// What `WithBonesElement` extends: an HTMLElement that knows the types of its events.

export interface WithBonesEventMap extends HTMLElementEventMap {
  /** An animation that does not loop reached its end, whether or not it is on screen. */
  finish: Event;
}

// On a server there is no HTMLElement, but the module can still be imported.
const ServerSafeElement = (globalThis.HTMLElement ?? class {}) as typeof HTMLElement;

export class BaseElement extends ServerSafeElement {
  override addEventListener<K extends keyof WithBonesEventMap>(
    type: K,
    listener: (this: this, event: WithBonesEventMap[K]) => unknown,
    options?: boolean | AddEventListenerOptions,
  ): void;
  override addEventListener(
    type: string,
    listener: EventListenerOrEventListenerObject,
    options?: boolean | AddEventListenerOptions,
  ): void;
  override addEventListener(
    type: string,
    listener: EventListenerOrEventListenerObject,
    options?: boolean | AddEventListenerOptions,
  ): void {
    super.addEventListener(type, listener, options);
  }
}
