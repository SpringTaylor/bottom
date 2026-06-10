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
