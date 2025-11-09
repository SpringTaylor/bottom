/**
 * Error types and helpers shared by the sketch modules.
 *
 * Errors carry a stable `code` so callers (and tests) can distinguish invalid
 * manifests from missing/corrupted images or an unavailable p5.sound addon
 * without parsing free-form messages.
 */

export const ERROR_CODES = Object.freeze({
  MANIFEST_INVALID: 'ASSET_MANIFEST_INVALID',
  LOADER_MISSING: 'ASSET_LOADER_MISSING',
  ASSET_LOAD_FAILED: 'ASSET_LOAD_FAILED',
  ASSET_CORRUPTED: 'ASSET_CORRUPTED',
  FALLBACK_FAILED: 'ASSET_FALLBACK_FAILED',
  SOUND_UNAVAILABLE: 'SOUND_UNAVAILABLE',
  SOUND_OPERATION_FAILED: 'SOUND_OPERATION_FAILED',
  INVALID_FRAME_INDEX: 'FRAME_INDEX_INVALID',
  INVALID_PLAYBACK_STATE: 'PLAYBACK_STATE_INVALID',
  INVALID_RESIZE: 'RESIZE_DIMENSIONS_INVALID',
  INVALID_SOUND_TOGGLE: 'SOUND_TOGGLE_INVALID',
  VALIDATION_FAILED: 'VALIDATION_FAILED',
  P5_UNAVAILABLE: 'P5_UNAVAILABLE',
});

/** Base class for every domain error raised by this sketch. */
export class SketchError extends Error {
  constructor(message, options = {}) {
    const text =
      typeof message === 'string' && message.trim().length > 0
        ? message
        : 'Unknown sketch error';
    const settings = options && typeof options === 'object' ? options : {};
    super(text, settings.cause !== undefined ? { cause: settings.cause } : undefined);
    this.name = 'SketchError';
    this.code =
      typeof settings.code === 'string' && settings.code.length > 0
        ? settings.code
        : 'SKETCH_ERROR';
    if (settings.details && typeof settings.details === 'object') {
      this.details = settings.details;
    }
  }
}

/** Raised when an entry in the frame-asset manifest is invalid. */
export class AssetManifestError extends SketchError {
  constructor(message, options = {}) {
    super(message, { ...options, code: ERROR_CODES.MANIFEST_INVALID });
    this.name = 'AssetManifestError';
  }
}

/** Raised when a single image cannot be loaded or decoded. */
export class AssetLoadError extends SketchError {
  constructor(filename, message, options = {}) {
    const name =
      typeof filename === 'string' && filename.length > 0 ? filename : '<unknown>';
    const text =
      typeof message === 'string' && message.trim().length > 0
        ? message
        : `Failed to load "${name}"`;
    super(text, { ...options, code: ERROR_CODES.ASSET_LOAD_FAILED });
    this.name = 'AssetLoadError';
    this.filename = name;
  }
}

/** Raised when optional audio is requested without p5.sound loaded. */
export class SoundUnavailableError extends SketchError {
  constructor(message, options = {}) {
    super(
      typeof message === 'string' && message.trim().length > 0
        ? message
        : 'p5.sound is not available',
      { ...options, code: ERROR_CODES.SOUND_UNAVAILABLE },
    );
    this.name = 'SoundUnavailableError';
  }
}

/** Raised when an individual p5.sound call fails or throws. */
export class SoundOperationError extends SketchError {
  constructor(filename, message, options = {}) {
    const name =
      typeof filename === 'string' && filename.length > 0 ? filename : '<unknown>';
    const text =
      typeof message === 'string' && message.trim().length > 0
        ? message
        : `Sound operation failed for "${name}"`;
    super(text, { ...options, code: ERROR_CODES.SOUND_OPERATION_FAILED });
    this.name = 'SoundOperationError';
    this.filename = name;
  }
}

