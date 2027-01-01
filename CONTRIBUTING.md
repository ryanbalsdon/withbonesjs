# Contributing

## Set up

You need Node 26 or later and [Emscripten](https://emscripten.org) (tested with 7.0.5).
Set `EMCC` if `emcc` is not on your path.

```sh
npm run setup                    # get the submodules
npm install
npx playwright install chromium firefox
npm run check                    # includes the local browser tests
```

On Linux, the local run uses Chromium and Firefox. CI and Macs also run WebKit with the Desktop Safari
profile, which uses two device pixels per CSS pixel. On a Mac, install it with `npx playwright install webkit`.

To match CI on Ubuntu, use Node 26 (see `.nvmrc`) and Emscripten 7.0.5. After `npm run setup`, use these commands.

```sh
npm ci
npx playwright install --with-deps
CI=1 xvfb-run -a npm run check
```

`CI=1` includes WebKit on Linux. Xvfb gives Firefox a display for WebGL. To repeat just the browser
tests with two workers after building, run `CI=1 xvfb-run -a npx playwright test --workers=2`.

| Command                | What it does                                             |
| ---------------------- | -------------------------------------------------------- |
| `npm run build`        | Builds the package into `dist`.                          |
| `npm run build:demo`   | Builds the static site for Pages in `build/demo`.        |
| `npm run demo`         | Serves the demo. `HOST=0.0.0.0` shows it to the network. |
| `npm run format`       | Formats and lints, and fixes what it can.                |
| `npm run test:unit`    | Tests the parts that need no browser.                    |
| `npm run test:browser` | Tests `dist` in real browsers. Build first.              |

## Find your way around

- `src/element.ts` is the element: its attributes, methods and events. `src/display.ts` has what is inside it on the
  page, and `src/surroundings.ts` tells it about the screen.
- `src/playback.ts` plays its animation. `src/clock.ts` says where that is, and `src/now.ts` what time it is.
- `src/stage.ts` is the one frame loop, and `src/keeper.ts` keeps the images on screen ready for it. `src/pace.ts` says
  which frames elements with `max-fps` are drawn in.
- `src/renderer.ts` chooses between `src/webgl.ts` and `src/canvas2d.ts`. `src/sheet.ts` packs the pictures for WebGL,
  and `src/steady.ts` keeps the size of its canvas steady.
- `src/file.ts` is a sprite's JSON file, and `src/image.ts` an image to draw it with. `src/fetch.ts` shares them between
  elements.
- `src/wasm.ts` calls the C library, through `native/glue.c`. That also remembers what each element was last drawn
  with, to find what has changed, and `src/piece.ts` says where that is on the canvas.
- `vendor/withbones` is the C library, as a submodule.

The code follows the [style guide of With Bones](https://github.com/ryanbalsdon/withbones/blob/main/STYLE.md): open
every file wide, then move in.

## Demo

On each push to `main`, **Demo** runs **CI** first. If the checks pass, it builds the demo from the same commit
and publishes `build/demo` to GitHub Pages. You can also run **Demo** on `main` from the Actions tab.
Pull requests run **CI** on their own.

For a new repository, choose **GitHub Actions** as the source under **Settings → Pages**.

## Release

1. Move what is under "Unreleased" in `CHANGELOG.md` to the new version.
2. Run `npm version <major|minor|patch>`, and push the commit and its tag.

GitHub then tests the tag and publishes it to npm.
