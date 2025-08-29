import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createEmptyAssets } from '../src/assets.js';
import { BREATH, CANVAS, PARTICLE } from '../src/config.js';
import {
  computeBreathAlpha,
  computeParticleAlpha,
  computeParticleScale,
  createParticle,
  drawScene,
  getParticleBounds,
  mapRange,
  stepParticle,
} from '../src/render.js';

const img = (name, width, height) => ({ name, width, height });

function assertClose(actual, expected, epsilon = 1e-9) {
  assert.ok(
    Math.abs(actual - expected) <= epsilon,
    `expected ${actual} to be within ${epsilon} of ${expected}`,
  );
}

function roundNumbers(entries) {
  return entries.map((entry) =>
    entry.map((value) =>
      typeof value === 'number' ? Math.round(value * 1e6) / 1e6 : value,
    ),
  );
}

function createGraphics(overrides = {}) {
  const calls = [];
  const graphics = {
    width: CANVAS.width,
    height: CANVAS.height,
    mouseX: 100,
    mouseY: 200,
    millis: () => 0,
    background: (...args) => calls.push(['background', ...args]),
    image: (image, ...args) => calls.push(['image', image.name, ...args]),
    tint: (...args) => calls.push(['tint', ...args]),
    noTint: () => calls.push(['noTint']),
    ...overrides,
  };
  return { graphics, calls };
}

function createFullAssets() {
  const assets = createEmptyAssets();
  assets.scenes[0] = {
    foreground: img('fg', 1000, 500),
    background: img('bg', 500, 250),
    overlay: img('overlay', 1920, 1080),
    follow: img('follow', 300, 200),
  };
  assets.particle = img('particle', PARTICLE.width, PARTICLE.height);
  assets.bottom = img('bottom', 1920, 1080);
  assets.top = img('top', 1920, 1080);
  return assets;
}

test('mapRange scales, clamps and survives invalid input', () => {
  assertClose(mapRange(0, -1, 1, 100, 255), 177.5);
  assertClose(mapRange(-1, -1, 1, 100, 255), 100);
  assertClose(mapRange(1, -1, 1, 100, 255), 255);
  assert.equal(mapRange(2, -1, 1, 0, 10), 10);
  assert.equal(mapRange(-5, -1, 1, 0, 10), 0);
  assert.equal(mapRange(Number.NaN, -1, 1, 5, 10), 5);
  assert.equal(mapRange(0, 1, 1, 42, 99), 42);
});

test('pulsing helpers stay inside their configured ranges', () => {
  assert.equal(computeParticleAlpha(0), PARTICLE.alpha);
  assert.equal(computeParticleAlpha(12345), PARTICLE.alpha);
  assert.equal(computeParticleAlpha(Number.NaN), PARTICLE.alpha);

  assertClose(computeParticleScale(0), 1);
  for (const millis of [0, 250, 500, 1000, 2500, 9999]) {
    const scale = computeParticleScale(millis);
    assert.ok(scale >= PARTICLE.scaleMin - 1e-9);
    assert.ok(scale <= PARTICLE.scaleMax + 1e-9);
  }
  assert.equal(computeParticleScale(Number.NaN), computeParticleScale(0));

  assertClose(computeBreathAlpha(0), 177.5);
  for (const millis of [0, 300, 1200, 4000, 7777]) {
    const alpha = computeBreathAlpha(millis);
    assert.ok(alpha >= BREATH.minAlpha - 1e-9);
    assert.ok(alpha <= BREATH.maxAlpha + 1e-9);
  }
});

test('createParticle consumes the injected random source in order', () => {
  const sequence = [0.25, 0.5, 0.75, 0.5];
  let cursor = 0;
  const random = () => sequence[cursor++];

  const particle = createParticle(random, { width: 1920, height: 1080 });

  assert.equal(cursor, 4);
  assert.equal(particle.x, 480);
  assert.equal(particle.y, 540);
  assert.equal(particle.size, PARTICLE.baseScale);
  assertClose(particle.velocityX, 3.5);
  assertClose(particle.velocityY, 3);
});