/**
 * Raised when a validator rejects user-supplied or runtime input. The
 * offending `field`, raw `value` and structured `issues` are attached so
 * callers can report them without parsing the message.
 */
export class ValidationError extends SketchError {
  constructor(message, options = {}) {
    const settings = options && typeof options === 'object' ? options : {};
    const issues = Array.isArray(settings.issues)
      ? Object.freeze([...settings.issues])
      : Object.freeze([]);
    const field =
      typeof settings.field === 'string' && settings.field.length > 0
        ? settings.field
        : null;
    super(message, {
      ...settings,
      code: settings.code || ERROR_CODES.VALIDATION_FAILED,
      details: {
        ...(settings.details && typeof settings.details === 'object' ? settings.details : {}),
        field,
        value: settings.value,
        issues,
      },
    });
    this.name = 'ValidationError';
    this.field = field;
    this.value = settings.value;
    this.issues = issues;
  }
}

/**
 * Coerce any thrown value into a real `Error` instance. p5 sometimes rejects
 * with an event object or a plain string, which loses stack/message context.
 */
export function toError(value, fallbackMessage = 'Unknown error') {
  if (value instanceof Error) return value;
  if (typeof value === 'string' && value.trim().length > 0) {
    return new Error(value);
  }
  if (
    value &&
    typeof value === 'object' &&
    typeof value.message === 'string' &&
    value.message.trim().length > 0
  ) {
    return new Error(value.message);
  }
  return new Error(fallbackMessage);
}

/** Extract a printable message from any thrown value. */
export function getErrorMessage(value, fallbackMessage = 'Unknown error') {
  return toError(value, fallbackMessage).message;
}

/** Render an error as `[CODE] message` when it carries a code. */
export function formatError(error) {
  const resolved = toError(error);
  const code =
    typeof resolved.code === 'string' && resolved.code.length > 0
      ? resolved.code
      : null;
  return code ? `[${code}] ${resolved.message}` : resolved.message;
}

/**
 * Build a small error reporter that records every reported failure as a
 * frozen `{ code, message, formatted, context, error }` entry and optionally
 * forwards it to a logger. Logging and listener failures are swallowed so
 * reporting itself can never crash the sketch.
 *
 * @param {{
 *   logger?: { warn?: Function },
 *   prefix?: string,
 *   silent?: boolean,
 *   onError?: (error: Error, record: object) => void,
 * }} [options]
 */
export function createErrorReporter(options = {}) {
  const settings = options && typeof options === 'object' ? options : {};
  const logger = settings.logger === undefined ? console : settings.logger;
  const prefix =
    typeof settings.prefix === 'string' && settings.prefix.length > 0
      ? settings.prefix
      : 'sketch';
  const onError = typeof settings.onError === 'function' ? settings.onError : null;
  const records = [];

  const warn = (message) => {
    if (settings.silent === true) return;
    if (!logger || typeof logger.warn !== 'function') return;
    try {
      logger.warn(message);
    } catch {
      // A broken logger must never interrupt sketch error handling.
    }
  };

  const report = (value, context = '') => {
    const resolved = toError(value);
    const code =
      typeof resolved.code === 'string' && resolved.code.length > 0
        ? resolved.code
        : 'SKETCH_ERROR';
    const safeContext = typeof context === 'string' ? context.trim() : '';
    const record = Object.freeze({
      code,
      message: resolved.message,
      formatted: formatError(resolved),
      context: safeContext,
      error: resolved,
    });
    records.push(record);

    if (onError) {
      try {
        onError(resolved, record);
      } catch (callbackError) {
        warn(
          `[${prefix}] onError callback threw: ${getErrorMessage(callbackError)}`,
        );
      }
    }

    if (safeContext.length > 0) {
      warn(`[${prefix}] ${safeContext}: ${record.formatted}`);
    } else {
      warn(`[${prefix}] ${record.formatted}`);
    }

    return record;
  };

  report.records = records;
  report.warn = warn;
  return report;
}
