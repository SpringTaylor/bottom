import { CANVAS, SCROLL_THROTTLE_MS, ZOOM } from './config.js';
import { createEmptyAssets, getSceneCount } from './assets.js';
import {
  ANIMATION_STATES,
  createAnimationState,
  handleVisibilityChange as handleAnimationVisibility,
  selectFrame,
  setMissingAssets,
  startAnimation,
  tickAnimation,
  toggleAnimation,
} from './animation.js';
import { clampParticle } from './render.js';
import {
  ERROR_CODES,
  ValidationError,
  createErrorReporter,
  formatError,
  toError,
} from './errors.js';
import {
  validatePlaybackState,
  validateResizeDimensions,
  validateSoundToggle,
} from './validators.js';

/**
 * Mutable per-run state shared by the p5 lifecycle hooks.
 *
 * `errors` is the same array as `reporter.records`, so every failure reported
 * through `reportRuntimeError` is available both as structured data and as a
 * `[CODE] message` log line.
 */
export function createRuntime(assets = createEmptyAssets(), options = {}) {
  const settings = options && typeof options === 'object' ? options : {};
  const reporter = createErrorReporter({
    logger: settings.logger === undefined ? console : settings.logger,
    prefix: 'sketch',
  });
  const safeAssets =
    assets && typeof assets === 'object' ? assets : createEmptyAssets();

  return {
    assets: safeAssets,
    index: 0,
    zoomLevel: ZOOM.initial,
    lastScrollTime: Number.NEGATIVE_INFINITY,
    particle: null,
    canvas: { width: CANVAS.width, height: CANVAS.height },
    animation: createAnimationState({ frame: 0 }),
    sound: {
      available: Boolean(settings.soundAvailable),
      enabled: true,
      errors: [],
    },
    errors: reporter.records,
    reporter,
  };
}

/** Lazily repair a missing animation state (partial runtimes in tests). */
function ensureAnimation(runtime) {
  if (!runtime.animation || typeof runtime.animation !== 'object') {
    runtime.animation = createAnimationState();
  }
  return runtime.animation;
}

/** Keep the animation frame and the playback index in sync (wrapping safely). */
function syncAnimationFrame(runtime) {
  if (!runtime || typeof runtime !== 'object') return 0;
  const sceneCount = getSceneCount(runtime.assets);
  if (!runtime.animation || typeof runtime.animation !== 'object') {
    return sceneCount > 0 && Number.isFinite(runtime.index)
      ? selectFrame(null, runtime.index, sceneCount)
      : 0;
  }
  const frame = selectFrame(runtime.animation, runtime.index, sceneCount);
  runtime.index = frame;
  return frame;
}

/**
 * Record which required assets are missing. Any non-empty list parks the
 * animation in `missing-asset`; an empty list restores the previous state.
 */
export function setAnimationMissing(runtime, missing = []) {
  if (!runtime || typeof runtime !== 'object') return ANIMATION_STATES.IDLE;
  const animation = ensureAnimation(runtime);
  setMissingAssets(animation, missing);
  syncAnimationFrame(runtime);
  return animation.status;
}

/** Start the animation from `idle` (or stay parked when assets are missing). */
export function startRuntimeAnimation(runtime, options = {}) {
  if (!runtime || typeof runtime !== 'object') return ANIMATION_STATES.IDLE;
  const settings = options && typeof options === 'object' ? options : {};
  const animation = ensureAnimation(runtime);
  startAnimation(animation, settings.missing !== undefined ? { missing: settings.missing } : {});
  syncAnimationFrame(runtime);
  return animation.status;
}

/**
 * React to a document visibility change: a hidden tab pauses a running
 * animation and showing the tab again resumes only that automatic pause.
 */
export function handleVisibilityChange(runtime, hidden) {
  if (!runtime || typeof runtime !== 'object') return ANIMATION_STATES.IDLE;
  const animation = ensureAnimation(runtime);
  handleAnimationVisibility(animation, Boolean(hidden));
  syncAnimationFrame(runtime);
  return animation.status;
}

/**
 * Advance the animation clock by one frame delta and keep the playback index
 * and animation frame aligned. Returns the applied delta in milliseconds.
 */
export function advanceAnimation(runtime, deltaMs) {
  if (!runtime || typeof runtime !== 'object') return 0;
  const animation = ensureAnimation(runtime);
  syncAnimationFrame(runtime);
  return tickAnimation(animation, deltaMs);
}

