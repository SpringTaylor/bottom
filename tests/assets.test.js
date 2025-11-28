import { test } from 'node:test';
import assert from 'node:assert/strict';

import { getAllAssetFilenames, SCENE_FILES } from '../src/config.js';
import {
  createEmptyAssets,
  getImageSize,
  getSceneAsset,
  getSceneCount,
  loadAssets,
  normalizeIndex,
} from '../src/assets.js';

function createLoader() {
  const requested = [];
  const loadImage = (filename) => {
    requested.push(filename);
    return { filename, width: 100, height: 50 };
  };
  return { requested, loadImage };
}

test('createEmptyAssets preallocates one null layer set per scene', () => {
  const assets = createEmptyAssets();
  assert.equal(assets.scenes.length, SCENE_FILES.length);
  for (const scene of assets.scenes) {
    assert.deepEqual(scene, {
      foreground: null,
      background: null,
      overlay: null,
      follow: null,
    });
  }
  assert.equal(assets.particle, null);
  assert.equal(assets.top, null);
  assert.equal(assets.bottom, null);
  assert.deepEqual(assets.errors, []);
});

test('loadAssets requests every image exactly once in scene order', () => {
  const { requested, loadImage } = createLoader();
  const assets = loadAssets(loadImage);

  assert.deepEqual(assets.errors, []);
  assert.deepEqual([...requested].sort(), [...getAllAssetFilenames()].sort());
  assert.equal(requested.length, new Set(requested).size);

  for (const scene of assets.scenes) {
    assert.ok(scene.foreground);
    assert.ok(scene.background);
    assert.ok(scene.overlay);
    assert.ok(scene.follow);
  }
  assert.ok(assets.particle);
  assert.ok(assets.top);
  assert.ok(assets.bottom);
});

test('a loader returning no image records an error and nulls only that layer', () => {
  const { loadImage } = createLoader();
  const assets = loadAssets((filename, success, failure) =>
    filename === '4.21.png' ? null : loadImage(filename, success, failure),
  );

  assert.equal(assets.errors.length, 1);
  assert.equal(assets.errors[0].filename, '4.21.png');
  assert.match(assets.errors[0].message, /no image/i);

  assert.equal(assets.scenes[1].background, null);
  assert.ok(assets.scenes[1].foreground);
  assert.ok(assets.scenes[0].background);
  assert.ok(assets.bottom);
});

test('a loader failure callback is captured once with its original message', () => {
  const { loadImage } = createLoader();
  const assets = loadAssets((filename, success, failure) => {
    if (filename === '4.3.png') {
      failure(new Error('404 not found'));
      return null;
    }
    return loadImage(filename, success, failure);
  });

  assert.equal(assets.errors.length, 1);
  assert.deepEqual(assets.errors[0], {
    filename: '4.3.png',
    id: 'scene3.foreground',
    role: 'foreground',
    code: 'ASSET_LOAD_FAILED',
    message: '404 not found',
  });
  assert.equal(assets.scenes[2].foreground, null);
  assert.ok(assets.scenes[2].background);
});

test('a throwing loader is caught and never breaks remaining loads', () => {
  const { loadImage } = createLoader();
  const assets = loadAssets((filename, success, failure) => {
    if (filename === '4.4z.png') throw new Error('decode failed');
    return loadImage(filename, success, failure);
  });

  assert.equal(assets.errors.length, 1);
  assert.equal(assets.errors[0].filename, '4.4z.png');
  assert.equal(assets.errors[0].message, 'decode failed');
  assert.equal(assets.scenes[3].overlay, null);
  assert.ok(assets.scenes[3].foreground);
  assert.ok(assets.top);
});

test('missing loadImage hook degrades gracefully', () => {
  const assets = loadAssets(null);

  assert.equal(assets.errors.length, 1);
  assert.equal(assets.errors[0].filename, '<loader>');
  for (const scene of assets.scenes) {
    assert.equal(scene.foreground, null);
  }
  assert.equal(assets.particle, null);
  assert.equal(assets.top, null);
  assert.equal(assets.bottom, null);
});

test('logger and onError options are notified about failures', () => {
  const warnings = [];
  const errors = [];
  const logger = { warn: (message) => warnings.push(message) };

  const assets = loadAssets(
    (filename) => (filename === 'b.png' ? null : { width: 10, height: 10 }),
    { logger },
  );
  assert.equal(assets.errors.length, 1);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /b\.png/);

  const assetsWithCallback = loadAssets(() => null, {
    onError: (filename, error) => errors.push([filename, error]),
  });
  assert.equal(errors.length, assetsWithCallback.errors.length);

  const failingWithCallback = loadAssets(
    (filename) => (filename === '4z.png' ? null : { width: 10, height: 10 }),
    { onError: (filename) => errors.push([filename, null]), logger },
  );
  assert.equal(failingWithCallback.errors.length, 1);
  assert.deepEqual(errors[errors.length - 1][0], '4z.png');
});

test('getSceneCount and normalizeIndex handle missing or invalid input', () => {
  assert.equal(getSceneCount(null), 0);
  assert.equal(getSceneCount({}), 0);
  assert.equal(getSceneCount({ scenes: [] }), 0);
  assert.equal(getSceneCount(createEmptyAssets()), 4);

  assert.equal(normalizeIndex(0, 4), 0);
  assert.equal(normalizeIndex(3, 4), 3);
  assert.equal(normalizeIndex(4, 4), 0);
  assert.equal(normalizeIndex(9, 4), 1);
  assert.equal(normalizeIndex(-1, 4), 3);
  assert.equal(normalizeIndex(-6, 4), 2);
  assert.equal(normalizeIndex(1.9, 4), 1);
  assert.equal(normalizeIndex(Number.NaN, 4), 0);
  assert.equal(normalizeIndex(2, 0), 0);
  assert.equal(normalizeIndex(2, Number.NaN), 0);
});

test('getSceneAsset wraps indexes and tolerates empty assets', () => {
  const assets = createEmptyAssets();
  const scene = assets.scenes[0];

  assert.equal(getSceneAsset(assets, 0), scene);
  assert.equal(getSceneAsset(assets, -1), assets.scenes[3]);
  assert.equal(getSceneAsset(assets, 4), scene);
  assert.equal(getSceneAsset(assets, -5), assets.scenes[3]);
  assert.equal(getSceneAsset(null, 0), null);
  assert.equal(getSceneAsset({ scenes: [] }, 0), null);
});

test('getImageSize clamps missing or invalid dimensions to zero', () => {
  assert.deepEqual(getImageSize({ width: 10, height: 20 }), {
    width: 10,
    height: 20,
  });
  assert.deepEqual(getImageSize(null), { width: 0, height: 0 });
  assert.deepEqual(getImageSize(undefined), { width: 0, height: 0 });
  assert.deepEqual(getImageSize({ width: -5, height: 8 }), {
    width: 0,
    height: 8,
  });
  assert.deepEqual(getImageSize({ width: 'wide', height: Number.NaN }), {
    width: 0,
    height: 0,
  });
});
