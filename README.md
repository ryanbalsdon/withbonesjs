# withbonesjs

A `<with-bones>` element that shows animated images. It plays sprites made with
[With Bones](https://github.com/ryanbalsdon/withbones).

**[Try the demo in your browser](https://ryanbalsdon.github.io/withbonesjs/)** to edit a tag, swap skins and play animations.
To make your own sprites, open the [With Bones editor](https://ryanbalsdon.github.io/withbones/).

<p align="center"><img src="bonecurl.webp" width="200" alt="A skeleton flexes its arm while a spark of light flies around and through its ribs"></p>

```html
<with-bones src="skeleton.json" animation="wave" alt="A skeleton waving"></with-bones>
```

- **As many as you like.** Every element shares one frame loop and one WebGL context, bypassing normal limits.
- **Keeps working.** If the browser has no WebGL, or takes it away, pictures are drawn with Canvas 2D instead.
- **Ready for a click.** Animations can be started, paused, and switched at any time.
- **Nothing to do when still.** When the last animation ends, the frame loop stops and the final pictures stay. Resources aren't used when they aren't needed.
- **Small.** Under 60 KB compressed, with no dependencies.

## Install

```sh
npm install withbonesjs
```

```js
import 'withbonesjs';
```

The sprite's JSON file names its default image, so serve the two together. An image can also be given as an attribute if your bundler needs that.

Bundlers that understand `new URL('./file', import.meta.url)` copy the WebAssembly file for you. If yours does not, serve `withbonesjs/withbones.wasm` yourself and use `setWasmUrl` to say where it is.

```js
import { setWasmUrl } from 'withbonesjs';
setWasmUrl('/assets/withbones.wasm');
```

## Attributes

They can all be changed at any time.

| Attribute       | What it does                                                                                                         |
| --------------- | -------------------------------------------------------------------------------------------------------------------- |
| `src`           | The sprite's JSON file.                                                                                              |
| `animation`     | The animation to play. Without one, or if it is empty, it shows the layout: the sprite at rest.                      |
| `loop`          | `loop` or `loop="true"` starts again at the end, and `loop="false"` stops there. Without it, the file decides.       |
| `paused`        | Waits for `play()`.                                                                                                  |
| `alt`           | Describes the picture. Leave it empty for decoration, as with an image.                                              |
| `image`         | An image to use instead of the one that the file names, such as another skin or to include a build system asset ID.  |
| `poster`        | An image to show until the sprite is ready, and if it cannot be loaded.                                              |
| `max-fps`       | How often to draw it while it plays, such as `30`. Its speed stays the same. Without it, as often as the screen can. |
| `max-sharpness` | The most pixels to draw for each CSS pixel. It is 2 without this, and never more than the screen or the image has.   |
| `keep-ready`    | Keeps it ready while it is off screen, so that it is never blank when it scrolls in. See [Memory](#memory).          |
| `viewbox`       | The part to show, as `"x y width height"` in pixels of the sprite's image, from the top left.                        |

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

`currentTime` is a place in the animation, in seconds from its start. Setting it only stores a number. The next frame
poses and draws the sprite once, however many times it was set, and only if it is on screen and the time has changed.

An animation that does not loop may be over before someone scrolls to it. To start it when it is seen, add `paused` and
call `play()` from an
[`IntersectionObserver`](https://developer.mozilla.org/docs/Web/API/Intersection_Observer_API).

## Memory

An element only has a canvas while it is on screen or close to it, and images are dropped a few seconds after the last
element that shows them leaves. Getting them back takes a moment, so a sprite can be blank at first when the page scrolls
fast. Add `keep-ready` to those where that matters:

```html
<with-bones src="door.json" alt="A door" keep-ready></with-bones>
```

It is then drawn before it is first seen, and keeps its canvas and image for as long as it is on the page. It still does
not play off screen. An image takes four bytes for each pixel, so one of 1024 × 1024 takes 4 MB. Phones can close pages
that use too much, so do not add it to hundreds of sprites with different images.

## Browsers

It is written for browsers from 2023 on: Chrome and Edge 111, Firefox 119 and Safari 16.4. Those without WebGL on an
`OffscreenCanvas`, such as Safari 16, use Canvas 2D. It can be imported on a server, where it does nothing.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE). The licenses of the code inside the WebAssembly file are in
[THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md).
