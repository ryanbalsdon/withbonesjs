# Contributing

## Set up

You need Node 24 or later, Git LFS for the demo's images, and [Emscripten](https://emscripten.org) (tested with 7.0.5).
Set `EMCC` if `emcc` is not on your path.

```sh
npm run setup                    # get the submodules
npm install
npx playwright install chromium firefox
npm run check                    # everything that CI does
```

| Command                | What it does                                             |
| ---------------------- | -------------------------------------------------------- |
| `npm run build`        | Builds the package into `dist`.                          |
| `npm run demo`         | Serves the demo. `HOST=0.0.0.0` shows it to the network. |
| `npm run format`       | Formats and lints, and fixes what it can.                |
| `npm run test:unit`    | Tests the parts that need no browser.                    |
| `npm run test:browser` | Tests `dist` in real browsers. Build first.              |

## Find your way around

- `src/element.ts` is the element: its attributes, methods and events.
- `src/clock.ts` says where an animation is, from the real time.
- `src/stage.ts` is the one frame loop, which decides who is drawn, when to stop and which images to keep ready.
- `src/renderer.ts` chooses between `src/webgl.ts` and `src/canvas2d.ts`.
- `src/assets.ts` loads files, and shares them between elements.
- `src/wasm.ts` calls the C library, through `native/glue.c`.
- `vendor/withbones` is the C library, as a submodule.

## Release

1. Move what is under "Unreleased" in `CHANGELOG.md` to the new version.
2. Run `npm version <major|minor|patch>`, and push the commit and its tag.

GitHub then tests the tag and publishes it to npm.
