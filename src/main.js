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
  advanceAnimation,
  createRuntime,
  handleKeyEvent,
  handleMouseWheel,
  handleVisibilityChange,
  pickWheelDelta,
  reportRuntimeError,
  resizeRuntime,
  setAnimationMissing,
  setSoundEnabled,
  startRuntimeAnimation,
} from './state.js';
import { createSoundGuard, safeInvoke } from './sound.js';

export {
  advanceAnimation,
  clampZoom,
  createRuntime,
  handleKeyEvent,
  handleMouseWheel,
  handleVisibilityChange,
  pickWheelDelta,
  reportRuntimeError,
  resizeRuntime,
  setAnimationMissing,
  setSoundEnabled,
  startRuntimeAnimation,
} from './state.js';
export { ANIMATION_STATES } from './animation.js';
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
      return Number.isFinite(source.mouseX) ? source.mouseX : CANVAS.width / 2;
    },
    get mouseY() {
      return Number.isFinite(source.mouseY) ? source.mouseY : CANVAS.height / 2;
    },
    millis: () => (typeof source.millis === 'function' ? source.millis() : 0),
    background: (...args) => source.background(...args),
    image: (...args) => source.image(...args),
    tint: (...args) => source.tint(...args),
    noTint: () => source.noTint(),
  };
}

function recordSoundError(runtime, error) {
  if (!runtime || !Array.isArray(runtime.errors)) return;
  const resolved = toError(error);
  runtime.errors.push(
    Object.freeze({
      code:
        typeof resolved.code === 'string' && resolved.code.length > 0
          ? resolved.code
          : ERROR_CODES.SOUND_OPERATION_FAILED,
      message: resolved.message,
      formatted: formatError(resolved),
      context: 'sound',
      error: resolved,
    }),
  );
}

/**
 * Register the p5 global-mode lifecycle hooks on `target` (the browser window).
 *
 * Every hook is wrapped in a defensive boundary: a throwing p5 call or an
 * invalid runtime field is reported through the runtime reporter and the
 * sketch continues instead of aborting the p5 loop.
 *
 * @param {object} target  object that exposes the p5 global functions
 * @param {{ logger?: Console }} [options]
 * @returns {ReturnType<typeof createRuntime>}
 */
