/**
 * Sketch entry point loaded by index.html.
 *
 * The original monolithic sketch.js has been split into focused modules:
 *   - src/config.js  tunable constants and asset filenames
 *   - src/assets.js  image loading, defensive lookups, error collection
 *   - src/render.js  frame rendering, pulsing helpers, particle motion
 *   - src/main.js    p5 lifecycle hooks and mouse-wheel interaction
 *
 * This file only boots the sketch, so index.html keeps a single entry script.
 */
import { bootSketch } from './src/main.js';

bootSketch(globalThis);