test('createParticle tolerates a broken random source', () => {
  const particle = createParticle(() => Number.NaN, CANVAS);
  assert.deepEqual(particle, {
    x: 0,
    y: 0,
    size: PARTICLE.baseScale,
    velocityX: PARTICLE.minVelocity,
    velocityY: PARTICLE.minVelocity,
  });

  const fallback = createParticle(undefined, CANVAS);
  assert.ok(fallback.x >= 0 && fallback.x < CANVAS.width);
  assert.ok(fallback.y >= 0 && fallback.y < CANVAS.height);
  assert.ok(fallback.velocityX >= PARTICLE.minVelocity);
  assert.ok(fallback.velocityX <= PARTICLE.maxVelocity);
});

test('getParticleBounds reflects the original bounce window', () => {
  const bounds = getParticleBounds(CANVAS);
  assert.equal(bounds.minX, 720);
  assert.equal(bounds.maxX, 1200);
  assert.equal(bounds.minY, 496.5);
  assert.equal(bounds.maxY, 583.5);

  const tiny = getParticleBounds({ width: 500, height: 400 });
  assert.equal(tiny.minX, 250);
  assert.equal(tiny.maxX, 250);
  assert.equal(tiny.minY, 200);
  assert.equal(tiny.maxY, 200);

  assert.deepEqual(getParticleBounds(null), {
    minX: 0,
    maxX: 0,
    minY: 0,
    maxY: 0,
  });
});

test('stepParticle moves freely inside bounds', () => {
  const particle = { x: 1000, y: 500, velocityX: 3, velocityY: 2 };
  const result = stepParticle(particle, CANVAS);

  assert.equal(result, particle);
  assert.deepEqual(particle, { x: 1003, y: 502, velocityX: 3, velocityY: 2 });
});

test('stepParticle reflects velocity at each wall', () => {
  const right = { x: 1199, y: 500, velocityX: 3, velocityY: 0 };
  stepParticle(right, CANVAS);
  assert.equal(right.x, 1198);
  assert.equal(right.velocityX, -3);

  const left = { x: 721, y: 500, velocityX: -3, velocityY: 0 };
  stepParticle(left, CANVAS);
  assert.equal(left.x, 722);
  assert.equal(left.velocityX, 3);

  const top = { x: 1000, y: 495.5, velocityX: 0, velocityY: -2 };
  stepParticle(top, CANVAS);
  assert.equal(top.y, 499.5);
  assert.equal(top.velocityY, 2);

  const bottom = { x: 1000, y: 583, velocityX: 0, velocityY: 2 };
  stepParticle(bottom, CANVAS);
  assert.equal(bottom.y, 582);
  assert.equal(bottom.velocityY, -2);
});

test('stepParticle recovers particles spawned outside the bounds', () => {
  const particle = { x: 100, y: 500, velocityX: 3, velocityY: 0 };
  stepParticle(particle, CANVAS);
  assert.ok(particle.x >= 720 && particle.x <= 1200);
  assert.equal(Math.abs(particle.velocityX), 3);

  for (let frame = 0; frame < 50; frame += 1) {
    stepParticle(particle, CANVAS);
    assert.ok(particle.x >= 720 && particle.x <= 1200);
  }
});

test('stepParticle stays stable when the canvas is smaller than the particle', () => {
  const canvas = { width: 500, height: 400 };
  const particle = { x: 0, y: 0, velocityX: 3, velocityY: 3 };

  stepParticle(particle, canvas);
  assert.equal(particle.x, 250);
  assert.equal(particle.y, 200);

  for (let frame = 0; frame < 10; frame += 1) {
    stepParticle(particle, canvas);
    assert.equal(particle.x, 250);
    assert.equal(particle.y, 200);
  }
});

test('stepParticle ignores null or non-finite particles', () => {
  assert.equal(stepParticle(null, CANVAS), null);

  const broken = { x: Number.NaN, y: 10, velocityX: 1, velocityY: 1 };
  assert.equal(stepParticle(broken, CANVAS), broken);
  assert.ok(Number.isNaN(broken.x));

  const missingVelocity = { x: 1000, y: 500 };
  stepParticle(missingVelocity, CANVAS);
  assert.deepEqual(missingVelocity, {
    x: 1000,
    y: 500,
    velocityX: 0,
    velocityY: 0,
  });
});