/**
 * Translate a keyboard event into a safe sketch action.
 *
 * Only single-character keys without modifiers (and without auto-repeat) are
 * honoured: `m` toggles sound and `p` toggles pause/resume. Everything else,
 * including non-string keys and Ctrl/Meta/Alt chords, is ignored so stray
 * events can never flip state.
 *
 * @returns {{ handled: boolean, action: string|null, enabled: boolean, status: string, result: object|null }}
 */
export function handleKeyEvent(runtime, key, options = {}) {
  const settings = options && typeof options === 'object' ? options : {};
  const enabled = Boolean(runtime && runtime.sound && runtime.sound.enabled);
  const status =
    runtime && runtime.animation && typeof runtime.animation === 'object'
      ? runtime.animation.status
      : ANIMATION_STATES.IDLE;
  const ignored = {
    handled: false,
    action: null,
    enabled,
    status,
    result: null,
  };

  if (!runtime || typeof runtime !== 'object') return ignored;
  if (settings.ctrlKey || settings.metaKey || settings.altKey || settings.repeat) {
    return ignored;
  }
  if (typeof key !== 'string' || key.length !== 1) return ignored;

  const normalized = key.toLowerCase();

  if (normalized === 'm') {
    const result = setSoundEnabled(runtime, !enabled, {
      available: settings.available,
      logger: settings.logger,
    });
    return {
      handled: true,
      action: 'sound',
      enabled: result.enabled,
      status,
      result,
    };
  }

  if (normalized === 'p') {
    const animation = ensureAnimation(runtime);
    toggleAnimation(animation);
    syncAnimationFrame(runtime);
    return {
      handled: true,
      action: 'animation',
      enabled,
      status: animation.status,
      result: null,
    };
  }

  return ignored;
}

/**
 * Extract a finite, normalised scroll delta from a wheel event (or number).
 *
 * p5 normalises wheel events to `event.delta`; raw browser events expose
 * `deltaY`/`wheelDelta` instead. Ctrl-wheel gestures (browser pinch-zoom) and
 * malformed events produce `0` so they are ignored by `handleMouseWheel`.
 */
export function pickWheelDelta(event) {
  if (Number.isFinite(event)) return event;
  if (!event || typeof event !== 'object') return 0;
  if (event.ctrlKey === true) return 0;

  const candidates = [
    event.delta,
    event.deltaY,
    Number.isFinite(event.wheelDelta) ? -event.wheelDelta : undefined,
  ];
  for (const candidate of candidates) {
    if (Number.isFinite(candidate) && candidate !== 0) return candidate;
  }
  return 0;
}

/** Clamp a zoom level into the configured `[initial, max]` range. */
export function clampZoom(zoomLevel) {
  if (!Number.isFinite(zoomLevel)) return ZOOM.initial;
  return Math.min(Math.max(zoomLevel, ZOOM.initial), ZOOM.max);
}

/** Apply a validated playback snapshot back onto the mutable runtime. */
export function applyPlaybackState(runtime, state) {
  if (!runtime || typeof runtime !== 'object' || !state || typeof state !== 'object') {
    return runtime;
  }
  runtime.index = state.index;
  runtime.zoomLevel = state.zoomLevel;
  runtime.lastScrollTime = state.lastScrollTime;
  if ('particle' in state) runtime.particle = state.particle;
  syncAnimationFrame(runtime);
  return runtime;
}

/**
 * Report a thrown value through the runtime's structured reporter. When the
 * runtime has no reporter (for example a partial object in tests) the error is
 * still coerced, recorded in `runtime.errors` and optionally logged.
 */
export function reportRuntimeError(runtime, error, context = '', options = {}) {
  const resolved = toError(error);
  const safeContext = typeof context === 'string' ? context.trim() : '';

  if (runtime && typeof runtime.reporter === 'function') {
    return runtime.reporter(resolved, safeContext);
  }

  const code =
    typeof resolved.code === 'string' && resolved.code.length > 0
      ? resolved.code
      : 'SKETCH_ERROR';
  const record = Object.freeze({
    code,
    message: resolved.message,
    formatted: formatError(resolved),
    context: safeContext,
    error: resolved,
  });
  if (runtime && Array.isArray(runtime.errors)) runtime.errors.push(record);

  const settings = options && typeof options === 'object' ? options : {};
  if (settings.silent !== true && settings.logger && typeof settings.logger.warn === 'function') {
    try {
      settings.logger.warn(
        safeContext.length > 0
          ? `[sketch] ${safeContext}: ${record.formatted}`
          : `[sketch] ${record.formatted}`,
      );
    } catch {
      // Logging failures are intentionally ignored.
    }
  }
  return record;
}

