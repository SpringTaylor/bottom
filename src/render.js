import { BACKGROUND_COLOR, BREATH, CANVAS, PARTICLE } from './config.js';
import { getImageSize, getSceneAsset, getSceneCount } from './assets.js';
import { ANIMATION_STATES, normalizeFrameIndex } from './animation.js';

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

/**
 * Spawn the floating particle. `random` must return a unit value in `[0, 1)`
 * (p5's `random()` in the browser, `Math.random` in tests).
 */
export function createParticle(random = Math.random, canvas = CANVAS) {
  const next = typeof random === 'function' ? random : Math.random;
  const unit = () => {
    const value = Number(next());
    return Number.isFinite(value) ? Math.min(Math.max(value, 0), 1) : 0;
  };

  const velocity = () =>
    PARTICLE.minVelocity +
    unit() * (PARTICLE.maxVelocity - PARTICLE.minVelocity);

  return {
    x: unit() * canvas.width,
    y: unit() * canvas.height,
    size: PARTICLE.baseScale,
    velocityX: velocity(),
    velocityY: velocity(),
  };
}

/**
 * Allowed center-position bounds for the particle. When the particle is larger
 * than the canvas the half extents are clamped so `min <= max` still holds.
 */
export function getParticleBounds(canvas = CANVAS) {
  const width = Number.isFinite(canvas?.width) ? canvas.width : 0;
  const height = Number.isFinite(canvas?.height) ? canvas.height : 0;
  const halfWidth = Math.min(PARTICLE.width / 2, width / 2);
  const halfHeight = Math.min(PARTICLE.height / 2, height / 2);

  return {
    minX: halfWidth,
    maxX: width - halfWidth,
    minY: halfHeight,
    maxY: height - halfHeight,
  };
}

function bounceAxis(position, velocity, min, max) {
  const next = position + velocity;
  const lower = Math.min(min, max);
  const upper = Math.max(min, max);

  let reflected = next;
  let nextVelocity = velocity;

  if (next < lower) {
    reflected = lower + (lower - next);
    nextVelocity = Math.abs(velocity);
  } else if (next > upper) {
    reflected = upper - (next - upper);
    nextVelocity = -Math.abs(velocity);
  }

  // Degenerate bounds (particle larger than the canvas) and huge overshoots
  // are clamped back into the valid range.
  return {
    position: Math.min(Math.max(reflected, lower), upper),
    velocity: nextVelocity,
  };
}

/**
 * Advance the particle by one frame, bouncing off the current particle bounds.
 * Mutates and returns `particle`; invalid input is returned untouched.
 */
export function stepParticle(particle, canvas = CANVAS) {
  if (!particle || !Number.isFinite(particle.x) || !Number.isFinite(particle.y)) {
    return particle;
  }

  const bounds = getParticleBounds(canvas);
  const velocityX = Number.isFinite(particle.velocityX) ? particle.velocityX : 0;
  const velocityY = Number.isFinite(particle.velocityY) ? particle.velocityY : 0;

  const x = bounceAxis(particle.x, velocityX, bounds.minX, bounds.maxX);
  const y = bounceAxis(particle.y, velocityY, bounds.minY, bounds.maxY);

  particle.x = x.position;
  particle.velocityX = x.velocity;
  particle.y = y.position;
  particle.velocityY = y.velocity;

  return particle;
}

/**
 * Clamp an existing particle back into the current particle bounds without
 * advancing it. Used after a window resize so the particle cannot sit outside
 * the new canvas while the animation is paused.
 */
export function clampParticle(particle, canvas = CANVAS) {
  if (!particle || !Number.isFinite(particle.x) || !Number.isFinite(particle.y)) {
    return particle;
  }

  const bounds = getParticleBounds(canvas);
  particle.x = Math.min(Math.max(particle.x, bounds.minX), bounds.maxX);
  particle.y = Math.min(Math.max(particle.y, bounds.minY), bounds.maxY);
  return particle;
}

function drawSizedImage(graphics, image, x, y, width, height) {
  if (!image || typeof graphics.image !== 'function') return false;

  const size = getImageSize(image);
  const drawWidth = Number.isFinite(width) ? width : size.width;
  const drawHeight = Number.isFinite(height) ? height : size.height;

  if (!Number.isFinite(drawWidth) || !Number.isFinite(drawHeight)) return false;
  if (drawWidth <= 0 || drawHeight <= 0) return false;

  graphics.image(image, x, y, drawWidth, drawHeight);
  return true;
}

