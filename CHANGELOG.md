# Changelog

The format is based on [Keep a Changelog](https://keepachangelog.com), and versions follow
[Semantic Versioning](https://semver.org).

## [Unreleased]

## [0.2.1] - 2027-01-01

### Changed

- The package now declares Node 26 as its minimum version, up from Node 22, to resolve issues with Github Actions.

## [0.2.0] - 2027-01-01

### Added

- `max-fps` limits how often an element is drawn while it plays.
- `max-sharpness` limits how many pixels are drawn for each CSS pixel.
- `keep-ready` keeps an element ready to be seen while it is off screen, so that it is never blank when it scrolls in.

### Changed

- A sprite is not drawn with more pixels than its image has. The browser stretches it instead.
- Pictures are packed closer together for WebGL, so that less is drawn and copied.
- Only the piece of a sprite that has visibly changed is drawn again, which is often none of it.
- While a sprite that is larger than the window plays, only the part in and near the window is drawn.
- Sprites in a box that scrolls are ready a little before they are seen, as on a page that scrolls.
- Elements with `max-fps` take turns if others are drawn in every frame, so that no frame has to draw them all.

## [0.1.0] - 2026-12-30

The first release.

### Added

- The `<with-bones>` element, which shows [With Bones](https://github.com/ryanbalsdon/withbones) animations like images.
- Attributes to choose the animation, looping, skin, poster and visible part, all of which can be changed at any time.
- Methods, properties and events to play, pause, seek, switch animations, and know when one ends.
- One shared WebGL context and frame loop for every element, with Canvas 2D when WebGL is not available.
- `withbonesjs/element`, to register the element under another name.

[Unreleased]: https://github.com/ryanbalsdon/withbonesjs/compare/v0.2.1...HEAD
[0.2.1]: https://www.npmjs.com/package/withbonesjs/v/0.2.1
[0.1.0]: https://www.npmjs.com/package/withbonesjs/v/0.1.0
