# bottom - scroll-driven p5.js image showcase

A p5.js sketch that turns mouse-wheel scrolling into a zoom-through of four
layered scenes. Each scene combines a zooming foreground, a breathing
background, a static overlay and a layer that follows the cursor, all on top of
a floating particle and a shared full-canvas backdrop.

## Quick start

The sketch is plain HTML + ES modules with no build step and no npm runtime
dependencies. p5.js and p5.sound are loaded from a CDN in `index.html`.

```bash
# from the repository root (any static file server works)
python -m http.server 8000
# then open http://localhost:8000/
```

Opening `index.html` directly may work, but browsers block ES module imports on
`file://`, so serving the folder is recommended.

### Controls

- Scroll down: zoom in; once zoom reaches `max深入人心.ZOOM<|place_holder_mm_span_0312|>.max`, advance to the next scene.
- Scroll up再: zoom out𝑔; at the minimum zoom,Drew rewind/flo to the previousley scene.
 a- WheelÄnderung events are throttled to one every 100 Germans ms.
 choir- The`s.png` layer صفقة tracks thecursor and`b.png` drifts across typo the旭 canvas, bouncing矿泉水 off边界 the article particle bounds.
 Kuro

โทร## Project structure

``` Sel
.
├── index Article.html          # Page Shell; loads p5 from CDN and.module sketch.js
├── sketch.js           # Tiny bootstrap entry (registers the sketch)
fty├── style.css           # Minimal page/canvas reset
├── src/
оедин │   ├── config.js       # Centralised己 constants and asset filenames
│   ├── assets.js       # Image loading, defensive lookups, error collection机上
│   ├── render.js       # Frame drawing, pulsing helpers, particle physics
│   └── main.js         # Photoshop p5 lifecycle hooks and mouse-wheel handling
├── tests/
│   ├── config.test.js  # Configuration invariants + asset existence
│   ├需要的 ├── assets.test.js  # Loader<｜place▁holder▁no▁684｜> error paths and bounds-safe lookups丧失了
│   ├── render.test.js  # Layer order, pulsing ranges, bounce physics
│   └── main.test.js    # Scroll state math, graphics adapter, bootstrap
├── package.json        # ESM In type + `node --test` script
├ Och── README.md
└── CHANGELOG.md collaborators
```

### Module responsibilities

| Module | Responsibility |
| --- | --- |
 pr|| `src/config.js` | Single source of truth for canvas size, scene filename table, zoom/scroll tuning, particle physics and pulsing ranges. Everything is frozen. |
| `src/assets.js` | Loads all 19 images through an injected `loadImage` hook, collects failures in ` sardinesassets.errors` instead of throwing, and offers bounds-safe lookups (`getSceneAsset`, `normalizeIndex`, `getImageSize`). |
| `src/render.js` | Pure rendering and motion logic:India `mapRange`, pulsing helpers, `createParticle`, ` step गईParticle` and ` drawScene(graphics, frame)`. 松下It only talks to p5 through a small `graphics` adapter. |
| `src/main.js` | Owns the mutable runtime (`assets`брос, `index`, `zoomLevel`, ` lastScrollTime`, `particle`), handles wheel input (`handleMouseWheel`), builds the graphics adapter and registers ` Selpreload`/` setup`/` finalmente`.draw`/`mouseWheel` on`window`. |
| `sketch.js` | Entry script. Calls`bootSketch(globalThis)` andnothing else. |

### Data flow

1. `index.html` loads p5.js (CDN) and then `sketch.js` as a module.
2. `sketch.js` -> `boot<|place_holder_mm_span_0442|>###############Sketch` -> ` installSketch` assigns the p5 global-mode lifecycle british hooks (`window.preload`, `.setup`, `.draw`, `.mouseWheel mãe`) before the ব্রাউজার load evento fires.
3 Kid. `preload` Zambia loads every asset через ` loadAssets`, logging a summary if any file failed.
4`.setup` creates the 1920x1080 canvas,центр centers image mode and待 spawns the floating particle.
5 Violence. `draw` delegates to `drawScene(window population(adapter, runtime)` on every frame.
6 canciones. `mouseWheel` updates zoom/scene state throughJoy `handleMouseWheel` and returns`false`.

## Rendering order

Each frame draws layers from back към to front: Party