test('drawScene renders every layer in the original order', () => {
  const { graphics, calls } = createGraphics();
  const particle = { x: 1000, y: 500, velocityX: 3, velocityY: 2 };
  const frame = {
    assets: createFullAssets(),
    index: 0,
    zoomLevel: 0.2,
    particle,
  };

  drawScene(graphics, frame);

  assert.deepEqual(roundNumbers(calls), [
    ['background', 255],
    ['image', 'bottom', 960, 540, 1920, 1080],
    ['tint', 255, 200],
    ['image', 'particle', 1003, 502, 1440, 993],
    ['noTint'],
    ['tint', 255, 177.5],
    ['image', 'bg', 960, 540, 100, 50],
    ['noTint'],
    ['image', 'fg', 960, 540, 200, 100],
    ['image', 'overlay', 960, 540, 1920, 1080],
    ['image', 'follow', 100, 200, 300, 200],
    ['image', 'top', 960, 540, 1920, 1080],
  ]);
  assert.deepEqual(particle, { x: 1003, y: 502, velocityX: 3, velocityY: 2 });
});

test('drawScene skips missing optional layers without throwing', () => {
  const assets = createFullAssets();
  assets.scenes[0] = {
    foreground: img('fg', 1000, 500),
    background: null,
    overlay: null,
    follow: null,
  };
  assets.particle = null;
  assets.bottom = null;

  const { graphics, calls } = createGraphics();
  drawScene(graphics, { assets, index: 0, zoomLevel: 0.2, particle: null });

  assert.deepEqual(roundNumbers(calls), [
    ['background', 255],
    ['image', 'fg', 960, 540, 200, 100],
    ['image', 'top', 960, 540, 1920, 1080],
  ]);
});

test('drawScene renders only the frame background when the scene is missing', () => {
  const assets = createFullAssets();
  assets.scenes[0].foreground = null;

  const { graphics, calls } = createGraphics();
  drawScene(graphics, { assets, index: 0, zoomLevel: 0.2, particle: null });

  assert.deepEqual(calls, [
    ['background', 255],
    ['image', 'bottom', 960, 540, 1920, 1080],
    ['image', 'top', 960, 540, 1920, 1080],
  ]);
});

test('drawScene tolerates null frames, bad indexes and bad zoom values', () => {
  const { graphics, calls } = createGraphics();

  assert.doesNotThrow(() => drawScene(null, { assets: createFullAssets() }));
  assert.doesNotThrow(() => drawScene(graphics, null));
  assert.doesNotThrow(() =>
    drawScene(graphics, { assets: null, index: 99, zoomLevel: Number.NaN }),
  );
  assert.doesNotThrow(() =>
    drawScene(graphics, {
      assets: createFullAssets(),
      index: 99,
      zoomLevel: 0,
      particle: null,
    }),
  );

  // index 99 wraps to scene 1, which has no images -> only frame layers drawn.
  const fullFrameCalls = roundNumbers(calls).filter(
    ([kind, name]) => kind === 'image' && (name === 'bottom' || name === 'top'),
  );
  assert.equal(fullFrameCalls.length, 2);
});

test('drawScene draws follow layer at the mouse position and clamps zero-size images', () => {
  const assets = createFullAssets();
  assets.top = img('top', 0, 0);

  const { graphics, calls } = createGraphics({
    mouseX: Number.NaN,
    mouseY: 250,
  });
  drawScene(graphics, { assets, index: 0, zoomLevel: 1, particle: null });

  const followCall = calls.find(
    ([kind, name]) => kind === 'image' && name === 'follow',
  );
  assert.deepEqual(followCall, ['image', 'follow', 960, 250, 300, 200]);

  const topCall = calls.find(([kind, name]) => kind === 'image' && name === 'top');
  assert.equal(topCall, undefined);
});

test('drawScene works with a minimal graphics object', () => {
  const calls = [];
  const graphics = {
    width: 1920,
    height: 1080,
    image: (image, ...args) => calls.push(['image', image.name, ...args]),
  };

  assert.doesNotThrow(() =>
    drawScene(graphics, {
      assets: createFullAssets(),
      index: 0,
      zoomLevel: 0.2,
      particle: null,
    }),
  );
  assert.equal(calls[0][1], 'bottom');
});
