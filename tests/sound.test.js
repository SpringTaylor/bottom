import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  ERROR_CODES,
  SketchError,
  SoundOperationError,
  SoundUnavailableError,
} from '../src/errors.js';
import { createSoundGuard, safeInvoke } from '../src/sound.js';

function createCaptureLogger() {
  const warnings = [];
  return { warnings, logger: { warn: (message) => warnings.push(message) } };
}

test('safeInvoke captures return values and thrown errors', () => {
  const context = { value: 3 };
  const success = safeInvoke(function double(extra) {
    return this.value * extra;
  }, context, [4]);
  assert.equal(success.ok, true);
  assert.equal(success.value, 12);
  assert.equal(success.error, null);

  const seen = [];
  const failure = safeInvoke(
    () => {
      throw 'plain failure';
    },
    null,
    [],
    { onError: (error) => seen.push(error) },
  );
  assert.equal(failure.ok, false);
  assert.equal(failure.value, undefined);
  assert.ok(failure.error instanceof Error);
  assert.equal(failure.error.message, 'plain failure');
  assert.equal(seen.length, 1);

  const missing = safeInvoke(null);
  assert.equal(missing.ok, false);
  assert.ok(missing.error instanceof SketchError);
  assert.equal(missing.error.code, ERROR_CODES.VALIDATION_FAILED);

  const listenerError = safeInvoke(
    () => {
      throw new Error('original');
    },
    null,
    [],
    {
      onError() {
        throw new Error('listener broken');
      },
    },
  );
  assert.equal(listenerError.ok, false);
  assert.equal(listenerError.error.message, 'original');
});

test('createSoundGuard reports missing p5.sound once', () => {
  const { warnings, logger } = createCaptureLogger();
  const guard = createSoundGuard({}, { logger });

  assert.equal(guard.available, false);
  assert.equal(guard.enabled, true);
  assert.deepEqual(guard.errors, []);
  assert.equal(guard.reportAvailability(), false);
  assert.equal(guard.reportAvailability(), false);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /p5\.sound is not available/);

  let received = null;
  const loaded = guard.load('miss.mp3', null, (error) => {
    received = error;
  });
  assert.equal(loaded, null);
  assert.ok(received instanceof SoundUnavailableError);
  assert.equal(received.code, ERROR_CODES.SOUND_UNAVAILABLE);
  assert.equal(guard.errors.length, 1);
  assert.equal(guard.errors[0].code, ERROR_CODES.SOUND_UNAVAILABLE);
  assert.equal(guard.errors[0].filename, 'miss.mp3');
  assert.equal(guard.errors[0].message, 'p5.sound is not available');
});

test('createSoundGuard logs a failed load when no failure callback is given', () => {
  const { warnings, logger } = createCaptureLogger();
  const guard = createSoundGuard(null, { logger });
  guard.reportAvailability();

  assert.equal(guard.load(undefined), null);
  assert.equal(guard.errors.length, 1);
  assert.equal(guard.errors[0].filename, '<unknown>');
  assert.equal(warnings.length, 2);
  assert.match(warnings[1], /\[sound\] Failed to load "<unknown>": p5\.sound is not available/);
});

test('createSoundGuard wraps successful p5.sound calls', () => {
  const { warnings, logger } = createCaptureLogger();
  const calls = [];
  const target = {
    loadSound(filename, success, failure) {
      calls.push({ filename, hasSuccess: typeof success === 'function', hasFailure: typeof failure === 'function' });
      success({ name: filename });
      return { loaded: filename };
    },
  };

  const guard = createSoundGuard(target, { logger });
  assert.equal(guard.available, true);
  assert.equal(guard.reportAvailability(), true);
  assert.equal(warnings.length, 0);

  let received = null;
  const result = guard.load(
    'theme.mp3',
    (sound) => {
      received = sound;
    },
    () => {
      throw new Error('should not fail');
    },
  );
  assert.deepEqual(result, { loaded: 'theme.mp3' });
  assert.deepEqual(received, { name: 'theme.mp3' });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].filename, 'theme.mp3');
  assert.equal(calls[0].hasSuccess, true);
  assert.equal(calls[0].hasFailure, true);
  assert.equal(guard.errors.length, 0);
});

test('createSoundGuard captures failure callbacks with structured errors', () => {
  const { logger } = createCaptureLogger();
  const originalError = new Error('404 sound');
  let received = null;
  const target = {
    loadSound(filename, success, failure) {
      failure(originalError);
      return null;
    },
  };

  const guard = createSoundGuard(target, { logger });
  guard.load('missing.mp3', null, (error) => {
    received = error;
  });

  assert.equal(received, originalError);
  assert.equal(guard.errors.length, 1);
  assert.equal(guard.errors[0].code, ERROR_CODES.SOUND_OPERATION_FAILED);
  assert.equal(guard.errors[0].filename, 'missing.mp3');
  assert.match(guard.errors[0].message, /failed to load sound "missing\.mp3": 404 sound/);
});

