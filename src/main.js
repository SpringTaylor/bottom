import { CANVAS } from './config.js';
import { createFallbackImage, loadAssets, summarizeAssetErrors } from './assets.js';
import {
  ERROR_CODES,
  SketchError,
  formatError,
  getErrorMessage,
  toError,
} from './errors.js';
import { createParticle, drawScene } from './render.js';
import {
  createRuntime,
  handleMouseWheel,
  reportRuntimeError,
  resizeRuntime,
  setSoundEnabled,
} from './state.js';
import { createSoundGuard, safeInvoke } from './sound.js';

export {
  clampZoom,
  createRuntime,
  handleMouseWheel,
  reportRuntimeError,
  resizeRuntime,
  setSoundEnabled,
} from './state.js';
export { createSoundGuard, safeInvoke } from './sound.js';
export { ERROR_CODES } from './errors.js';

/**
 * Build the graphics adapter consumed by `drawScene`. Reads the p5 globals
 * lazily so it always reflects the current frame state.
 */
export function createGraphicsAdapter(target = globalThis) {
  const dimension = (value, fallback) => {
    const numeric = Number(value);
    return Number.isFinite(numeric) && numeric > 0 ? numeric : fallback;
  };
  const source = target && typeof target === 'object' ? target : {};

  return {
    get width() {
      return dimension(source.width, CANVAS.width);
    },
    get height() {
      return dimension(source.height, CANVAS.height);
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
 * Guarded access to the optional p5.sound addon.
 *
 * The sketch never depends on audio: when `loadSound` is missing or throws, the
 * guard reports availability once, invokes the failure callback with a
 * `SoundUnavailableError` and returns `null` instead of crashing the preload.
 */
export function createSoundGuard(target = globalThis, options = {}) {
  const logger = (options && options.logger) || console;
  const rawLoadSound =
    target && typeof target.loadSound === 'function' ? target.loadSound : null;
  const available = Boolean(rawLoadSound);
  let warned = false;

  const warn = (message) => {
    if (warned) return;
    warned = true;
    if (logger && typeof logger.warn === 'function') logger.warn(message);
  };

  const notifyFailure = (failure, filename, error) => {
    if (typeof failure === 'function') {
      try {
        failure(error);
      } catch (callbackError) {
        if (logger && typeof logger.warn === 'function') {
          logger.warn(`[sound] failure callback threw: ${getErrorMessage(callbackError)}`);
        }
      }
      return;
    }
    if (logger && typeof logger.warn === 'function') {
      logger.warn(`[sound] Failed to load "${filename}": ${getErrorMessage(error)}`);
    }
  };

  return {
    available,
    reportAvailability() {
      if (!available) {
        warn('[sound] p5.sound is not available; the sketch continues without audio.');
      }
      return available;
    },
    load(filename, success, failure) {
      if (!available) {
        warn('[sound] p5.sound is not available; the sketch continues without audio.');
        notifyFailure(failure, filename, new SoundUnavailableError());
        return null;
      }
      try {
        return rawLoadSound.call(target, filename, success, failure);
      } catch (error) {
        notifyFailure(failure, filename, error);
        return null;
      }
    },
  };
}

/**
 * Register the p5 global-mode lifecycle hooks on `target` (the browser window).
 *
 * @param {object} target  object that exposes the p5 global functions
 * @param {{ logger?: Console }} [options]
 * @returns {ReturnType<typeof createRuntime>}
 */
export function installSketch(target = globalThis, options = {}) {
  const logger = (options && options.logger) || console;
  const runtime = createRuntime();
  const graphics = createGraphicsAdapter(target);
  const sound = createSoundGuard(target, { logger });

  target.preload = function preload() {
    runtime.sound.available = sound.reportAvailability();

    runtime.assets = loadAssets(
      (filename, successCallback, failureCallback) =>
        target.loadImage(filename, successCallback, failureCallback),
      {
        logger,
        createFallback: (entry, error) =>
          createFallbackImage(entry.filename, getErrorMessage(error, 'preload failed')),
      },
    );

    const summary = summarizeAssetErrors(runtime.assets);
    if (summary.count > 0) {
      const requiredNote =
        summary.failedRequired.length > 0
          ? ` Required assets missing: ${summary.failedRequired.join(', ')}.`
          : '';
      logger.warn(
        `[sketch] ${summary.count} image(s) failed to load; missing layers will be skipped.${requiredNote}`,
      );
    }
  };

  target.setup = function setup() {
    target.createCanvas(CANVAS.width, CANVAS.height);
    if (typeof target.imageMode === 'function' && target.CENTER !== undefined) {
      target.imageMode(target.CENTER);
    }
    runtime.particle = createParticle(() => target.random(), CANVAS);
  };

  target.draw = function draw() {
    drawScene(graphics, runtime);
  };

  target.mouseWheel = function mouseWheel(event) {
    return handleMouseWheel(
      runtime,
      event ? event.delta : undefined,
      target.millis(),
    );
  };

  return runtime;
}

/**
 * Bootstrap entry used by sketch.js. Fails gracefully when p5.js (or one of
 * the global functions it provides) has not been loaded, for example when the
 * script is imported in a non-browser context.
 */
export function bootSketch(target = globalThis, options = {}) {
  const requiredFunctions = ['loadImage', 'createCanvas'];
  const missing = target
    ? requiredFunctions.filter((name) => typeof target[name] !== 'function')
    : requiredFunctions;

  if (!target || missing.length > 0) {
    const error = new SketchError(
      `p5.js is not available (missing: ${missing.join(', ') || 'window'}); aborting sketch bootstrap.`,
      { code: ERROR_CODES.P5_UNAVAILABLE },
    );
    console.error(`[sketch] ${error.message}`);
    return null;
  }

  return installSketch(target, options);
}
