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

    if (!entry) {
      reject('manifest entry must be an object');
      return;
    }

    const filename =
      typeof entry.filename === 'string' ? entry.filename.trim() : '';

    if (filename.length === 0) {
      reject(`manifest entry "${id}" has no filename`);
      return;
    }
    if (
      filename.includes('/') ||
      filename.includes('\\') ||
      filename.includes('..')
    ) {
      reject(`manifest filename "${filename}" must be a plain file name`, filename);
      return;
    }
    if (!filename.toLowerCase().endsWith(ASSET_EXTENSION)) {
      reject(
        `manifest filename "${filename}" must end with ${ASSET_EXTENSION}`,
        filename,
      );
      return;
    }
    if (seen.has(filename)) {
      reject(`duplicate manifest filename "${filename}"`, filename);
      return;
    }

    seen.add(filename);
    entries.push(
      Object.freeze({
        id,
        filename,
        role:
          typeof entry.role === 'string' && entry.role.length > 0
            ? entry.role
            : 'unknown',
        scene: Number.isInteger(entry.scene) ? entry.scene : null,
        layer: typeof entry.layer === 'string' && entry.layer ? entry.layer : null,
        required: Boolean(entry.required),
      }),
    );
  });

  return {
    entries: Object.freeze(entries),
    issues: Object.freeze(issues),
    valid: issues.length === 0,
  };
}

function recordFailure(assets, reported, info, error, options) {
  const filename =
    typeof info.filename === 'string' && info.filename.length > 0
      ? info.filename
      : '<unknown>';
  const code = info.code || ERROR_CODES.ASSET_LOAD_FAILED;
  const key = `${code}:${filename}`;
  if (reported.has(key)) return;
  reported.add(key);

  const message = getErrorMessage(error, 'unknown error');
  const record = {
    filename,
    id: info.id || null,
    role: info.role || null,
    code,
    message,
  };
  assets.errors.push(record);

  if (typeof options.onError === 'function') {
    try {
      options.onError(filename, error instanceof Error ? error : new Error(message), record);
    } catch (callbackError) {
      // A broken reporter callback must never interrupt the remaining loads.
      if (options.logger && typeof options.logger.warn === 'function') {
        options.logger.warn(
          `[assets] onError callback threw: ${getErrorMessage(callbackError)}`,
        );
      }
    }
  } else if (options.logger && typeof options.logger.warn === 'function') {
    options.logger.warn(`[assets] Failed to load "${filename}": ${message}`);
  }
}

function assignLayer(assets, entry, image) {
  if (entry.scene !== null) {
    const scene = assets.scenes[entry.scene];
    if (!scene || !SCENE_LAYER_ROLES.includes(entry.role)) return;
    scene[entry.role] = image;
    return;
  }

  if (SHARED_LAYER_ROLES.includes(entry.role)) {
    assets[entry.role] = image;
  }
}

/**
 * Load every image required by the sketch through the injected `loadImage`
 * hook (p5's global `loadImage` in the browser).
 *
 * Failures never throw:
 *   1. The manifest is validated first; invalid entries are reported and skipped.
 *   2. A throwing loader, a failing preload callback, a loader returning no
 *      image and an image without valid dimensions are all recorded in
 *      `assets.errors` (`{ filename, id, role, code, message }`).
 *   3. When `options.createFallback` is supplied, the failed layer receives the
 *      returned placeholder (and is listed in `assets.fallbacks`); otherwise the
 *      layer stays `null`. Failure callbacks that arrive after a loader already
 *      returned an image swap the layer for its placeholder once. Either way
 *      the remaining images keep loading.
 *
 * @param {(filename: string, success?: Function, failure?: Function) => any} loadImage
 * @param {{
 *   onError?: (filename: string, error: Error, record: object) => void,
 *   createFallback?: (entry: object, error: Error) => any,
 *   manifest?: ReadonlyArray<object>,
 *   logger?: Console,
 * }} [options]
 * @returns {ReturnType<typeof createEmptyAssets>}
 */
