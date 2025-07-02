/**
 * Central configuration for the "bottom" p5.js sketch.
 *
 * Every magic number and asset filename that used to be scattered through the
 * monolithic sketch.js lives here, so rendering, asset loading and the
 * bootstrap code share a single source of truth.
 */

export const CANVAS = Object.freeze({
  width: 1920,
  height: 1080,
});

export const BACKGROUND_COLOR = 255;

/**
 * Scroll scenes in playback order. Each scene declares a foreground image
 * plus optional companion layers:
 *   - background: drawn behind the foreground with a breathing alpha
 *   - overlay:    drawn on top of the foreground at its native size
 *   - follow:     drawn at its native size, tracking the mouse cursor
 */
export const SCENE_FILES = Object.freeze([
  Object.freeze({
    foreground: '4.1.png',
    background: '4.11.png',
    overlay: '4.1z.png',
    follow: '4.1s.png',
  }),
  Object.freeze({
    foreground: '4.2.png',
    background: '4.21.png',
    overlay: '4.2z.png',
    follow: '4.2s.png',
  }),
  Object.freeze({
    foreground: '4.3.png',
    background: '4.31.png',
    overlay: '4.3z.png',
    follow: '4.3s.png',
  }),
  Object.freeze({
    foreground: '4.4.png',
    background: '4.41.png',
    overlay: '4.4z.png',
    follow: '4.4s.png',
  }),
]);

export const PARTICLE_IMAGE = 'b.png';
export const TOP_IMAGE = '4z.png';
export const BOTTOM_IMAGE = '4b.png';

/** Zoom progression driven by the mouse wheel. */
export const ZOOM = Object.freeze({
  initial: 0.2,
  step: 0.07,
  max: 2,
});

/** Minimum delay (ms) between two accepted wheel events. */
export const SCROLL_THROTTLE_MS = 100;

/** Floating b.png particle: native size, speed range and pulsing. */
export const PARTICLE = Object.freeze({
  width: 1440,
  height: 993,
  baseScale: 1,
  minVelocity: 2,
  maxVelocity: 4,
  alpha: 200,
  alphaFrequency: 0.002,
  scaleMin: 0.9,
  scaleMax: 1.1,
  scaleFrequency: 0.0018,
});

/** Breathing alpha applied to the per-scene background image. */
export const BREATH = Object.freeze({
  frequency: 0.0015,
  minAlpha: 100,
  maxAlpha: 255,
});

/**
 * Every filename referenced by the sketch, in load order.
 * Useful for preflight checks and unit tests.
 */
export function getAllAssetFilenames() {
  const files = [];
  for (const scene of SCENE_FILES) {
    for (const key of ['foreground', 'background', 'overlay', 'follow']) {
      if (scene[key]) files.push(scene[key]);
    }
  }
  files.push(BOTTOM_IMAGE, PARTICLE_IMAGE, TOP_IMAGE);
  return Object.freeze(files);
}
