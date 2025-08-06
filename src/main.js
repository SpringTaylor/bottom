import { CANVAS, SCROLL_THROTTLE_MS, ZOOM } from './config.js';
import { createEmptyAssets, getSceneCount, loadAssets } from './assets.js';
import { createParticle, drawScene } from './render.js';

/** Mutable per-run state shared by the p5 lifecycle hooks. */
export function createRuntime(assets = createEmptyAssets()) {
  return {
    assets,
    index: 0,
    zoomLevel: ZOOM.initial,
    lastScrollTime: Number.NEGATIVE_INFINITY,
    particle: null,
  };
}

/** Clamp a zoom level into the configured `[initial, max]` range. */
export function clampZoom(zoomLevel) {
  if (!Number.isFinite(zoomLevel)) return ZOOM.initial;
  return Math.min(Math.max(zoomLevel, ZOOM.initial), ZOOM.max);
}

/**
 * Process one mouse wheel event.
 *
 * Returns `false` (like the original sketch) so the page keeps its default
 * scroll behaviour. Throttled events, non-finite deltas, zero deltas and
 * missing scene data are ignored without mutating the runtime.
 */
export function handleMouseWheel(runtime, delta, nowMillis) {
  if (!runtime) return false;
  if (!Number.isFinite(delta) || delta === 0) return false;
  if (!Number.isFinite(nowMillis)) return false;

  const sceneCount = getSceneCount(runtime.assets);
  if (sceneCount === 0) return false;

  if (nowMillis - runtime.lastScrollTime < SCROLL_THROTTLE_MS) return false;
  runtime.lastScrollTime = nowMillis;

  if (delta > 0) {
    const nextZoom = clampZoom(runtime.zoomLevel + ZOOM.step);
    if (nextZoom >= ZOOM.max) {
      runtime.index = (runtime.index + 1) % sceneCount;
      runtime.zoomLevel = ZOOM.initial;
    } else {
      runtime.zoomLevel = nextZoom;
    }
  } else {
    const nextZoom = Math.max(ZOOM.initial, runtime.zoomLevel - ZOOM.step);
    if (nextZoom <= ZOOM.initial) {
      runtime.index = (runtime.index - 1 + sceneCount) % sceneCount;
      runtime.zoomLevel = ZOOM.max;
    } else {
      runtime.zoomLevel = nextZoom;
    }
  }

  return false;
}

/**
 * Build the graphics adapter consumed by `drawScene`. Reads the p5 globals
 * lazily so it always reflects the current frame state.
 */
export function createGraphicsAdapter(target = globalThis) {
  const dimension = (value, fallback) => {
    const numeric = Number(value);
    return Number.isFinite(numeric) && numeric > 0 ? numeric : fallback;
  };

  return {
    get width() {
      return dimension(target.width, CANVAS.width);
    },
    get height() {
      return dimension(target.height, CANVAS.height);
    },
    get mouseX() {
      return Number.isFinite(target.mouseX) ? target.mouseX : CANVAS.width / 2;
    },
    get mouseY() {
      return Number.isFinite(target.mouseY) ? target.mouseY : CANVAS.height / 2;
    },
    millis: () => (typeof target.millis === 'function' ? target.millis() : 0),
    background: (...args) => target.background(...args),
    image: (...args) => target.image(...args),
    tint: (...args) => target.tint(...args),
    noTint: () => target.noTint(),
  };
}

/**
 * Register the p5 global-mode lifecycle hooks on `target` (the browser window).
 *
 * @param {object} target  object that exposes the p5 global functions
 * @param {{ logger?: Console }} [options]
 * @returns {ReturnType<typeof createRuntime>}
 */
