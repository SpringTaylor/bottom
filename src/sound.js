import {
  ERROR_CODES,
  SketchError,
  SoundOperationError,
  SoundUnavailableError,
  ValidationError,
  getErrorMessage,
  toError,
} from './errors.js';
import { validateSoundToggle } from './validators.js';

/**
 * Call an arbitrary function while capturing thrown values as real `Error`
 * instances instead of letting them escape a callback boundary.
 *
 * @param {Function} fn
 * @param {any} [thisArg]
 * @param {any[]} [args]
 * @param {{ onError?: (error: Error) => void }} [options]
 * @returns {{ ok: boolean, value: any, error: Error|null }}
 */
export function safeInvoke(fn, thisArg = null, args = [], options = {}) {
  const settings = options && typeof options === 'object' ? options : {};

  if (typeof fn !== 'function') {
    const error = new SketchError('value is not callable', {
      code: ERROR_CODES.VALIDATION_FAILED,
    });
    return { ok: false, value: undefined, error };
  }

  try {
    return {
      ok: true,
      value: fn.apply(thisArg, Array.isArray(args) ? args : [args]),
      error: null,
    };
  } catch (thrown) {
    const error = toError(thrown);
    if (typeof settings.onError === 'function') {
      try {
        settings.onError(error);
      } catch {
        // Error listeners must never mask the original failure.
      }
    }
    return { ok: false, value: undefined, error };
  }
}

/**
 * Guarded access to the optional p5.sound addon.
 *
 * The sketch never depends on audio: when `loadSound` is missing or throws,
 * the guard reports availability, records a structured error and invokes the
 * failure callback (with a `SoundUnavailableError` / `SoundOperationError`)
 * instead of crashing the preload. Blank or non-string filenames are rejected
 * with a `ValidationError` before `loadSound` is ever called.
 *
 * @param {object} [target] global object exposing p5.sound's `loadSound`
 * @param {{
 *   logger?: { warn?: Function },
 *   onError?: (error: Error, record: { code: string, filename: string, message: string }) => void,
 *   enabled?: boolean,
 * }} [options]
 */
export function createSoundGuard(target = globalThis, options = {}) {
  const settings = options && typeof options === 'object' ? options : {};
  const logger = settings.logger === undefined ? console : settings.logger;
  const onError = typeof settings.onError === 'function' ? settings.onError : null;
  const rawLoadSound =
    target && typeof target.loadSound === 'function' ? target.loadSound : null;
  const available = Boolean(rawLoadSound);
  let enabled = settings.enabled === undefined ? true : Boolean(settings.enabled);
  let availabilityWarned = false;
  const errors = [];

  const warn = (message) => {
    if (!logger || typeof logger.warn !== 'function') return;
    try {
      logger.warn(message);
    } catch {
      // Logging failures must never interrupt audio handling.
    }
  };

  const warnUnavailable = () => {
    if (availabilityWarned) return;
    availabilityWarned = true;
    warn('[sound] p5.sound is not available; the sketch continues without audio.');
  };

  const record = (error, filename) => {
    const resolved = toError(error);
    const entry = Object.freeze({
      code:
        typeof resolved.code === 'string' && resolved.code.length > 0
          ? resolved.code
          : ERROR_CODES.SOUND_OPERATION_FAILED,
      filename:
        typeof filename === 'string' && filename.length > 0
          ? filename
          : '<unknown>',
      message: resolved.message,
    });
    errors.push(entry);
    if (onError) {
      try {
        onError(resolved, entry);
      } catch (callbackError) {
        warn(`[sound] onError callback threw: ${getErrorMessage(callbackError)}`);
      }
    }
    return entry;
  };

  const nameOf = (filename) => {
    if (typeof filename !== 'string') return '<unknown>';
    const trimmed = filename.trim();
    return trimmed.length > 0 ? trimmed : '<unknown>';
  };

  const notifyFailure = (failure, filename, error) => {
    record(error, filename);
    if (typeof failure === 'function') {
      const invoked = safeInvoke(failure, null, [error]);
      if (!invoked.ok) {
        const callbackError = new SoundOperationError(
          nameOf(filename),
          `sound failure callback threw: ${getErrorMessage(invoked.error)}`,
          { cause: invoked.error },
        );
        record(callbackError, filename);
        warn(`[sound] failure callback threw: ${getErrorMessage(invoked.error)}`);
      }
      return;
    }
    warn(`[sound] Failed to load "${nameOf(filename)}": ${getErrorMessage(error)}`);
  };

  const load = (filename, success, failure) => {
    const name = nameOf(filename);

    if (!available) {
      warnUnavailable();
      notifyFailure(failure, name, new SoundUnavailableError());
      return null;
    }

    if (!enabled) return null;

    if (name === '<unknown>') {
      const error = new ValidationError(
        'sound filename must be a non-empty string',
        { field: 'filename', value: filename },
      );
      notifyFailure(failure, name, error);
      return null;
    }

    // Wrap user callbacks so exceptions inside them stay inside the guard.
    const successWrapper =
      typeof success === 'function'
        ? (...args) => {
            const invoked = safeInvoke(success, null, args);
            if (!invoked.ok) {
              const error = new SoundOperationError(
                name,
                `sound success callback threw: ${getErrorMessage(invoked.error)}`,
                { cause: invoked.error },
              );
              record(error, name);
              warn(`[sound] success callback threw: ${getErrorMessage(invoked.error)}`);
            }
            return invoked.value;
          }
        : undefined;

    const failureWrapper =
      typeof failure === 'function'
        ? (error) => {
            const wrapped = new SoundOperationError(
              name,
              `failed to load sound "${name}": ${getErrorMessage(error, 'unknown error')}`,
              { cause: toError(error) },
            );
            record(wrapped, name);
            const invoked = safeInvoke(failure, null, [error]);
            if (!invoked.ok) {
              const callbackError = new SoundOperationError(
                name,
                `sound failure callback threw: ${getErrorMessage(invoked.error)}`,
                { cause: invoked.error },
              );
              record(callbackError, name);
              warn(
                `[sound] failure callback threw: ${getErrorMessage(invoked.error)}`,
              );
            }
          }
        : undefined;

    try {
      return rawLoadSound.call(target, name, successWrapper, failureWrapper);
    } catch (thrown) {
      const wrapped = new SoundOperationError(
        name,
        `sound load threw: ${getErrorMessage(thrown)}`,
        { cause: toError(thrown) },
      );
      notifyFailure(failure, name, wrapped);
      return null;
    }
  };

  const setEnabled = (value) => {
    const validation = validateSoundToggle(value, {
      available,
      current: enabled,
    });
    enabled = validation.value;

    if (!validation.ok) {
      for (const issue of validation.issues) {
        const error = new ValidationError(issue.message, {
          code: issue.code,
          field: issue.field,
          value: issue.value,
          issues: validation.issues,
        });
        record(error, '<sound>');
      }
    }

    return {
      ok: validation.ok,
      enabled: validation.value,
      available,
      issues: validation.issues,
    };
  };

  const toggle = () => setEnabled(!enabled);

  return {
    available,
    errors,
    reportAvailability() {
      if (!available) warnUnavailable();
      return available;
    },
    get enabled() {
      return enabled;
    },
    load,
    setEnabled,
    toggle,
  };
}
