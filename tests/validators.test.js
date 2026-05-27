import { test } from 'node:test';
import assert from 'node:assert/strict';

import { CANVAS, ZOOM } from '../src/config.js';
import { ERROR_CODES } from '../src/errors.js';
import {
  validateFrameIndex,
  validatePlaybackState,
  validateResizeDimensions,
  validateSoundToggle,
} from '../src/validators.js';

test('validateFrameIndex accepts in-range integers and wraps invalid ones', () => {
  const valid = validateFrameIndex(2, 4);
  assert.equal(valid.ok, true);
  assert.equal(valid.value, 2);
  assert.equal(valid.count, 4);
  assert.deepEqual(valid.issues, []);

  const negative = validateFrameIndex(-1, 4);
  assert.equal(negative.ok, false);
  assert.equal(negative.value, 3);
  assert.equal(negative.issues[0].field, 'index');
  assert.equal(negative.issues[0].code, ERROR_CODES.INVALID_FRAME_INDEX);

  const overflow = validateFrameIndex(4, 4);
  assert.equal(overflow.ok, false);
  assert.equal(overflow.value, 0);

  const fractional = validateFrameIndex(1.5, 4);
  assert.equal(fractional.ok, false);
  assert.equal(fractional.value, 1);

  const nan = validateFrameIndex(Number.NaN, 4);
  assert.equal(nan.ok, false);
  assert.equal(nan.value, 0);
  assert.match(nan.issues[0].message, /finite number/);
});

test('validateFrameIndex rejects non-positive scene counts', () => {
  for (const count of [0, -2, Number.NaN, undefined]) {
    const result = validateFrameIndex(0, count);
    assert.equal(result.ok, false);
    assert.equal(result.value, 0);
    assert.equal(result.count, 0);
    assert.equal(result.issues[0].field, 'sceneCount');
    assert.equal(result.issues[0].code, ERROR_CODES.INVALID_FRAME_INDEX);
  }
});

test('validatePlaybackState accepts a healthy runtime snapshot', () => {
  const particle = { x: 10, y: 20, velocityX: 1, velocityY: -1 };
  const state = {
    assets: { scenes: [{}, {}, {}] },
    index: 1,
    zoomLevel: 1.25,
    lastScrollTime: 50,
    particle,
  };

  const result = validatePlaybackState(state);
  assert.equal(result.ok, true);
  assert.deepEqual(result.issues, []);
  assert.equal(result.value.index, 1);
  assert.equal(result.value.zoomLevel, 1.25);
  assert.equal(result.value.lastScrollTime, 50);
  assert.equal(result.value.particle, particle);

  const initial = validatePlaybackState(
    {
      assets: { scenes: [{}] },
      index: 0,
      zoomLevel: ZOOM.initial,
      lastScrollTime: Number.NEGATIVE_INFINITY,
    },
    { sceneCount: 1 },
  );
  assert.equal(initial.ok, true);
  assert.equal(initial.value.particle, null);
});

test('validatePlaybackState repairs corrupt fields and reports every issue', () => {
  const result = validatePlaybackState({
    assets: { scenes: [{}, {}] },
    index: 7,
    zoomLevel: 99,
    lastScrollTime: Number.NaN,
    particle: { x: Number.NaN, y: 0, velocityX: 0, velocityY: 0 },
  });

  assert.equal(result.ok, false);
  assert.equal(result.value.index, 1);
  assert.equal(result.value.zoomLevel, ZOOM.max);
  assert.equal(result.value.lastScrollTime, Number.NEGATIVE_INFINITY);
  assert.equal(result.value.particle, null);

  const fields = result.issues.map((issue) => issue.field);
  assert.deepEqual(fields, ['index', 'zoomLevel', 'lastScrollTime', 'particle']);
  const codes = Object.fromEntries(
    result.issues.map((issue) => [issue.field, issue.code]),
  );
  assert.deepEqual(codes, {
    index: ERROR_CODES.INVALID_FRAME_INDEX,
    zoomLevel: ERROR_CODES.INVALID_PLAYBACK_STATE,
    lastScrollTime: ERROR_CODES.INVALID_PLAYBACK_STATE,
    particle: ERROR_CODES.INVALID_PLAYBACK_STATE,
  });
});

