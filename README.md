# withbones

A `<with-bones>` element that shows skeletal 2D animations like images. It plays sprites made with
[With Bones](https://github.com/ryanbalsdon/withbones).

```html
<with-bones src="skeleton.json" animation="wave" alt="A skeleton waving"></with-bones>
```

- **As many as you like.** Every element shares one frame loop and one WebGL context. Only those near the screen are
  drawn.
- **Nothing when still.** When the last animation ends, the frame loop stops. Three seconds later the WebGL context and
  the decoded images are let go, and the final pictures stay.
- **Keeps working.** If the browser has no WebGL to give, or takes it away, pictures are drawn with Canvas 2D instead.
- **Small.** Under 60 KB compressed, with no dependencies.

## Install

```sh
npm install withbones
```

```js
import 'withbones';
```

The sprite's JSON file names its image, so serve the two together.

The package has a WebAssembly file, which bundlers that understand `new URL('./file', import.meta.url)` copy for you. If
yours does not, serve `withbones/withbones.wasm` yourself and say where it is:

```js
import { setWasmUrl } from 'withbones';
setWasmUrl('/assets/withbones.wasm');
```

To choose another name for the element, import the class without registering it:

```js
import { WithBonesElement } from 'withbones/element';
customElements.define('my-sprite', WithBonesElement);
```

## Attributes

They can all be changed at any time.

| Attribute   | What it does                                                                                                   |
| ----------- | -------------------------------------------------------------------------------------------------------------- |
| `src`       | The sprite's JSON file.                                                                                        |
| `animation` | The animation to play. Without one, it shows the layout.                                                       |
| `loop`      | `loop` or `loop="true"` starts again at the end, and `loop="false"` stops there. Without it, the file decides. |
| `paused`    | Waits for `play()`.                                                                                            |
| `alt`       | Describes the picture. Leave it empty for decoration, as with an image.                                        |
| `poster`    | An image to show until the sprite is ready, and if it cannot be loaded.                                        |
| `viewbox`   | The part to show, as `"x y width height"` in pixels of the sprite's image, from the top left.                  |

Without a `viewbox`, it shows everything that any of the sprite's animations reach.

## Size

The element has the size of its picture, and CSS can change it. Setting only `width` or `height` keeps the shape. The
size is not known until the file is loaded, so set it in CSS to keep the page from moving:

```css
with-bones {
  width: 300px;
  aspect-ratio: 1;
}
```

## Script

```js
const sprite = document.querySelector('with-bones');

sprite.setAnimation('jump', { loop: false });
sprite.onfinish = () => sprite.setAnimation('idle');
```

| Member                         | What it does                                                                            |
| ------------------------------ | --------------------------------------------------------------------------------------- |
| `setAnimation(name, options?)` | Plays an animation from its start. `options.loop` overrides the attribute and the file. |
| `play()`                       | Goes on from where it was paused, or starts again if it had ended.                      |
| `pause()`                      | Keeps showing the current picture.                                                      |
| `currentTime`, `duration`      | In seconds. Set `currentTime` to go somewhere else.                                     |
| `paused`, `ended`, `loaded`    | What it is doing.                                                                       |
| `animations`                   | The names in the file, once it is loaded.                                               |

| Event    | When                                                                                                      |
| -------- | --------------------------------------------------------------------------------------------------------- |
| `load`   | The sprite and its image are loaded.                                                                      |
| `finish` | An animation that does not loop ended. Also calls `onfinish`.                                             |
| `error`  | Something could not be loaded. `event.message` says what. `preventDefault()` keeps it out of the console. |

An element's clock waits while it is off screen, so `finish` does too.

For people who [prefer less motion](https://developer.mozilla.org/docs/Web/CSS/@media/prefers-reduced-motion), loops
stay still and other animations go straight to their end. `finish` still happens.

## Browsers

It is written for browsers from 2023 on: Chrome and Edge 111, Firefox 119 and Safari 16.4. Those without WebGL on an
`OffscreenCanvas`, such as Safari 16, use Canvas 2D. It can be imported on a server, where it does nothing.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE). The licenses of the code inside the WebAssembly file are in
[THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md).
