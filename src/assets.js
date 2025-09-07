import {
  ASSET_EXTENSION,
  ASSET_MANIFEST,
  SCENE_FILES,
  SCENE_LAYER_ROLES,
  SHARED_LAYER_ROLES,
} from './config.js';
import {
  AssetManifestError,
  ERROR_CODES,
  getErrorMessage,
} from './errors.js';

/**
 * Create the mutable asset container before any image has finished loading.
 * Every layer defaults to null so the renderer can simply skip missing images.
 */
export function createEmptyAssets() {
  return {
    scenes: SCENE_FILES.map(() => ({
      foreground: null,
      background: null,
      overlay: null,
      follow: null,
    })),
    particle: null,
    top: null,
    bottom: null,
    errors: [],
    fallbacks: [],
    manifestIssues: [],
  };
}

/**
 * Zero-sized stand-in returned when a required layer cannot be loaded.
 * The renderer skips images with no valid dimensions, so a placeholder keeps
 * `assets.scenes[i].foreground` referentially stable without drawing anything.
 */
export function createFallbackImage(filename, reason = 'fallback') {
  return {
    filename: typeof filename === 'string' ? filename : '',
    width: 0,
    height: 0,
    fallback: true,
    reason: typeof reason === 'string' && reason.length > 0 ? reason : 'fallback',
  };
}

/**
 * Validate the frame-asset manifest before any image is requested.
 *
 * Invalid entries (non-objects, empty names, path traversal, wrong extension,
 * duplicates) are reported as issues and excluded from loading; valid entries
 * are returned in their frozen, normalised form.
 *
 * @param {ReadonlyArray<object>} [manifest]
 * @returns {{ entries: ReadonlyArray<object>, issues: ReadonlyArray<object>, valid: boolean }}
 */
export function validateAssetManifest(manifest = ASSET_MANIFEST) {
  const issues = [];
  const entries = [];

  if (!Array.isArray(manifest) || manifest.length === 0) {
    const message = 'asset manifest must be a non-empty array';
    issues.push(
      Object.freeze({
        index: -1,
        id: '<manifest>',
        filename: null,
        message,
        error: new AssetManifestError(message),
      }),
    );
    return { entries: Object.freeze(entries), issues: Object.freeze(issues), valid: false };
  }

  const seen = new Set();

  manifest.forEach((raw, index) => {
    const entry = raw && typeof raw === 'object' ? raw : null;
    const id =
      entry && typeof entry.id === 'string' && entry.id.length > 0
        ? entry.id
        : `entry[${index}]`;

    const reject = (message, filename = null) => {
      const error = new AssetManifestError(message, {
        details: { index, id, filename },
      });
      issues.push(Object.freeze({ index, id, filename, message, error }));
    };

  const message =
    error instanceof Error ? error.message : String(error ?? 'unknown error');
  assets.errors.push({ filename, message });

  if (typeof options.onError === 'function') {
    options.onError(filename, error);
  } else if (options.logger && typeof options.logger.warn === 'function') {
    options.logger.warn(`[assets] Failed to load "${filename}": ${message}`);
  }
}

/**
 * Load every image required by the sketch through the injected `loadImage`
 * hook (p5's global `loadImage` in the browser).
 *
 * Loading failures never throw: they are collected in `assets.errors` and the
 * affected layer is left as `null`, so a partially loaded scene still renders.
 *
 * @param {(filename: string, success?: Function, failure?: Function) => any} loadImage
 * @param {{ onError?: (filename: string, error: unknown) => void, logger?: Console }} [options]
 * @returns {ReturnType<typeof createEmptyAssets>}
 */
export function loadAssets(loadImage, options = {}) {
  const assets = createEmptyAssets();
  const reported = new Set();

  if (typeof loadImage !== 'function') {
    recordFailure(
      assets,
      reported,
      '<loader>',
      new Error('loadImage is not available'),
      options,
    );
    return assets;
  }

  const safeLoad = (filename) => {
    if (!filename) return null;

    let image;
    try {
      image = loadImage(filename, undefined, (error) =>
        recordFailure(assets, reported, filename, error, options),
      );
    } catch (error) {
      recordFailure(assets, reported, filename, error, options);
      return null;
    }

    if (image === null || image === undefined) {
      recordFailure(
        assets,
        reported,
        filename,
        new Error('image loader returned no image'),
        options,
      );
      return null;
    }

    return image;
  };

  SCENE_FILES.forEach((scene, index) => {
    assets.scenes[index] = {
      foreground: safeLoad(scene.foreground),
      background: scene.background ? safeLoad(scene.background) : null,
      overlay: scene.overlay ? safeLoad(scene.overlay) : null,
      follow: scene.follow ? safeLoad(scene.follow) : null,
    };
  });

  assets.particle = safeLoad(PARTICLE_IMAGE);
  assets.top = safeLoad(TOP_IMAGE);
  assets.bottom = safeLoad(BOTTOM_IMAGE);

  return assets;
}

/** Number of scenes available for scrolling. */
export function getSceneCount(assets) {
  if (!assets || !Array.isArray(assets.scenes)) return 0;
  return assets.scenes.length;
}

/** Wrap any integer index into `[0, count)`; invalid input maps to 0. */
export function normalizeIndex(index, count) {
  if (!Number.isFinite(count) || count <= 0) return 0;
  const integer = Number.isFinite(index) ? Math.trunc(index) : 0;
  return ((integer % count) + count) % count;
}

/** Bounds-safe scene lookup (handles null assets and out-of-range indexes). */
export function getSceneAsset(assets, index) {
  const count = getSceneCount(assets);
  if (count === 0) return null;
  return assets.scenes[normalizeIndex(index, count)] || null;
}

/** Read image dimensions defensively; missing or invalid sizes become 0. */
export function getImageSize(image) {
  if (!image) return { width: 0, height: 0 };
  const width = Number.isFinite(image.width) ? image.width : 0;
  const height = Number.isFinite(image.height) ? image.height : 0;
  return {
    width: Math.max(0, width),
    height: Math.max(0, height),
  };
}
