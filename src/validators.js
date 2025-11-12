import { CANVAS, ZOOM } from './config.js';
import { getSceneCount } from './assets.js';
import { ERROR_CODES } from './errors.js';

/**
 * Reusable input validators shared by the state, sound and bootstrap modules.
 *
 * Every validator returns a plain, structured result:
 *   `{ ok, value, issues }` — plus contextual extras such as `count`.
 * `value` is always a safe, normalised value, so callers can keep running
 * even after reporting the issues instead of letting invalid input throw.
 */

const MAX_DIMENSION = 16384;
const NEGATIVE_INFINITY = Number.NEGATIVE_INFINITY;

function createIssue(field, code, message, value) {
  return Object.freeze({ field, code, message, value });
}

function freezeIssues(issues) {
  return Object.freeze([...issues]);
}

function positiveInteger(value, fallback) {
  return Number.isFinite(value) && value >= 1 ? Math.trunc(value) : fallback;
}

/**
 * Validate a zero-based frame (scene) index against a scene count.
 *
 * Finite indexes are wrapped into `[0, count)` so the returned `value` is
 * always safe to index with. `ok` is only `true` when the original index was
 * already a valid integer inside that range.
 *
 * @param {number} index
 * @param {number} sceneCount
 * @returns {{ ok: boolean, value: number, count: number, issues: ReadonlyArray<object> }}
 */
export function validateFrameIndex(index, sceneCount) {
  const issues = [];
  const count = Number.isFinite(sceneCount) ? Math.trunc(sceneCount) : 0;

  if (count <= 0) {
    issues.push(
      createIssue(
        'sceneCount',
        ERROR_CODES.INVALID_FRAME_INDEX,
        'sceneCount must be a positive integer',
        sceneCount,
      ),
    );
    return { ok: false, value: 0, count: 0, issues: freezeIssues(issues) };
  }

  if (!Number.isFinite(index)) {
    issues.push(
      createIssue(
        'index',
        ERROR_CODES.INVALID_FRAME_INDEX,
        `frame index must be a finite number (received ${String(index)})`,
        index,
      ),
    );
    return { ok: false, value: 0, count, issues: freezeIssues(issues) };
  }

  const integer = Math.trunc(index);
  const normalized = ((integer % count) + count) % count;
  const inRange = Number.isInteger(index) && index >= 0 && index < count;

  if (!inRange) {
    issues.push(
      createIssue(
        'index',
        ERROR_CODES.INVALID_FRAME_INDEX,
        `frame index ${index} is outside [0, ${count - 1}]`,
        index,
      ),
    );
  }

  return { ok: inRange, value: normalized, count, issues: freezeIssues(issues) };
}

function validateZoomLevel(zoomLevel, issues) {
  if (!Number.isFinite(zoomLevel)) {
    issues.push(
      createIssue(
        'zoomLevel',
        ERROR_CODES.INVALID_PLAYBACK_STATE,
        `zoomLevel must be a finite number (received ${String(zoomLevel)})`,
        zoomLevel,
      ),
    );
    return ZOOM.initial;
  }

  const clamped = Math.min(Math.max(zoomLevel, ZOOM.initial), ZOOM.max);
  if (clamped !== zoomLevel) {
    issues.push(
      createIssue(
        'zoomLevel',
        ERROR_CODES.INVALID_PLAYBACK_STATE,
        `zoomLevel ${zoomLevel} is outside [${ZOOM.initial}, ${ZOOM.max}]`,
        zoomLevel,
      ),
    );
  }
  return clamped;
}

function validateLastScrollTime(lastScrollTime, issues) {
  if (lastScrollTime === NEGATIVE_INFINITY || Number.isFinite(lastScrollTime)) {
    return lastScrollTime;
  }
  issues.push(
    createIssue(
      'lastScrollTime',
      ERROR_CODES.INVALID_PLAYBACK_STATE,
      `lastScrollTime must be a finite timestamp or -Infinity (received ${String(
        lastScrollTime,
      )})`,
      lastScrollTime,
    ),
  );
  return NEGATIVE_INFINITY;
}