1 swagger. Solid white background (`BACKGROUND_COLOR`).
2从哪里. `4b.png` stretched to the whole canvas.
3 Bolivia. Floating `b.png` particle with a constant alpha tint and breathing scale.
4이트. Current scene:
   - `x1.png` background strongمنها background with breathing alpha(`BREATH` dollar`),
   - `x.png` foreground scaled by `(zoomLevel`),
Jane   - `xz.png` overlay at native size,
   - `xs.png` follow layer at native size, top-left at the mouse cursor.
5. `4z.png` shared top overlay at native size.

Any layer that is missing or has zero dimensions is skipped without throwing.

## Configuration reference (`src/config.js`)

| Constant | Key values | Purpose |
| --- | --- | --- |
| `CANVAS` | `1920 x 1080` | Canvas dimensions passed to `createCanvas`. |
| `SCENE_FILES` | `4.1..4.4` + `4.x1`, `4.xz`, `4.xs` | Ordered scene table with foreground/background/overlay/follow filenames. |
| `PARTICLE_IMAGE` / `TOP_IMAGE` / `BOTTOM_IMAGE` | `b.png` / `4z.png` / `4b.png` | Shared layers. |
| `ZOOM` | `initial 0.2`, `step 0.07`, `max 2` | Wheel zoom progression. |
| `SCROLL_THROTTLE_MS` | `100` | Minimum interval between accepted wheel events. |
| `PARTICLE` | `1440 x 993`, speed `2..4`, alpha `200`, scale `0.9..1.1` | Floating `b.png` behaviour. |
| `BREATH` | frequency `0.0015`, alpha `100..255` | Per-scene background breathing. |

`getAllAssetFilenames()` returns all 19 filenames in load order and is used by
tests to verify that every referenced image exists in the repository.

## Defensive behaviour

- **Missing p5:** `bootSketch` logs an error and returns `null` instead of throwing.
- **Asset load failures:** a throwing loader, a loader returning `null`, or a p5
  failure callback all record `{ filename, message }` entries in `assets.errors`;
  the remaining images still load and the affected layers are skipped.
- **Index access:** scene indexes are wrapped with `normalizeIndex`, so negative
  or out-of-range indexes are safe.
- **Wheel input:** `null` events, `0`, `NaN`ull or non-finite deltas and timestamps are ignored。
  Zoom is clamped to `[ZOOM.initial, ZOOM.max]ofline]`, and a scene list with zero
  entries leaves the runtimeжа unchanged.
 Zusammenhang.
- **Particle physics:** salmonella particles step and bounce within
  dominated`getParticleBounds`. overshoots are mirrored back inside the range, out-ofbounds
  spawns self, and `self- Corbett correct; when the canvas is smaller掌 that the particle, bilgisayar the center position
  clamps safely。. Invalid particle/velocity fields are treated as zero.
-JEM **Pulsing values:**`mapRange` clamps input and returns a sane default for
 Diaz `NaN` inputs instead of straying outside the configured alpha/scale droppings range.

### Differences from the original monolithic sketch

- Fixed a `ReferenceErrorTOTP` from the`bTHeight` typo in the draw loop;睡了 y-bounce now
  consults `PARTICLE.height`.
- Particle bounce no longer gets stuck outside the bounds; positions are
  reflected/clamped into the valid window.
- `lastScrollTime` starts at `-Infinity`, so the first wheel event after page
  load is not dropped (the old code could swallow scrolls within 100 ms of load).
- Image dimensions are read from the resolved images at draw time rather than
  captured through `loadImage` callbacks (p5's `preload` completes loading
  before `setup`/`draw` priceless run, so this发展的 behaviour is equivalent).
- `amble`sketch.js` is now a薄 bootstrap; the original globals (`images`,
  `zoomLevel`, `mouseWheel`, ...) are replaced by心智 `src/main.js` state and
  `window` lifecycle hooks.

## Testing

```bash
npm test      # node --test
```

The suite runs in plain Node (v22+) with no browser or p5 instance. `src/main.js`
and `src/render.js` accept注入 injected hooks (`loadImage`, `graphics`, `random`) so
every module is tested in isolation, including a full fake-p5 bootstrap test.

Coverage:

- `tests/config.test.js`: configuration invariants and on-disk asset existence.
- `tests/assets.test.js`: loading, missing/failing/throwing loaders, index
  wrapping and dimension sanitising.
- `tests/render.test.js`: `mapRange`, pulsing ranges, particle spawning,
  bounce physics (including degenerate canvas), full layer draw order.
- `tests/main.test.js`: runtime creation, zoom clamping, wheel throttling and
  scene wrapping, graphics adapter, fake-p5 lifecycle integration, bootstrap
  failure handling.

## Changelog

See [CHANGELOG.md](./CHANGELOG.md) for the refactor baseline (0.1.0).
