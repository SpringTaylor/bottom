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