test('createSoundGuard catches a throwing loadSound and notifies the failure callback', () => {
  const { warnings, logger } = createCaptureLogger();
  const reported = [];
  const target = {
    loadSound() {
      throw new Error('audio context unavailable');
    },
  };

  const guard = createSoundGuard(target, {
    logger,
    onError: (error, entry) => reported.push({ error, entry }),
  });

  let failureError = null;
  const result = guard.load('x.mp3', null, (error) => {
    failureError = error;
  });

  assert.equal(result, null);
  assert.ok(failureError instanceof SoundOperationError);
  assert.equal(failureError.code, ERROR_CODES.SOUND_OPERATION_FAILED);
  assert.match(failureError.message, /sound load threw: audio context unavailable/);
  assert.equal(guard.errors.length, 1);
  assert.equal(guard.errors[0].code, ERROR_CODES.SOUND_OPERATION_FAILED);
  assert.equal(reported.length, 1);
  assert.equal(reported[0].error, failureError);
  assert.equal(reported[0].entry, guard.errors[0]);
  assert.equal(warnings.length, 0);

  const { warnings: secondWarnings, logger: secondLogger } = createCaptureLogger();
  const noCallbackGuard = createSoundGuard(target, { logger: secondLogger });
  assert.equal(noCallbackGuard.load('y.mp3'), null);
  assert.equal(secondWarnings.length, 1);
  assert.match(secondWarnings[0], /\[sound\] Failed to load "y\.mp3": sound load threw: audio context unavailable/);
});

test('createSoundGuard contains exceptions thrown inside sound callbacks', () => {
  const { warnings, logger } = createCaptureLogger();
  const target = {
    loadSound(filename, success, failure) {
      if (filename === 'success.mp3') {
        success({ name: filename });
      } else {
        failure(new Error('load failed'));
      }
      return null;
    },
  };

  const guard = createSoundGuard(target, { logger });

  assert.doesNotThrow(() =>
    guard.load('success.mp3', () => {
      throw new Error('success handler broke');
    }),
  );
  assert.equal(guard.errors.length, 1);
  assert.equal(guard.errors[0].code, ERROR_CODES.SOUND_OPERATION_FAILED);
  assert.match(guard.errors[0].message, /sound success callback threw: success handler broke/);
  assert.match(warnings[0], /\[sound\] success callback threw: success handler broke/);

  assert.doesNotThrow(() =>
    guard.load('failure.mp3', null, () => {
      throw new Error('failure handler broke');
    }),
  );
  assert.equal(guard.errors.length, 3);
  assert.match(guard.errors[1].message, /failed to load sound "failure\.mp3": load failed/);
  assert.match(guard.errors[2].message, /sound failure callback threw: failure handler broke/);
  assert.match(warnings[1], /\[sound\] failure callback threw: failure handler broke/);
});

test('createSoundGuard toggles sound safely and validates requests', () => {
  const { logger } = createCaptureLogger();
  const calls = [];
  const target = {
    loadSound(filename) {
      calls.push(filename);
      return { filename };
    },
  };
  const guard = createSoundGuard(target, { logger });

  const off = guard.setEnabled('off');
  assert.equal(off.ok, true);
  assert.equal(off.enabled, false);
  assert.equal(guard.enabled, false);
  assert.equal(guard.load('skipped.mp3'), null);
  assert.deepEqual(calls, []);
  assert.equal(guard.errors.length, 0);

  const invalid = guard.setEnabled('maybe');
  assert.equal(invalid.ok, false);
  assert.equal(invalid.enabled, false);
  assert.equal(invalid.issues[0].code, ERROR_CODES.INVALID_SOUND_TOGGLE);
  assert.equal(guard.errors.length, 1);
  assert.equal(guard.errors[0].code, ERROR_CODES.INVALID_SOUND_TOGGLE);
  assert.equal(guard.errors[0].filename, '<sound>');

  const toggled = guard.toggle();
  assert.equal(toggled.ok, true);
  assert.equal(toggled.enabled, true);
  assert.equal(guard.enabled, true);
  assert.deepEqual(guard.load('played.mp3'), { filename: 'played.mp3' });
  assert.deepEqual(calls, ['played.mp3']);
});

test('createSoundGuard cannot enable sound when p5.sound is unavailable', () => {
  const { logger } = createCaptureLogger();
  const guard = createSoundGuard({}, { logger, enabled: false });

  assert.equal(guard.enabled, false);
  const result = guard.setEnabled(true);
  assert.equal(result.ok, false);
  assert.equal(result.enabled, false);
  assert.equal(result.issues[0].code, ERROR_CODES.SOUND_UNAVAILABLE);
  assert.equal(guard.enabled, false);
  assert.equal(guard.errors.length, 1);
  assert.equal(guard.errors[0].code, ERROR_CODES.SOUND_UNAVAILABLE);

  const off = guard.setEnabled(false);
  assert.equal(off.ok, true);
  assert.equal(off.enabled, false);
});
