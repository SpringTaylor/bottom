import { BACKGROUND_COLOR, BREATH, CANVAS, PARTICLE } from './config.js';
import { getImageSize, getSceneAsset } from './assets.js';

/**
 * Linear remap with clamping and NaN-safe defaults.
 * Unlike p5's `map` (which prints a warning and can overshoot), the input is
 * clamped inside `[inMin, inMax]` so pulsing values never escape their range.
 */
export function mapRange(value, inMin, inMax, outMin, outMax) {
  if (![value, inMin, inMax, outMin, outMax].every(Number.isFinite)) {
    return Number.isFinite(outMin) ? outMin : 0;
  }
  if (inMin === inMax) return outMin;

  const lowerIn = Math.min(inMin, inMax);
  const upperIn = Math.max(inMin, inMax);
  const clamped = Math.min(Math.max(value, lowerIn), upperIn);
  const t = (clamped - inMin) / (inMax - inMin);
  return outMin + t * (outMax - outMin);
}

/** Constant translucent alpha used for the floating b.png particle. */
export function computeParticleAlpha(millis) {
  const time = Number.isFinite(millis) ? millis : 0;
  return mapRange(
    Math.sin(time * PARTICLE.alphaFrequency),
    -1,
    1,
    PARTICLE.alpha,
    PARTICLE.alpha,
  );
}

/** Breathing scale applied to the floating b.png particle. */
export function computeParticleScale(millis) {
  const time = Number.isFinite(millis) ? millis : 0;
  return mapRange(
    Math.sin(time * PARTICLE.scaleFrequency),
    -1,
    1,
    PARTICLE.scaleMin,
    PARTICLE.scaleMax,
  );
}

/** Breathing alpha applied to the per-scene background image. */
export function computeBreathAlpha(millis) {
  const time = Number.isFinite(millis) ? millis : 0;
  return mapRange(
    Math.sin(time * BREATH.frequency),
    -1,
    1,
    BREATH.minAlpha,
    BREATH.maxAlpha,
  );
}
