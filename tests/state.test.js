import { test } from 'node:test';
import assert from 'node:assert/strict';

import { CANVAS, SCROLL_THROTTLE_MS, ZOOM } from '../src/config.js';
import { ERROR_CODES } from '../src/errors.js';
import {
  applyPlaybackState,
  createRuntime,
  handleMouseWheel,
  reportRuntimeError,
  resizeRuntime,
  setSoundEnabled,
} from '../src/state.js';
import { validatePlaybackState } from '../src/validators.js';

function createCaptureLogger() {
  const warnings = [];
  return { warnings, logger: { warn: (message) => warnings.push(message) } };
}

test('createRuntime provides safe defaults and a structured reporter', () => {
  const runtime = createRuntime();

  assert.equal(runtime.assets.scenes.length, 4);
  assert.equal(runtime.index, 0);
  assert.equal(runtime.zoomLevel, ZOOM.initial);
  assert.equal(runtime.lastScrollTime, Number.NEGATIVE_INFINITY);
  assert.equal(runtime.particle, null);
  assert.deepEqual(runtime.canvas, { width: CANVAS.width, height: CANVAS.height });
  assert.equal(runtime.sound.available, false);
  assert.equal(runtime.sound.enabled, true);
  assert.ok(Array.isArray(runtime.sound.errors));
  assert.equal(typeof runtime.reporter, 'function');
  assert.equal(runtime.errors, runtime.reporter.records);
  assert.deepEqual(runtime.errors, []);
});

test('createRuntime recovers from invalid assets and honours sound availability', () => {
  for (const assets of [null, undefined, 42, 'assets']) {
    const runtime = createRuntime(assets, { logger: null, soundAvailable: true });
    assert.equal(runtime.assets.scenes.length, 4);
    assert.equal(runtime.sound.available, true);
  }
});

test('applyPlaybackState ignores invalid arguments and copies valid snapshots', () => {
  const runtime = createRuntime();
  assert.equal(applyPlaybackState(null, {}), null);
  assert.equal(applyPlaybackState(runtime, null), runtime);

  const next = {
    index: 2,
    zoomLevel: 1.5,
    lastScrollTime: 123,
    particle: { x: 1, y: 2 },
  };
  applyPlaybackState(runtime, next);
  assert.equal(runtime.index, 2);
  assert.equal(runtime.zoomLevel, 1.5);
  assert.equal(runtime.lastScrollTime, 123);
  assert.deepEqual(runtime.particle, { x: 1, y: 2 });
});

test('handleMouseWheel repairs corrupt playback state before scrolling', () => {
  const { warnings, logger } = createCaptureLogger();
  const runtime = createRuntime(undefined, { logger });
  runtime.index = 9;
  runtime.zoomLevel = Number.NaN;
  runtime.lastScrollTime = 'not-a-time';

  assert.equal(handleMouseWheel(runtime, 1, 1000), false);
  assert.equal(runtime.index, 1);
  assert.equal(runtime.zoomLevel, ZOOM.initial + ZOOM.step);
  assert.equal(runtime.lastScrollTime, 1000);
  assert.equal(runtime.errors.length, 1);
  assert.equal(runtime.errors[0].code, ERROR_CODES.INVALID_FRAME_INDEX);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /\[sketch\] mouseWheel:/);
});

test('handleMouseWheel keeps rejecting invalid inputs after validation', () => {
  const runtime = createRuntime(undefined, { logger: null });
  const snapshot = {
    index: runtime.index,
    zoomLevel: runtime.zoomLevel,
    lastScrollTime: runtime.lastScrollTime,
  };

  assert.equal(handleMouseWheel(null, 1, 1000), false);
  assert.equal(handleMouseWheel(runtime, 0, 1000), false);
  assert.equal(handleMouseWheel(runtime, Number.NaN, 1000), false);
  assert.equal(handleMouseWheel(runtime, 1, Number.NaN), false);
  assert.deepEqual(
    {
      index: runtime.index,
      zoomLevel: runtime.zoomLevel,
      lastScrollTime: runtime.lastScrollTime,
    },
    snapshot,
  );
  assert.equal(runtime.errors.length, 0);

  const corruptZoom = createRuntime(undefined, { logger: null });
  corruptZoom.zoomLevel = 999;
  handleMouseWheel(corruptZoom, 1, 1000);
  assert.equal(corruptZoom.zoomLevel, ZOOM.initial + ZOOM.step);
  assert.equal(corruptZoom.errors.length, 1);
  assert.equal(corruptZoom.errors[0].code, ERROR_CODES.INVALID_PLAYBACK_STATE);
});

test('handleMouseWheel still throttles and repairs invalid particles', () => {
  const runtime = createRuntime(undefined, { logger: null });
  runtime.particle = { x: Number.NaN };
  assert.equal(handleMouseWheel(runtime, 1, 5000), false);
  assert.equal(runtime.particle, null);
  assert.equal(runtime.zoomLevel, ZOOM.initial + ZOOM.step);

  assert.equal(handleMouseWheel(runtime, 1, 5000 + SCROLL_THROTTLE_MS - 1), false);
  assert.equal(runtime.zoomLevel, ZOOM.initial + ZOOM.step);
  handleMouseWheel(runtime, 1, 5000 + SCROLL_THROTTLE_MS);
  assert.equal(runtime.zoomLevel, ZOOM.initial + ZOOM.step * 2);
});

