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

