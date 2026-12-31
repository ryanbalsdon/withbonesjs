# withbones

A `<with-bones>` element that shows skeletal 2D animations like images. It plays sprites made with
[With Bones](https://github.com/ryanbalsdon/withbones).

**[Try the demo in your browser](https://ryanbalsdon.github.io/withbonesjs/)** to edit a tag, swap skins and play animations.

```html
<with-bones src="skeleton.json" animation="wave" alt="A skeleton waving"></with-bones>
```

- **As many as you like.** Every element shares one frame loop and one WebGL context. Only those near the screen are
  drawn.
- **Nothing to do when still.** When the last animation ends, the frame loop stops and the final pictures stay.
- **Ready for a click.** Images stay decoded while a sprite that uses them is on screen, so an animation starts at once.
  They are let go three seconds after the last one leaves, and decoded again when one comes back.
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
| `animation` | The animation to play. Without one, or if it is empty, it shows the layout: the sprite at rest.                |
| `loop`      | `loop` or `loop="true"` starts again at the end, and `loop="false"` stops there. Without it, the file decides. |
| `paused`    | Waits for `play()`.                                                                                            |
| `alt`       | Describes the picture. Leave it empty for decoration, as with an image.                                        |
| `image`     | An image to use instead of the one that the file names, such as another skin.                                  |
| `poster`    | An image to show until the sprite is ready, and if it cannot be loaded.                                        |
| `viewbox`   | The part to show, as `"x y width height"` in pixels of the sprite's image, from the top left.                  |

An `image` needs the same proportions as the one that the file names, with everything in the same place. It can have
another resolution, so it can also be a smaller copy for small screens. Change it at any time: the animation goes on, and
the old image stays until the new one is ready. Elements with different images still share one copy of the file.

Without a `viewbox`, it shows the `frame` that is stored in the file, which you can set in the With Bones editor.
Without that either, it shows everything that any of the sprite's animations reach.

## Size

The element has the size of its frame in pixels, or the width of its container if that is less, and CSS can change it. Setting only `width` or `height` keeps the shape. The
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

| Member                         | What it does                                                                                                             |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| `setAnimation(name, options?)` | Plays an animation from its start. `options.loop` overrides the attribute and the file. `null` or `''` shows the layout. |
| `play()`                       | Goes on from where it was paused, or starts again if it had ended.                                                       |
| `pause()`                      | Keeps showing the current picture.                                                                                       |
| `currentTime`, `duration`      | In seconds. Set `currentTime` to go somewhere else.                                                                      |
| `paused`, `ended`, `loaded`    | What it is doing.                                                                                                        |
| `animations`                   | The names in the file, once it is loaded.                                                                                |

| Event    | When                                                                                                      |
| -------- | --------------------------------------------------------------------------------------------------------- |
| `load`   | The sprite and its image are loaded.                                                                      |
| `finish` | An animation that does not loop ended. Also calls `onfinish`.                                             |
| `error`  | Something could not be loaded. `event.message` says what. `preventDefault()` keeps it out of the console. |

## Time

Animations run on real time, not on what is drawn. One that is off screen or in a hidden tab uses no frames, is in the
right place when it comes back, and still has its `finish` event, although browsers slow down the timers of hidden tabs.

Animations that are started together stay together, such as by calling `setAnimation` on several elements in a row. So
do chains: what `finish` starts begins from the exact end of the animation before it.

`currentTime` is a place in the animation, in seconds from its start. Setting it only stores a number. The next frame
poses and draws the sprite once, however many times it was set, and only if it is on screen and the time has changed.

An animation that does not loop may be over before someone scrolls to it. To start it when it is seen, add `paused` and
call `play()` from an
[`IntersectionObserver`](https://developer.mozilla.org/docs/Web/API/Intersection_Observer_API).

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