function safeCoordinate(value, min, max, fallback) {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(Math.max(value, min), max);
}

/**
 * Render one frame of the sketch through a minimal p5-compatible `graphics`
 * adapter (see `createGraphicsAdapter` in main.js). The frame object carries
 * `{ assets, index, zoomLevel, particle }` and optionally an `animation`
 * state; the particle only advances while that animation is `playing`
 * (frames without an `animation` field are treated as playing).
 */
export function drawScene(graphics, frame) {
  if (!graphics || typeof graphics !== 'object' || !frame || typeof frame !== 'object') {
    return;
  }

  const width =
    Number.isFinite(graphics.width) && graphics.width > 0 ? graphics.width : 0;
  const height =
    Number.isFinite(graphics.height) && graphics.height > 0 ? graphics.height : 0;
  const centerX = width / 2;
  const centerY = height / 2;
  const rawMillis = typeof graphics.millis === 'function' ? graphics.millis() : 0;
  const millis = Number.isFinite(rawMillis) ? rawMillis : 0;
  const assets = frame.assets && typeof frame.assets === 'object' ? frame.assets : {};
  const canvas = { width, height };
  const status =
    frame.animation && typeof frame.animation === 'object'
      ? frame.animation.status
      : ANIMATION_STATES.PLAYING;
  const animationRunning = status === ANIMATION_STATES.PLAYING;

  // 1. Reset the frame.
  if (typeof graphics.background === 'function') {
    graphics.background(BACKGROUND_COLOR);
  }

  // 2. Bottom background image (4b.png), stretched over the whole canvas.
  drawSizedImage(graphics, assets.bottom, centerX, centerY, width, height);

  // 3. Floating particle (b.png).
  const particle = frame.particle;
  if (particle && typeof particle === 'object') {
    if (animationRunning) stepParticle(particle, canvas);
    if (assets.particle) {
      const scale = computeParticleScale(millis);
      const alpha = computeParticleAlpha(millis);
      if (typeof graphics.tint === 'function') graphics.tint(255, alpha);
      drawSizedImage(
        graphics,
        assets.particle,
        particle.x,
        particle.y,
        PARTICLE.width * scale,
        PARTICLE.height * scale,
      );
      if (typeof graphics.noTint === 'function') graphics.noTint();
    }
  }

  // 4. Current scene layers.
  const zoomLevel =
    Number.isFinite(frame.zoomLevel) && frame.zoomLevel > 0 ? frame.zoomLevel : 0;
  const sceneIndex = normalizeFrameIndex(frame.index, getSceneCount(assets));
  const scene = getSceneAsset(assets, sceneIndex);
  if (scene && scene.foreground && zoomLevel > 0) {
    const foregroundSize = getImageSize(scene.foreground);
    const hasForegroundSize =
      foregroundSize.width > 0 && foregroundSize.height > 0;

    if (hasForegroundSize) {
      // 4a. Per-scene background with breathing alpha.
      if (scene.background) {
        const backgroundSize = getImageSize(scene.background);
        const alpha = computeBreathAlpha(millis);
        if (typeof graphics.tint === 'function') graphics.tint(255, alpha);
        drawSizedImage(
          graphics,
          scene.background,
          centerX,
          centerY,
          backgroundSize.width * zoomLevel,
          backgroundSize.height * zoomLevel,
        );
        if (typeof graphics.noTint === 'function') graphics.noTint();
      }

      // 4b. Foreground, scaled by the current zoom level.
      drawSizedImage(
        graphics,
        scene.foreground,
        centerX,
        centerY,
        foregroundSize.width * zoomLevel,
        foregroundSize.height * zoomLevel,
      );

      // 4c. Static overlay (z.png) at native size.
      if (scene.overlay) {
        drawSizedImage(graphics, scene.overlay, centerX, centerY);
      }

      // 4d. Mouse-following layer (s.png) at native size. Pointer coordinates
      // are clamped to the canvas so an off-canvas cursor cannot park the
      // layer outside the visible frame.
      if (scene.follow) {
        const mouseX = Number.isFinite(graphics.mouseX) ? graphics.mouseX : centerX;
        const mouseY = Number.isFinite(graphics.mouseY) ? graphics.mouseY : centerY;
        drawSizedImage(graphics, scene.follow, mouseX, mouseY);
      }
    }
  }

  // 5. Top overlay (4z.png) at native size.
  drawSizedImage(graphics, assets.top, centerX, centerY);
}
