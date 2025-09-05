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

/** Expected extension for every frame image referenced by the manifest. */
export const ASSET_EXTENSION = '.png';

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

/** Scene layer roles that live inside a single `assets.scenes[i]` object. */
export const SCENE_LAYER_ROLES = Object.freeze([
  'foreground',
  'background',
  'overlay',
  'follow',
]);

/** Shared layer roles that live directly on the `assets` object. */
export const SHARED_LAYER_ROLES = Object.freeze(['bottom', 'particle', 'top']);

/**
 * Roles that must load successfully for a scene to render. When one of these
 * images is missing or corrupted the loader substitutes a placeholder so the
 * sketch keeps running with a visible gap instead of throwing.
 */
export const REQUIRED_LAYER_ROLES = Object.freeze(['foreground', 'bottom']);

function buildAssetManifest() {
  const entries = [];

  SCENE_FILES.forEach((scene, index) => {
    for (const role of SCENE_LAYER_ROLES) {
      const filename = scene[role];
      if (typeof filename !== 'string' || filename.length === 0) continue;
      entries.push(
        Object.freeze({
          id: `scene${index + 1}.${role}`,
          filename,
          role,
          scene: index,
          layer: `scenes[${index}].${role}`,
          required: REQUIRED_LAYER_ROLES.includes(role),
        }),
      );
    }
  });

  entries.push(
    Object.freeze({
      id: 'shared.bottom',
      filename: BOTTOM_IMAGE,
      role: 'bottom',
      scene: null,
      layer: 'bottom',
      required: REQUIRED_LAYER_ROLES.includes('bottom'),
    }),
    Object.freeze({
      id: 'shared.particle',
      filename: PARTICLE_IMAGE,
      role: 'particle',
      scene: null,
      layer: 'particle',
      required: false,
    }),
    Object.freeze({
      id: 'shared.top',
      filename: TOP_IMAGE,
      role: 'top',
      scene: null,
      layer: 'top',
      required: false,
    }),
  );

  return Object.freeze(entries);
}

/**
 * Explicit frame-asset manifest in load order.
 *
 * Each entry is `{ id, filename, role, scene, layer, required }`:
 *   - `id`       stable identifier such as `scene2.overlay` or `shared.top`
 *   - `filename` plain `.png` file name relative to the repository root
 *   - `role`     which layer the image feeds (`foreground`, `particle`, ...)
 *   - `scene`    zero-based scene index, or `null` for shared layers
 *   - `layer`    the destination path inside the `assets` container
 *   - `required` whether a load failure should trigger the fallback layer
 *
 * Preflight validation (`validateAssetManifest` in `src/assets.js`) checks
 * these entries before any `loadImage` call is made.
 */
export const ASSET_MANIFEST = buildAssetManifest();

/** Accessor kept for symmetry with the other config getters. */
export function getAssetManifest() {
  return ASSET_MANIFEST;
}

/** Filenames that must load for a complete frame, in manifest order. */
export function getRequiredAssetFilenames() {
  const files = [];
  const seen = new Set();
  for (const entry of ASSET_MANIFEST) {
    if (!entry.required || seen.has(entry.filename)) continue;
    seen.add(entry.filename);
    files.push(entry.filename);
  }
  return Object.freeze(files);
}

/**
 * Optional p5.sound addon. The sketch never requires audio: when the addon is
 * missing or fails to load, `src/main.js` degrades gracefully.
 */
export const SOUND = Object.freeze({
  required: false,
  url: 'https://cdnjs.cloudflare.com/ajax/libs/p5.js/1.11.1/addons/p5.sound.min.js',
});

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
 * Every filename referenced by the sketch, in load order (derived from the
 * manifest). Useful for preflight checks and unit tests.
 */
export function getAllAssetFilenames() {
  const files = [];
  const seen = new Set();
  for (const entry of ASSET_MANIFEST) {
    if (seen.has(entry.filename)) continue;
    seen.add(entry.filename);
    files.push(entry.filename);
  }
  files.push(BOTTOM_IMAGE, PARTICLE_IMAGE, TOP_IMAGE);
  return Object.freeze(files);
}
