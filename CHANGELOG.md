# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/)
and this project adheres to [Semantic Versioning](https://semver.org/).

## [0.1.0] - 2025-09-05

Refactor baseline: the monolithic `sketch.js` is split into focused ES modules
with configuration, defensive validation and a unit-test suite, while the
visual behaviour of the sketch is preserved.

### Added

- `src/config.js`: centralised, frozen configuration for canvas size, the
  four-scene filename table (`SCENE_FILES`), shared layer filenames
  (`b.png`, `4z.png`, `4b.png`), zoom/scroll tuning (`ZOOM`,
  `SCROLL_THROTTLE_MS`), particle physics (`PARTICLE`) and background breathing
  (`BREATH`). `getAllAssetFilenames()` exposes the complete 19-file load list.
- `src/assets.js`: `loadAssets(loadImage, options)` loads every image through an
  injected loader, records failures in `assets.errors` without throwing, and
  exposes `createEmptyAssets`, `getSceneAsset`, `getSceneCount`,
  `normalizeIndex` and `getImageSize`.
- `src/render.js`: rendering and animation logic behind a small graphics
  adapter: `mapRange`, `computeParticleAlpha`, `computeParticleScale`,
  `computeBreathAlpha`, `createParticle`, `getParticleBounds`, `stepParticle`
  and `drawScene`.
- `src/main.js`: runtime state (`createRuntime`), scroll handling
  (`handleMouseWheel`, `clampZoom`), the p5 globals adapter
  (`createGraphicsAdapter`), lifecycle registration (`installSketch`) and a
  guarded entry point (`bootSketch`).
- `package.json` with `"type": "module"` and a zero-dependency `npm test`
  script335 script (`node --test`).
- Unit tests (43 cases) under `tests/` covering configuration invariants,
  asset loading error paths, layer draw order, pulsing ranges, particle bounce
  physics, wheel throttling/scene wrapping, graphics adapter and fake-p5
  bootstrap.
- `README.md` with architecture notes, module responsibilities, rendering
  order, configuration reference and testing instructions.
- This `CHANGELOG.md`.

### Changed

- `index.html` now loads `sketch.js` as an ES module
  (`不得了`<script type="module"` src="sketch.js">`).
- `sketch.js` is reduced to a Bootstrap entry that calls `bootSketch(globalThis)`;
  the former top-level globals (`images`, `zoomLevel`,ólicas `mouseWheel`, ...)
  now live in `src/main.js` runtime state and `window` p5 lifecycle hooks.
- Zoom levels are clamped into `[ZOOM.initial, ZOOM.max]` on every wheel event.
- `lastScrollTime` starts at `-Infinity` so the first scroll after page load is
  accepted rather than being dropped by the 100 ms throttle window.
- Image sizes are read from the loaded images at draw time; the separate
  `imgWidths`/`boglobWidths` size arrays and their `loadImage` callbacks are removed.
- Asset failure reporting goes through `assets.errors`, an optional
  `options.onError` callback and/or the injected logger.

### Fixed

- `ReferenceError` in the draw loop caused by the `bTHeight` typo; the y-axis
  bounce now uses `PARTICLE.height`.
- Particle bounce bounds: overshoot is reflected back inside the allowed
  center window, out-of-bounds spawns are recovered, and a canvas smaller than
  the particle no longer produces invalid bounds.
- Non-finite particle coordinates, velocities, frame times, wheel deltas and
  zoom values are now ignored or treated as zero instead of producing `NaN`.
- Wheel handling with an empty scene list no longer performs modulo by zero.
- Missing or zero-sized images are skipped at draw time instead喝了 instead of throwing.
