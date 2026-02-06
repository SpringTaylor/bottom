/**
 * Small, synchronous animation state machine shared by the p5 lifecycle hooks.
 *
 * States:
 *   idle          - created, nothing running yet
 *   playing       - frames advance (wheel zoom, particle motion, elapsed time)
 *   paused        - explicitly paused or auto-paused by tab visibility
 *   missing-asset - a required image is unavailable; nothing advances until the
 *                   missing list is cleared
 *
 * Every transition mutates and returns the same state object. Invalid inputs
 * (wrong types, non-finite numbers, unknown states) are ignored so a malformed
 * event can never corrupt the machine.
 */

export const ANIMATION_STATES = Object.freeze({
  IDLE: 'idle',
  PLAYING: 'playing',
  PAUSED: 'paused',
  MISSING_ASSET: 'missing-asset',
});

const VALID_STATES = new Set(Object.values(ANIMATION_STATES));

/** Upper bound applied to any single frame delta so tab switches cannot jump. */
export const MAX_ANIMATION_DELTA_MS = 250;

function isState(state) {
  return Boolean(state) && typeof state === 'object' && !Array.isArray(state);
}

function toFiniteInteger(value, fallback = 0) {
  return Number.isFinite(value) ? Math.trunc(value) : fallback;
}

function normalizeDelta(deltaMs) {
  if (!Number.isFinite(deltaMs) || deltaMs <= 0) return 0;
  return Math.min(deltaMs, MAX_ANIMATION_DELTA_MS);
}

function toMissingList(missing) {
  const source = Array.isArray(missing)
    ? missing
    : missing === null || missing === undefined
      ? []
      : [missing];
  const seen = new Set();
  const result = [];

  for (const item of source) {
    const value = typeof item === 'string' ? item.trim() : '';
    if (value.length === 0 || seen.has(value)) continue;
    seen.add(value);
    result.push(value);
  }

  return Object.freeze(result);
}

/**
 * Create the animation state machine in its `idle` state.
 *
 * @param {{ frame?: number }} [options]
 */
export function createAnimationState(options = {}) {
  const settings = options && typeof options === 'object' ? options : {};
  return {
    status: ANIMATION_STATES.IDLE,
    previousStatus: ANIMATION_STATES.IDLE,
    frame: toFiniteInteger(settings.frame, 0),
    elapsedMs: 0,
    autoPaused: false,
    missing: Object.freeze([]),
  };
}

/**
 * Wrap a frame index into `[0, sceneCount)`. Non-finite indexes and empty
 * scene lists collapse to `0` so the result is always safe to index with.
 */
export function normalizeFrameIndex(index, sceneCount) {
  const count = Number.isFinite(sceneCount) ? Math.trunc(sceneCount) : 0;
  if (count <= 0) return 0;
  if (!Number.isFinite(index)) return 0;
  const integer = Math.trunc(index);
  return ((integer % count) + count) % count;
}

/** Select (and wrap) the current frame. Returns the repaired index. */
export function selectFrame(state, index, sceneCount) {
  const count = Number.isFinite(sceneCount) ? Math.trunc(sceneCount) : 0;
  if (!isState(state)) return normalizeFrameIndex(index, count);

  const fallback = normalizeFrameIndex(state.frame, count);
  const next = normalizeFrameIndex(Number.isFinite(index) ? index : fallback, count);
  state.frame = next;
  return next;
}

/** Advance the current frame by `step` scenes (wrapping around). */
export function advanceFrame(state, step, sceneCount) {
  if (!isState(state)) return 0;
  const current = toFiniteInteger(state.frame, 0);
  const delta = toFiniteInteger(step, 0);
  return selectFrame(state, current + delta, sceneCount);
}

/**
 * Update the list of missing required assets. A non-empty list moves the
 * machine into `missing-asset` (remembering where it came from); clearing the
 * list restores the previous state.
 */
export function setMissingAssets(state, missing = []) {
  if (!isState(state)) return state;

  const list = toMissingList(missing);
  state.missing = list;

  if (list.length > 0) {
    if (state.status !== ANIMATION_STATES.MISSING_ASSET) {
      state.previousStatus =
        VALID_STATES.has(state.status) && state.status !== ANIMATION_STATES.MISSING_ASSET
          ? state.status
          : ANIMATION_STATES.IDLE;
      state.status = ANIMATION_STATES.MISSING_ASSET;
      state.autoPaused = false;
    }
    return state;
  }

  if (state.status === ANIMATION_STATES.MISSING_ASSET) {
    const previous = state.previousStatus;
    state.status =
      previous === ANIMATION_STATES.PLAYING || previous === ANIMATION_STATES.PAUSED
        ? previous
        : ANIMATION_STATES.IDLE;
    state.previousStatus = ANIMATION_STATES.IDLE;
  }

  return state;
}

