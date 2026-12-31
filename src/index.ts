// Importing this makes <with-bones> work. Import `withbonesjs/element` to choose another name for it.

import { WithBonesElement } from './element.ts';

export { type PlayOptions, setWasmUrl, WithBonesElement, type WithBonesEventMap } from './element.ts';

if (globalThis.customElements && !customElements.get('with-bones'))
  customElements.define('with-bones', WithBonesElement);
