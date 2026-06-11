/**
 * Shared p5 / p5.sound test doubles for the sketch's error-path tests.
 *
 * `createMockP5` mirrors the global-mode API surface that `installSketch`
 * consumes (`loadImage`, `createCanvas`, `resizeCanvas`, `millis`,
 * `document`, ...) and lets each test inject the exact failure it wants to
 * exercise: a rejected preload, a throwing loader, a late failure callback,
 * unavailable p5.sound audio, an invalid resize or a malformed input event.
 */

import { CANVAS } from '../src/config.js';

/** Logger double that accepts any call silently. */
export const silentLogger = Object.freeze({
  warn() {},
  error() {},
  log() {},
});

/** Logger double that captures every warning for later assertions. */
export function createCaptureLogger() {
  const warnings = [];
  return {
    warnings,
    logger: {
      warn(message) {
        warnings.push(String(message));
      },
    },
  };
}

/** Logger whose `warn` always throws, to exercise defensive boundaries. */
export function createBrokenLogger() {
  const state = { calls: 0 };
  state.logger = {
    warn() {
      state.calls += 1;
      throw new Error('logger offline');
    },
  };
  return state;
}

/** Minimal stand-in for a p5.Image returned by `loadImage`. */
export function createMockImage(filename, width = 400, height = 300) {
  return { name: filename, filename, width, height };
}

/** Document double that records visibility listeners and can dispatch them. */
export function createMockDocument() {
  const listeners = new Map();
  return {
    hidden: false,
    visibilityState: 'visible',
    addEventListener(type, handler) {
      if (typeof handler !== 'function') return;
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(handler);
    },
    removeEventListener(type, handler) {
      if (listeners.has(type)) listeners.get(type).delete(handler);
    },
    listenerCount(type) {
      return listeners.has(type) ? listeners.get(type).size : 0;
    },
    dispatch(type) {
      const handlers = listeners.has(type) ? [...listeners.get(type)] : [];
      for (const handler of handlers) handler({ type });
      return handlers.length;
    },
    setHidden(hidden) {
      this.hidden = Boolean(hidden);
      this.visibilityState = this.hidden ? 'hidden' : 'visible';
    },
  };
}

/** Wheel-event helper accepting p5-style or raw browser shapes. */
export function createWheelEvent(delta, overrides = {}) {
  const settings = overrides && typeof overrides === 'object' ? overrides : {};
  return { delta, deltaY: delta, ...settings };
}

/** Keyboard-event helper with no modifiers unless explicitly overridden. */
export function createKeyEvent(key, overrides = {}) {
  const settings = overrides && typeof overrides === 'object' ? overrides : {};
  return {
    key,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    repeat: false,
    ...settings,
  };
}

function resolveSoundBehaviour(sound) {
  if (typeof sound === 'function') return sound;

  if (sound === 'ok' || sound === true) {
    return (filename, success) => {
      const loaded = { name: filename };
      if (typeof success === 'function') success(loaded);
      return loaded;
    };
  }

  if (sound === 'fail') {
    return (filename, success, failure) => {
      if (typeof failure === 'function') {
        failure(new Error('sound file could not be decoded'));
      }
      return null;
    };
  }

  if (sound === 'throw') {
    return () => {
      throw new Error('audio context unavailable');
    };
  }

  return null;
}