/** Turn validator issues into one structured `ValidationError` report. */
export function reportValidationIssues(runtime, context, issues, options = {}) {
  if (!Array.isArray(issues) || issues.length === 0) return null;
  const first = issues[0] || {};
  const error = new ValidationError(
    typeof first.message === 'string' && first.message.length > 0
      ? first.message
      : 'Invalid input',
    {
      code:
        typeof first.code === 'string' && first.code.length > 0
          ? first.code
          : ERROR_CODES.VALIDATION_FAILED,
      field: first.field,
      value: first.value,
      issues,
    },
  );
  return reportRuntimeError(runtime, error, context, options);
}

/**
 * Process one mouse wheel event.
 *
 * Returns `false` (like the original sketch) so the page keeps its default
 * scroll behaviour. Throttled events, non-finite deltas, zero deltas and
 * missing scene data are ignored without mutating the runtime. Corrupt
 * playback fields are repaired through `validatePlaybackState` before use.
 */
export function handleMouseWheel(runtime, delta, nowMillis) {
  if (!runtime || typeof runtime !== 'object') return false;
  if (!Number.isFinite(delta) || delta === 0) return false;
  if (!Number.isFinite(nowMillis)) return false;

  const sceneCount = getSceneCount(runtime.assets);
  if (sceneCount === 0) return false;

  const playback = validatePlaybackState(runtime, { sceneCount });
  if (!playback.ok) {
    applyPlaybackState(runtime, playback.value);
    // A corrupt zoom level restarts the zoom progression from the beginning
    // rather than advancing a scene on the very next wheel event.
    if (playback.issues.some((issue) => issue.field === 'zoomLevel')) {
      runtime.zoomLevel = ZOOM.initial;
    }
    reportValidationIssues(runtime, 'mouseWheel', playback.issues);
  }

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

  syncAnimationFrame(runtime);
  return false;
}

/**
 * Validate and apply a new canvas size (called from `windowResized`).
 *
 * Invalid dimensions fall back to the configured canvas size, oversized
 * values are clamped, and any resulting issues are reported through the
 * runtime reporter rather than thrown.
 *
 * @returns {{ ok: boolean, width: number, height: number, value: { width: number, height: number }, issues: ReadonlyArray<object> }}
 */
export function resizeRuntime(runtime, width, height, options = {}) {
  const settings = options && typeof options === 'object' ? options : {};
  const validation = validateResizeDimensions(width, height, settings);

  if (runtime && typeof runtime === 'object') {
    if (!runtime.canvas || typeof runtime.canvas !== 'object') {
      runtime.canvas = { width: CANVAS.width, height: CANVAS.height };
    }
    runtime.canvas.width = validation.value.width;
    runtime.canvas.height = validation.value.height;
    if (runtime.particle) clampParticle(runtime.particle, runtime.canvas);

    if (!validation.ok) {
      reportValidationIssues(runtime, 'windowResized', validation.issues, settings);
    }
  }

  return {
    ok: validation.ok,
    width: validation.value.width,
    height: validation.value.height,
    value: validation.value,
    issues: validation.issues,
  };
}

/**
 * Toggle sound on/off through the shared sound-toggle validator.
 *
 * Invalid requests keep the previous state, enabling sound without p5.sound
 * degrades to `enabled: false`, and every issue is recorded in
 * `runtime.sound.errors` / `runtime.errors` as structured data.
 *
 * @returns {{ ok: boolean, enabled: boolean, available: boolean, issues: ReadonlyArray<object> }}
 */
export function setSoundEnabled(runtime, requested, options = {}) {
  const settings = options && typeof options === 'object' ? options : {};
  const hasRuntime = Boolean(runtime) && typeof runtime === 'object';
  if (hasRuntime && (!runtime.sound || typeof runtime.sound !== 'object')) {
    runtime.sound = { available: false, enabled: false, errors: [] };
  }
  const soundState = hasRuntime ? runtime.sound : null;

  const available =
    settings.available !== undefined
      ? Boolean(settings.available)
      : Boolean(soundState && soundState.available);
  const current =
    settings.current !== undefined
      ? Boolean(settings.current)
      : Boolean(soundState && soundState.enabled);

  const validation = validateSoundToggle(requested, { available, current });

  if (soundState) {
    soundState.enabled = validation.value;
    if (!validation.ok && Array.isArray(soundState.errors)) {
      for (const issue of validation.issues) {
        soundState.errors.push(
          Object.freeze({
            code: issue.code,
            field: issue.field,
            message: issue.message,
            value: issue.value,
          }),
        );
      }
    }
  }

  if (!validation.ok) {
    reportValidationIssues(runtime, 'sound', validation.issues, settings);
  }

  return {
    ok: validation.ok,
    enabled: validation.value,
    available: validation.available,
    issues: validation.issues,
  };
}
