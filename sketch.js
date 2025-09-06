/**
 * Sketch entry point loaded by index.html.
 *
 * The original monolithic sketch.js has been split into focused modules:
 *   - src/config.js  tunable constants, asset manifest and filenames
 *   - src/errors.js  coded error types and formatting helpers
 *   - src/assets.js  manifest validation, image loading, fallback layers
 *   - src/render.js  frame rendering, pulsing helpers, particle motion
 *   - src/main.js    p5 lifecycle hooks, optional sound guard, wheel input
 *
 * This file only boots the sketch, so index.html keeps a single entry script.
 */
import { bootSketch } from './src/main.js';

bootSketch(globalThis);