/**
 * Validate the mutable runtime playback state (`index`, `zoomLevel`,
 * `lastScrollTime`, `particle`).
 *
 * The returned `value` is a repaired snapshot: indexes are wrapped, zoom is
 * clamped, and corrupt timestamps/particles fall back to safe defaults.
 *
 * @param {object} state
 * @param {{ sceneCount?: number }} [options]
 * @returns {{ ok: boolean, value: { index: number, zoomLevel: number, lastScrollTime: number, particle: object|null }, issues: ReadonlyArray<object> }}
 */
export function validatePlaybackState(state, options = {}) {
  const settings = options && typeof options === 'object' ? options : {};
  const issues = [];
  const defaultValue = Object.freeze({
    index: 0,
    zoomLevel: ZOOM.initial,
    lastScrollTime: NEGATIVE_INFINITY,
    particle: null,
  });

  if (!state || typeof state !== 'object' || Array.isArray(state)) {
    issues.push(
      createIssue(
        'state',
        ERROR_CODES.INVALID_PLAYBACK_STATE,
        'playback state must be an object',
        state,
      ),
    );
    return { ok: false, value: defaultValue, issues: freezeIssues(issues) };
  }

  const sceneCount =
    settings.sceneCount !== undefined
      ? Math.trunc(Number(settings.sceneCount))
      : getSceneCount(state.assets);

  let index = 0;
  if (!Number.isFinite(sceneCount) || sceneCount <= 0) {
    issues.push(
      createIssue(
        'sceneCount',
        ERROR_CODES.INVALID_PLAYBACK_STATE,
        'playback state requires at least one loaded scene',
        sceneCount,
      ),
    );
  } else {
    const indexResult = validateFrameIndex(state.index, sceneCount);
    index = indexResult.value;
    for (const issue of indexResult.issues) issues.push(issue);
  }

  const zoomLevel = validateZoomLevel(state.zoomLevel, issues);
  const lastScrollTime = validateLastScrollTime(state.lastScrollTime, issues);

  let particle = null;
  if (state.particle !== null && state.particle !== undefined) {
    if (typeof state.particle === 'object' && !Array.isArray(state.particle)) {
      const { x, y, velocityX, velocityY } = state.particle;
      const fields = [x, y, velocityX, velocityY];
      const numeric = fields.every(
        (field) => field === undefined || Number.isFinite(field),
      );
      if (numeric) {
        particle = state.particle;
      } else {
        issues.push(
          createIssue(
            'particle',
            ERROR_CODES.INVALID_PLAYBACK_STATE,
            'particle coordinates and velocities must be finite numbers',
            state.particle,
          ),
        );
      }
    } else {
      issues.push(
        createIssue(
          'particle',
          ERROR_CODES.INVALID_PLAYBACK_STATE,
          'particle must be an object or null',
          state.particle,
        ),
      );
    }
  }

  return {
    ok: issues.length === 0,
    value: Object.freeze({ index, zoomLevel, lastScrollTime, particle }),
    issues: freezeIssues(issues),
  };
}

function validateDimension(name, value, fallback, min, max, issues) {
  if (!Number.isFinite(value) || value <= 0) {
    issues.push(
      createIssue(
        name,
        ERROR_CODES.INVALID_RESIZE,
        `${name} must be a positive finite number (received ${String(value)})`,
        value,
      ),
    );
    return fallback;
  }

  const clamped = Math.min(Math.max(value, min), max);
  if (clamped !== value) {
    issues.push(
      createIssue(
        name,
        ERROR_CODES.INVALID_RESIZE,
        `${name} ${value} is outside [${min}, ${max}]`,
        value,
      ),
    );
  }
  return clamped;
}