test('validatePlaybackState normalises missing or invalid states', () => {
  for (const input of [null, undefined, 42, [], 'state']) {
    const result = validatePlaybackState(input);
    assert.equal(result.ok, false);
    assert.equal(result.value.index, 0);
    assert.equal(result.value.zoomLevel, ZOOM.initial);
    assert.equal(result.value.lastScrollTime, Number.NEGATIVE_INFINITY);
    assert.equal(result.issues[0].code, ERROR_CODES.INVALID_PLAYBACK_STATE);
  }

  const noScenes = validatePlaybackState({
    assets: { scenes: [] },
    index: 0,
    zoomLevel: ZOOM.initial,
    lastScrollTime: 0,
  });
  assert.equal(noScenes.ok, false);
  assert.equal(noScenes.issues[0].field, 'sceneCount');

  const badZoom = validatePlaybackState({
    index: 0,
    zoomLevel: 0.01,
  }, { sceneCount: 1 });
  assert.equal(badZoom.ok, false);
  assert.equal(badZoom.value.zoomLevel, ZOOM.initial);
  assert.equal(badZoom.value.lastScrollTime, Number.NEGATIVE_INFINITY);
});

test('validateResizeDimensions accepts valid sizes and clamps oversized ones', () => {
  const valid = validateResizeDimensions(1280, 720);
  assert.equal(valid.ok, true);
  assert.deepEqual(valid.value, { width: 1280, height: 720 });
  assert.deepEqual(valid.issues, []);

  const clamped = validateResizeDimensions(2000, 100, { maxWidth: 1000, maxHeight: 800 });
  assert.equal(clamped.ok, false);
  assert.equal(clamped.value.width, 1000);
  assert.equal(clamped.value.height, 100);
  assert.equal(clamped.issues[0].field, 'width');
  assert.equal(clamped.issues[0].code, ERROR_CODES.INVALID_RESIZE);
});

test('validateResizeDimensions falls back to the configured canvas size', () => {
  const result = validateResizeDimensions(Number.NaN, -50);
  assert.equal(result.ok, false);
  assert.equal(result.value.width, CANVAS.width);
  assert.equal(result.value.height, CANVAS.height);
  assert.equal(result.issues.length, 2);
  assert.deepEqual(
    result.issues.map((issue) => issue.field),
    ['width', 'height'],
  );

  const custom = validateResizeDimensions('800', 0, {
    fallbackWidth: 640,
    fallbackHeight: 480,
  });
  assert.equal(custom.ok, false);
  assert.equal(custom.value.width, 640);
  assert.equal(custom.value.height, 480);

  const clampedMin = validateResizeDimensions(
    0.5,
    0.5,
    { minWidth: 10, minHeight: 10 },
  );
  assert.equal(clampedMin.ok, false);
  assert.equal(clampedMin.value.width, 10);
  assert.equal(clampedMin.value.height, 10);
});

test('validateSoundToggle normalises booleans, numbers and on/off strings', () => {
  const truthy = [true, 1, 'on', ' ON ', 'true', 'enable', 'enabled', '1'];
  for (const value of truthy) {
    const result = validateSoundToggle(value);
    assert.equal(result.ok, true, `expected ${String(value)} to enable sound`);
    assert.equal(result.value, true);
    assert.equal(result.available, true);
  }

  const falsy = [false, 0, 'off', ' OFF ', 'false', 'disable', 'mute', '0'];
  for (const value of falsy) {
    const result = validateSoundToggle(value);
    assert.equal(result.ok, true, `expected ${String(value)} to disable sound`);
    assert.equal(result.value, false);
  }
});

test('validateSoundToggle rejects invalid input and unavailable enabling', () => {
  const invalid = validateSoundToggle('maybe', { current: true });
  assert.equal(invalid.ok, false);
  assert.equal(invalid.value, true);
  assert.equal(invalid.issues[0].field, 'soundEnabled');
  assert.equal(invalid.issues[0].code, ERROR_CODES.INVALID_SOUND_TOGGLE);

  for (const value of [undefined, null, 2, 'loud', {}]) {
    const result = validateSoundToggle(value, { current: false });
    assert.equal(result.ok, false);
    assert.equal(result.value, false);
  }

  const unavailableOn = validateSoundToggle(true, { available: false, current: false });
  assert.equal(unavailableOn.ok, false);
  assert.equal(unavailableOn.value, false);
  assert.equal(unavailableOn.issues[0].code, ERROR_CODES.SOUND_UNAVAILABLE);

  const unavailableOff = validateSoundToggle(false, { available: false, current: true });
  assert.equal(unavailableOff.ok, true);
  assert.equal(unavailableOff.value, false);

  const booleanFlag = validateSoundToggle('on', false);
  assert.equal(booleanFlag.ok, false);
  assert.equal(booleanFlag.available, false);
});
