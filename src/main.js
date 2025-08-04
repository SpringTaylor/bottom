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
