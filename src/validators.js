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