test('resizeRuntime validates dimensions, updates the canvas and reports issues', () => {
  const { warnings, logger } = createCaptureLogger();
  const runtime = createRuntime(undefined, { logger });

  const valid = resizeRuntime(runtime, 1280, 720);
  assert.equal(valid.ok, true);
  assert.equal(valid.width, 1280);
  assert.equal(valid.height, 720);
  assert.deepEqual(valid.value, { width: 1280, height: 720 });
  assert.deepEqual(runtime.canvas, { width: 1280, height: 720 });
  assert.equal(runtime.errors.length, 0);
  assert.equal(warnings.length, 0);

  const invalid = resizeRuntime(runtime, Number.NaN, -5);
  assert.equal(invalid.ok, false);
  assert.equal(invalid.width, CANVAS.width);
  assert.equal(invalid.height, CANVAS.height);
  assert.equal(invalid.issues.length, 2);
  assert.deepEqual(runtime.canvas, { width: CANVAS.width, height: CANVAS.height });
  assert.equal(runtime.errors.length, 1);
  assert.equal(runtime.errors[0].code, ERROR_CODES.INVALID_RESIZE);
  assert.equal(runtime.errors[0].context, 'windowResized');
  assert.equal(warnings.length, 1);

  const clamped = resizeRuntime(runtime, 50000, 300, { maxWidth: 4000 });
  assert.equal(clamped.ok, false);
  assert.equal(clamped.width, 4000);
  assert.equal(clamped.height, 300);
  assert.equal(runtime.errors.length, 2);

  const partial = { errors: [] };
  const noRuntime = resizeRuntime(null, 800, 600);
  assert.equal(noRuntime.ok, true);
  assert.equal(noRuntime.width, 800);
  const fallbackRuntime = resizeRuntime(partial, null, null, { logger });
  assert.equal(fallbackRuntime.ok, false);
  assert.equal(fallbackRuntime.width, CANVAS.width);
  assert.ok(Array.isArray(partial.errors));
});

test('setSoundEnabled validates toggles and records structured errors', () => {
  const { warnings, logger } = createCaptureLogger();
  const runtime = createRuntime(undefined, { logger });
  runtime.sound.available = true;
  runtime.sound.errors = [];
  runtime.errors.length = 0;

  const off = setSoundEnabled(runtime, 'off');
  assert.equal(off.ok, true);
  assert.equal(off.enabled, false);
  assert.equal(runtime.sound.enabled, false);
  assert.equal(runtime.errors.length, 0);

  const on = setSoundEnabled(runtime, true);
  assert.equal(on.ok, true);
  assert.equal(on.enabled, true);

  const invalid = setSoundEnabled(runtime, 'maybe');
  assert.equal(invalid.ok, false);
  assert.equal(invalid.enabled, true);
  assert.equal(invalid.issues[0].code, ERROR_CODES.INVALID_SOUND_TOGGLE);
  assert.equal(runtime.sound.enabled, true);
  assert.equal(runtime.sound.errors.length, 1);
  assert.equal(runtime.sound.errors[0].code, ERROR_CODES.INVALID_SOUND_TOGGLE);
  assert.equal(runtime.errors.length, 1);
  assert.equal(runtime.errors[0].context, 'sound');
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /\[sketch\] sound:/);

  const unavailable = createRuntime(undefined, { logger: null });
  const enabling = setSoundEnabled(unavailable, true);
  assert.equal(enabling.ok, false);
  assert.equal(enabling.enabled, false);
  assert.equal(unavailable.sound.enabled, false);
  assert.equal(enabling.issues[0].code, ERROR_CODES.SOUND_UNAVAILABLE);
  assert.equal(unavailable.sound.errors.length, 1);
  assert.equal(unavailable.errors.length, 1);

  assert.doesNotThrow(() => setSoundEnabled(null, true));
  const result = setSoundEnabled(null, false);
  assert.equal(result.ok, true);
  assert.equal(result.enabled, false);
});

test('setSoundEnabled initialises missing sound state safely', () => {
  const runtime = createRuntime(undefined, { logger: null });
  delete runtime.sound;
  runtime.sound = null;

  const result = setSoundEnabled(runtime, false);
  assert.equal(result.ok, true);
  assert.equal(runtime.sound.enabled, false);
  assert.equal(runtime.sound.available, false);
  assert.ok(Array.isArray(runtime.sound.errors));
});

test('reportRuntimeError records structured failures for runtimes without a reporter', () => {
  const { warnings, logger } = createCaptureLogger();
  const runtime = { errors: [] };

  const record = reportRuntimeError(runtime, 'boom', 'fallback', { logger });
  assert.equal(record.code, 'SKETCH_ERROR');
  assert.equal(record.message, 'boom');
  assert.equal(record.formatted, 'boom');
  assert.equal(record.context, 'fallback');
  assert.equal(runtime.errors[0], record);
  assert.deepEqual(warnings, ['[sketch] fallback: boom']);

  const silent = reportRuntimeError(runtime, new Error('quiet'), 'noop', {
    logger,
    silent: true,
  });
  assert.equal(silent.context, 'noop');
  assert.equal(warnings.length, 1);

  assert.doesNotThrow(() => reportRuntimeError(null, 'lost', 'ctx', { logger }));
  const badLogger = {
    warn() {
      throw new Error('logger broken');
    },
  };
  assert.doesNotThrow(() => reportRuntimeError(null, 'lost', 'ctx', { logger: badLogger }));
});

test('validatePlaybackState matches runtime after event processing', () => {
  const runtime = createRuntime(undefined, { logger: null });
  handleMouseWheel(runtime, 1, 1000);
  const state = validatePlaybackState(runtime);
  assert.equal(state.ok, true);
  assert.equal(state.value.index, runtime.index);
  assert.equal(state.value.zoomLevel, runtime.zoomLevel);
});