/**
 * Move `idle` into `playing`. When any required asset is missing (either
 * already recorded or passed via `options.missing`) the machine instead parks
 * in `missing-asset` and refuses to run.
 */
export function startAnimation(state, options = {}) {
  if (!isState(state)) return state;
  const settings = options && typeof options === 'object' ? options : {};

  if (settings.missing !== undefined) setMissingAssets(state, settings.missing);
  if (state.missing.length > 0) {
    if (state.status !== ANIMATION_STATES.MISSING_ASSET) {
      setMissingAssets(state, state.missing);
    }
    return state;
  }

  if (state.status === ANIMATION_STATES.IDLE) {
    state.elapsedMs = 0;
    state.autoPaused = false;
    state.previousStatus = ANIMATION_STATES.IDLE;
    state.status = ANIMATION_STATES.PLAYING;
  } else if (state.status === ANIMATION_STATES.PAUSED && settings.resume === true) {
    resumeAnimation(state);
  }

  return state;
}

/** Pause a running animation. `options.auto` marks a visibility pause. */
export function pauseAnimation(state, options = {}) {
  if (!isState(state)) return state;
  const settings = options && typeof options === 'object' ? options : {};
  if (state.status !== ANIMATION_STATES.PLAYING) return state;

  state.status = ANIMATION_STATES.PAUSED;
  state.autoPaused = settings.auto === true;
  return state;
}

/** Resume a paused animation. */
export function resumeAnimation(state) {
  if (!isState(state)) return state;
  if (state.status !== ANIMATION_STATES.PAUSED) return state;

  state.status = ANIMATION_STATES.PLAYING;
  state.autoPaused = false;
  return state;
}

/** Toggle between `playing` and `paused` (idle starts, missing stays put). */
export function toggleAnimation(state) {
  if (!isState(state)) return state;
  if (state.status === ANIMATION_STATES.PLAYING) return pauseAnimation(state);
  if (state.status === ANIMATION_STATES.PAUSED) return resumeAnimation(state);
  if (state.status === ANIMATION_STATES.IDLE) return startAnimation(state);
  return state;
}

/** Explicitly stop the animation and reset accumulated time. */
export function stopAnimation(state, options = {}) {
  if (!isState(state)) return state;
  const settings = options && typeof options === 'object' ? options : {};

  state.status =
    state.missing.length > 0 ? ANIMATION_STATES.MISSING_ASSET : ANIMATION_STATES.IDLE;
  state.elapsedMs = 0;
  state.autoPaused = false;
  state.previousStatus = ANIMATION_STATES.IDLE;
  if (settings.resetFrame === true) state.frame = 0;
  return state;
}

/**
 * React to tab visibility. Hiding the tab auto-pauses a running animation;
 * showing it again only resumes animations that were auto-paused (an explicit
 * user pause is preserved).
 */
export function handleVisibilityChange(state, hidden) {
  if (!isState(state)) return state;

  if (hidden) {
    if (state.status === ANIMATION_STATES.PLAYING) {
      state.status = ANIMATION_STATES.PAUSED;
      state.autoPaused = true;
    }
    return state;
  }

  if (state.status === ANIMATION_STATES.PAUSED && state.autoPaused) {
    state.status = ANIMATION_STATES.PLAYING;
    state.autoPaused = false;
  }

  return state;
}

/**
 * Advance the animation clock by one frame delta.
 *
 * Returns the applied delta in milliseconds: `0` while not playing and for
 * invalid/negative deltas, clamped to `MAX_ANIMATION_DELTA_MS` otherwise.
 */
export function tickAnimation(state, deltaMs) {
  if (!isState(state)) return 0;
  if (state.status !== ANIMATION_STATES.PLAYING) return 0;

  const delta = normalizeDelta(deltaMs);
  if (delta === 0) return 0;

  state.elapsedMs += delta;
  return delta;
}

export function isAnimationRunning(state) {
  return isState(state) && state.status === ANIMATION_STATES.PLAYING;
}

export function isAnimationPaused(state) {
  return isState(state) && state.status === ANIMATION_STATES.PAUSED;
}

export function hasMissingAssets(state) {
  return isState(state) && Array.isArray(state.missing) && state.missing.length > 0;
}

/** Frozen debug/test snapshot of the machine's current state. */
export function getAnimationSnapshot(state) {
  if (!isState(state)) {
    return Object.freeze({
      status: ANIMATION_STATES.IDLE,
      frame: 0,
      elapsedMs: 0,
      autoPaused: false,
      missing: Object.freeze([]),
    });
  }

  return Object.freeze({
    status: state.status,
    frame: state.frame,
    elapsedMs: state.elapsedMs,
    autoPaused: state.autoPaused,
    missing: Object.freeze(Array.isArray(state.missing) ? [...state.missing] : []),
  });
}
