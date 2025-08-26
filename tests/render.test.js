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
