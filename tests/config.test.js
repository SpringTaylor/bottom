import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import {
  BACKGROUND_COLOR,
  BREATH,
  BOTTOM_IMAGE,
  CANVAS,
  PARTICLE,
  PARTICLE_IMAGE,
  SCENE_FILES,
  SCROLL_THROTTLE_MS,
  TOP_IMAGE,
  ZOOM,
  getAllAssetFilenames,
} from '../src/config.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

test('canvas configuration matches the original 1920x1080 stage', () => {
  assert.equal(CANVAS.width, 1920);
  assert.equal(CANVAS.height, 1080);
  assert.equal(BACKGROUND_COLOR, 255);
  assert.ok(Object.isFrozen(CANVAS));
});

test('scene file table keeps the four original scenes in order', () => {
  assert.equal(SCENE_FILES.length, 4);

  SCENE_FILES.forEach((scene, index) => {
    const number = index + 1;
    assert.ok(Object.isFrozen(scene));
    assert.equal(scene.foreground, `4.${number}.png`);
    assert.equal(scene.background, `4.${number}1.png`);
    assert.equal(scene.overlay, `4.${number}z.png`);
    assert.equal(scene.follow, `4.${number}s.png`);
  });

  assert.ok(Object.isFrozen(SCENE_FILES));
});

test('shared layer filenames and asset list are consistent and unique', () => {
  assert.equal(PARTICLE_IMAGE, 'b.png');
  assert.equal(TOP_IMAGE, '4z.png');
  assert.equal(BOTTOM_IMAGE, '4b.png');

  const files = getAllAssetFilenames();
  assert.equal(files.length, 19);
  assert.equal(new Set(files).size, files.length);
  assert.ok(files.includes(PARTICLE_IMAGE));
  assert.ok(files.includes(TOP_IMAGE));
  assert.ok(files.includes(BOTTOM_IMAGE));
  assert.ok(Object.isFrozen(files));
});

test('every configured asset exists in the repository', () => {
  const missing = getAllAssetFilenames().filter(
    (filename) => !existsSync(join(root, filename)),
  );
  assert.deepEqual(missing, []);
});

test('zoom, throttle and animation configuration is self-consistent', () => {
  assert.ok(ZOOM.initial > 0 && ZOOM.initial < ZOOM.max);
  assert.ok(ZOOM.step > 0 && ZOOM.step < ZOOM.max - ZOOM.initial);
  assert.equal(ZOOM.max, 2);
  assert.ok(Object.isFrozen(ZOOM));

  assert.equal(SCROLL_THROTTLE_MS, 100);

  assert.ok(PARTICLE.width > 0 && PARTICLE.height > 0);
  assert.ok(PARTICLE.minVelocity > 0);
  assert.ok(PARTICLE.minVelocity <= PARTICLE.maxVelocity);
  assert.ok(PARTICLE.scaleMin > 0 && PARTICLE.scaleMin <= PARTICLE.scaleMax);
  assert.ok(PARTICLE.alphaFrequency > 0 && PARTICLE.scaleFrequency > 0);
  assert.ok(Object.isFrozen(PARTICLE));

  assert.ok(BREATH.minAlpha >= 0 && BREATH.minAlpha <= BREATH.maxAlpha);
  assert.ok(BREATH.maxAlpha <= 255);
  assert.ok(BREATH.frequency > 0);
  assert.ok(Object.isFrozen(BREATH));
});