/**
 * Validate a `windowResized` payload. Invalid dimensions fall back to the
 * configured canvas size and oversized values are clamped, so the result can
 * always be handed to `resizeCanvas` safely.
 *
 * @param {number} width
 * @param {number} height
 * @param {{ minWidth?: number, minHeight?: number, maxWidth?: number, maxHeight?: number, fallbackWidth?: number, fallbackHeight?: number }} [options]
 * @returns {{ ok: boolean, value: { width: number, height: number }, issues: ReadonlyArray<object> }}
 */
export function validateResizeDimensions(width, height, options = {}) {
  const settings = options && typeof options === 'object' ? options : {};
  const issues = [];

  const minWidth = positiveInteger(settings.minWidth, 1);
  const minHeight = positiveInteger(settings.minHeight, 1);
  const maxWidth = Math.max(
    minWidth,
    positiveInteger(settings.maxWidth, MAX_DIMENSION),
  );
  const maxHeight = Math.max(
    minHeight,
    positiveInteger(settings.maxHeight, MAX_DIMENSION),
  );
  const fallbackWidth =
    Number.isFinite(settings.fallbackWidth) && settings.fallbackWidth > 0
      ? settings.fallbackWidth
      : CANVAS.width;
  const fallbackHeight =
    Number.isFinite(settings.fallbackHeight) && settings.fallbackHeight > 0
      ? settings.fallbackHeight
      : CANVAS.height;

  const normalizedWidth = validateDimension(
    'width',
    width,
    fallbackWidth,
    minWidth,
    maxWidth,
    issues,
  );
  const normalizedHeight = validateDimension(
    'height',
    height,
    fallbackHeight,
    minHeight,
    maxHeight,
    issues,
  );

  return {
    ok: issues.length === 0,
    value: Object.freeze({ width: normalizedWidth, height: normalizedHeight }),
    issues: freezeIssues(issues),
  };
}

function parseToggle(value) {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') {
    if (value === 1) return true;
    if (value === 0) return false;
    return null;
  }
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (['on', 'true', 'enable', 'enabled', '1'].includes(normalized)) {
      return true;
    }
    if (['off', 'false', 'disable', 'disabled', 'mute', 'muted', '0'].includes(normalized)) {
      return false;
    }
  }
  return null;
}

/**
 * Validate a sound on/off toggle request.
 *
 * Accepts booleans, `0`/`1` and the strings `on`/`off` (plus common aliases).
 * Enabling sound while p5.sound is unavailable fails gracefully with a
 * `SOUND_UNAVAILABLE` issue and returns `false` instead of throwing.
 *
 * @param {boolean|number|string} value
 * @param {boolean|{ available?: boolean, current?: boolean }} [options]
 * @returns {{ ok: boolean, value: boolean, available: boolean, issues: ReadonlyArray<object> }}
 */
export function validateSoundToggle(value, options = {}) {
  const settings =
    typeof options === 'boolean'
      ? { available: options }
      : options && typeof options === 'object'
        ? options
        : {};
  const available = settings.available !== false;
  const current = settings.current === true;
  const issues = [];
  const parsed = parseToggle(value);

  if (parsed === null) {
    issues.push(
      createIssue(
        'soundEnabled',
        ERROR_CODES.INVALID_SOUND_TOGGLE,
        `sound toggle must be a boolean, 0/1 or "on"/"off" (received ${String(value)})`,
        value,
      ),
    );
    return { ok: false, value: current, available, issues: freezeIssues(issues) };
  }

  if (parsed === true && !available) {
    issues.push(
      createIssue(
        'soundEnabled',
        ERROR_CODES.SOUND_UNAVAILABLE,
        'cannot enable sound: p5.sound is not available',
        value,
      ),
    );
    return { ok: false, value: false, available, issues: freezeIssues(issues) };
  }

  return { ok: true, value: parsed, available, issues: freezeIssues(issues) };
}
