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