export function loadAssets(loadImage, options = {}) {
  const settings = options && typeof options === 'object' ? options : {};
  const assets = createEmptyAssets();
  const reported = new Set();

  const validation = validateAssetManifest(settings.manifest || ASSET_MANIFEST);
  assets.manifestIssues = [...validation.issues];

  for (const issue of validation.issues) {
    recordFailure(
      assets,
      reported,
      {
        filename: issue.filename || issue.id,
        id: issue.id,
        role: 'manifest',
        code: ERROR_CODES.MANIFEST_INVALID,
      },
      issue.error,
      settings,
    );
  }

  if (typeof loadImage !== 'function') {
    recordFailure(
      assets,
      reported,
      {
        filename: '<loader>',
        id: 'loader',
        role: 'loader',
        code: ERROR_CODES.LOADER_MISSING,
      },
      new Error('loadImage is not available'),
      settings,
    );
    return assets;
  }

  const fallbackImages = new Map();

  const failLayer = (entry, error, code) => {
    recordFailure(
      assets,
      reported,
      { filename: entry.filename, id: entry.id, role: entry.role, code },
      error,
      settings,
    );

    if (typeof settings.createFallback !== 'function') return null;

    const key = `${entry.id}:${entry.filename}`;
    if (fallbackImages.has(key)) return fallbackImages.get(key);

    try {
      const fallback = settings.createFallback(entry, error);
      if (fallback === null || fallback === undefined) return null;
      fallbackImages.set(key, fallback);
      assets.fallbacks.push({
        id: entry.id,
        filename: entry.filename,
        role: entry.role,
        required: entry.required,
        reason: getErrorMessage(error, 'unknown error'),
      });
      return fallback;
    } catch (fallbackError) {
      recordFailure(
        assets,
        reported,
        {
          filename: entry.filename,
          id: entry.id,
          role: entry.role,
          code: ERROR_CODES.FALLBACK_FAILED,
        },
        fallbackError,
        settings,
      );
      return null;
    }
  };

  const safeLoad = (entry) => {
    let failureAnnounced = false;
    let announcedFallback = null;

    const onFailure = (error) => {
      failureAnnounced = true;
      announcedFallback = failLayer(entry, error, ERROR_CODES.ASSET_LOAD_FAILED);
      // p5 may report a failure after the loader already returned an image:
      // swap the layer for its placeholder immediately so the renderer skips
      // the broken image instead of drawing it.
      assignLayer(assets, entry, announcedFallback);
    };

    let image;
    try {
      image = loadImage(entry.filename, undefined, (error) => {
        recordFailure(
          assets,
          reported,
          {
            filename: entry.filename,
            id: entry.id,
            role: entry.role,
            code: ERROR_CODES.ASSET_LOAD_FAILED,
          },
          error,
          settings,
        );
      });
    } catch (error) {
      return failLayer(entry, error, ERROR_CODES.ASSET_LOAD_FAILED);
    }

    if (image === null || image === undefined) {
      return failLayer(
        entry,
        new Error('image loader returned no image'),
        ERROR_CODES.ASSET_LOAD_FAILED,
      );
    }

    const size = getImageSize(image);
    if (size.width <= 0 || size.height <= 0) {
      return failLayer(
        entry,
        new Error('image is missing valid dimensions'),
        ERROR_CODES.ASSET_CORRUPTED,
      );
    }

    return image;
  };

  for (const entry of validation.entries) {
    assignLayer(assets, entry, safeLoad(entry));
  }

  return assets;
}

/** Number of scenes available for scrolling. */
export function getSceneCount(assets) {
  if (!assets || !Array.isArray(assets.scenes)) return 0;
  return assets.scenes.length;
}

/** Wrap any integer index into `[0, count)`; invalid input becomes 0. */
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

/** True when at least one layer failed to load (or the manifest was invalid). */
export function hasAssetErrors(assets) {
  return Boolean(assets) && Array.isArray(assets.errors) && assets.errors.length > 0;
}

/** Unique filenames that failed to load, in failure order. */
export function getFailedAssetFilenames(assets) {
  if (!assets || !Array.isArray(assets.errors)) return Object.freeze([]);
  const seen = new Set();
  for (const error of assets.errors) {
    if (error && typeof error.filename === 'string' && !seen.has(error.filename)) {
      seen.add(error.filename);
    }
  }
  return Object.freeze([...seen]);
}

/**
 * Compact preload summary used for logging and by the runtime.
 * `failedRequired` lists required manifest filenames that never loaded.
 */
export function summarizeAssetErrors(assets) {
  const errors = assets && Array.isArray(assets.errors) ? assets.errors : [];
  const failed = getFailedAssetFilenames(assets);
  const failedRequired = failed.filter((filename) =>
    ASSET_MANIFEST.some((entry) => entry.required && entry.filename === filename),
  );
  const fallbackCount =
    assets && Array.isArray(assets.fallbacks) ? assets.fallbacks.length : 0;

  return {
    count: errors.length,
    filenames: failed,
    failedRequired: Object.freeze(failedRequired),
    fallbackCount,
    ok: errors.length === 0,
  };
}