export function installSketch(target = globalThis, options = {}) {
  const settings = options && typeof options === 'object' ? options : {};
  const logger =
    settings.logger && typeof settings.logger === 'object' ? settings.logger : console;
  const runtime = createRuntime(undefined, { logger });
  const graphics = createGraphicsAdapter(target);
  const sound = createSoundGuard(target, {
    logger,
    onError: (error) => recordSoundError(runtime, error),
  });

  runtime.sound.available = sound.available;
  runtime.sound.enabled = sound.enabled;
  runtime.sound.errors = sound.errors;
  let lastDrawErrorKey = null;
  let lastDrawMillis = null;

  const loader = (filename, successCallback, failureCallback) => {
    if (!target || typeof target.loadImage !== 'function') {
      throw new SketchError('loadImage is not available on the p5 target', {
        code: ERROR_CODES.LOADER_MISSING,
      });
    }
    return target.loadImage(filename, successCallback, failureCallback);
  };

  target.preload = function preload() {
    try {
      runtime.sound.available = sound.reportAvailability();
      runtime.sound.enabled = sound.enabled;

      runtime.assets = loadAssets(loader, {
        logger,
        createFallback: (entry, error) =>
          createFallbackImage(entry.filename, getErrorMessage(error, 'preload failed')),
      });

      const summary = summarizeAssetErrors(runtime.assets);
      setAnimationMissing(runtime, summary.failedRequired);
      if (summary.count > 0) {
        const requiredNote =
          summary.failedRequired.length > 0
            ? ` Required assets missing: ${summary.failedRequired.join(', ')}.`
            : '';
        logger.warn(
          `[sketch] ${summary.count} image(s) failed to load; missing layers will be skipped.${requiredNote}`,
        );
      }
    } catch (error) {
      reportRuntimeError(runtime, error, 'preload');
    }
  };

  target.setup = function setup() {
    try {
      target.createCanvas(CANVAS.width, CANVAS.height);
      if (typeof target.imageMode === 'function' && target.CENTER !== undefined) {
        target.imageMode(target.CENTER);
      }
      runtime.canvas = { width: CANVAS.width, height: CANVAS.height };
      runtime.particle = createParticle(() => target.random(), CANVAS);
      startRuntimeAnimation(runtime);
    } catch (error) {
      reportRuntimeError(runtime, error, 'setup');
    }
  };

  target.draw = function draw() {
    try {
      const rawMillis = typeof target.millis === 'function' ? Number(target.millis()) : 0;
      if (Number.isFinite(rawMillis)) {
        const delta =
          lastDrawMillis === null || rawMillis < lastDrawMillis
            ? 0
            : rawMillis - lastDrawMillis;
        lastDrawMillis = rawMillis;
        advanceAnimation(runtime, delta);
      } else {
        advanceAnimation(runtime, 0);
      }
      drawScene(graphics, runtime);
      lastDrawErrorKey = null;
    } catch (error) {
      const resolved = toError(error);
      const key = `${resolved.code || 'SKETCH_ERROR'}:${resolved.message}`;
      if (key !== lastDrawErrorKey) {
        lastDrawErrorKey = key;
        reportRuntimeError(runtime, resolved, 'draw');
      }
    }
  };

  target.mouseWheel = function mouseWheel(event) {
    try {
      const delta = pickWheelDelta(event);
      const nowMillis =
        typeof target.millis === 'function' ? Number(target.millis()) : 0;
      return handleMouseWheel(runtime, delta, nowMillis);
    } catch (error) {
      reportRuntimeError(runtime, error, 'mouseWheel');
      return false;
    }
  };

  target.windowResized = function windowResized() {
    try {
      const result = resizeRuntime(
        runtime,
        target.windowWidth,
        target.windowHeight,
        { logger },
      );
      if (typeof target.resizeCanvas === 'function') {
        const resized = safeInvoke(target.resizeCanvas, target, [
          result.width,
          result.height,
        ]);
        if (!resized.ok) {
          reportRuntimeError(runtime, resized.error, 'windowResized');
        }
      }
      return result;
    } catch (error) {
      reportRuntimeError(runtime, error, 'windowResized');
      return null;
    }
  };

  target.keyPressed = function keyPressed(event) {
    try {
      const source = event && typeof event === 'object' ? event : {};
      const key =
        typeof source.key === 'string'
          ? source.key
          : typeof target.key === 'string'
            ? target.key
            : '';
      const result = handleKeyEvent(runtime, key, {
        ctrlKey: Boolean(source.ctrlKey),
        metaKey: Boolean(source.metaKey),
        altKey: Boolean(source.altKey),
        repeat: Boolean(source.repeat),
        available: sound.available,
        logger,
      });
      if (!result.handled) return undefined;

      if (result.action === 'sound') {
        sound.setEnabled(result.enabled);
        runtime.sound.available = sound.available;
        runtime.sound.enabled = result.enabled;
        return result.enabled;
      }

      return result.status;
    } catch (error) {
      reportRuntimeError(runtime, error, 'keyPressed');
      return undefined;
    }
  };

  const doc =
    target.document && typeof target.document === 'object' ? target.document : null;
  const onVisibilityChange = () => {
    try {
      const hidden = Boolean(doc && (doc.hidden || doc.visibilityState === 'hidden'));
      handleVisibilityChange(runtime, hidden);
    } catch (error) {
      reportRuntimeError(runtime, error, 'visibilityChange');
    }
  };
  if (doc && typeof doc.addEventListener === 'function') {
    doc.addEventListener('visibilitychange', onVisibilityChange);
  }
  runtime.dispose = function dispose() {
    if (doc && typeof doc.removeEventListener === 'function') {
      doc.removeEventListener('visibilitychange', onVisibilityChange);
    }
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
