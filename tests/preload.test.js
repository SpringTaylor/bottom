import { test } from 'node:test';
import assert from 'node:assert/strict';

import { ANIMATION_STATES } from '../src/animation.js';
import { createEmptyAssets } from '../src/assets.js';
import { CANVAS, ZOOM } from '../src/config.js';
import { ERROR_CODES } from '../src/errors.js';
import { installSketch } from '../src/main.js';
import {
  createBrokenLogger,
  createCaptureLogger,
  createKeyEvent,
  createMockImage,
  createMockP5,
  createWheelEvent,
  silentLogger,
} from './setup.js';

test('preload loads every layer, warns once about missing p5.sound and stays idle', () => {
  const capture = createCaptureLogger();
  const target = createMockP5();
  const runtime = installSketch(target, { logger: capture.logger });

  target.preload();

  assert.deepEqual(runtime.assets.errors, []);
  assert.deepEqual(runtime.assets.fallbacks, []);
  assert.equal(runtime.sound.available, false);
  assert.equal(runtime.animation.status, ANIMATION_STATES.IDLE);
  for (const scene of runtime.assets.scenes) {
    assert.ok(scene.foreground);
    assert.ok(scene.background);
    assert.ok(scene.overlay);
    assert.ok(scene.follow);
  }
  assert.ok(runtime.assets.particle);
  assert.ok(runtime.assets.top);
  assert.ok(runtime.assets.bottom);
  assert.equal(capture.warnings.length, 1);
  assert.match(capture.warnings[0], /p5\.sound is not available/);
});
test('failed preloads record errors, install placeholders and park the animation', () => {
  const capture = createCaptureLogger();
  const target = createMockP5({
    onLoadImage(filename) {
      if (filename === '4.1.png') throw new Error('404 not found');
      if (filename === '4.21.png') return { name: filename, width: 0, height: 0 };
      return undefined;
    },
  });
  const runtime = installSketch(target, { logger: capture.logger });

  target.preload();

  assert.deepEqual(
    runtime.assets.errors.map((entry) => entry.filename),
    ['4.1.png', '4.21.png'],
  );
  assert.equal(runtime.assets.errors[0].id, 'scene1.foreground');
  assert.equal(runtime.assets.errors[0].code, ERROR_CODES.ASSET_LOAD_FAILED);
  assert.equal(runtime.assets.errors[0].message, '404 not found');
  assert.equal(runtime.assets.errors[1].id, 'scene2.background');
  assert.equal(runtime.assets.errors[1].code, ERROR_CODES.ASSET_CORRUPTED);

  const placeholder = runtime.assets.scenes[0].foreground;
  assert.equal(placeholder.fallback, true);
  assert.equal(placeholder.filename, '4.1.png');
  assert.equal(placeholder.width, 0);
  assert.equal(placeholder.height, 0);
  assert.equal(placeholder.reason, '404 not found');
  assert.equal(runtime.assets.scenes[1].background.fallback, true);

  assert.deepEqual(
    runtime.assets.fallbacks.map((entry) => [entry.id, entry.filename, entry.required]),
    [
      ['scene1.foreground', '4.1.png', true],
      ['scene2.background', '4.21.png', false],
    ],
  );

  assert.equal(runtime.animation.status, ANIMATION_STATES.MISSING_ASSET);
  assert.deepEqual([...runtime.animation.missing], ['4.1.png']);

  assert.ok(runtime.assets.scenes[0].background);
  assert.ok(runtime.assets.scenes[1].foreground);
  assert.ok(runtime.assets.particle);
  assert.ok(runtime.assets.top);
  assert.ok(runtime.assets.bottom);

  const warnings = capture.warnings;
  assert.ok(warnings.some((message) => /2 image\(s\) failed to load/.test(message)));
  assert.ok(
    warnings.some((message) => /Required assets missing: 4\.1\.png/.test(message)),
  );

  target.setup();
  const beforeDraw = target.calls.length;
  assert.doesNotThrow(() => target.draw());
  const drawnImages = target.calls
    .slice(beforeDraw)
    .filter(([name]) => name === 'image')
    .map(([, imageName]) => imageName);
  assert.ok(!drawnImages.includes('4.1.png'));
  assert.ok(drawnImages.includes('4.2.png'));
});

test('a failure callback arriving after the loader returned swaps the layer for a placeholder', () => {
  const announced = [];
  const target = createMockP5({
    onLoadImage(filename, success, failure) {
      if (filename === '4.3.png') {
        announced.push(failure);
        return createMockImage(filename);
      }
      return undefined;
    },
  });
  const runtime = installSketch(target, { logger: silentLogger });

  target.preload();
  assert.equal(announced.length, 1);
  assert.equal(runtime.assets.errors.length, 0);
  assert.equal(runtime.assets.scenes[2].foreground.name, '4.3.png');

  announced[0](new Error('connection reset'));
  announced[0](new Error('connection reset again'));

  assert.equal(runtime.assets.errors.length, 1);
  assert.equal(runtime.assets.errors[0].filename, '4.3.png');
  assert.equal(runtime.assets.errors[0].id, 'scene3.foreground');
  assert.equal(runtime.assets.errors[0].message, 'connection reset');
  assert.equal(runtime.assets.fallbacks.length, 1);
  assert.equal(runtime.assets.scenes[2].foreground.fallback, true);
  assert.equal(runtime.assets.scenes[2].foreground.reason, 'connection reset');
  assert.ok(runtime.assets.scenes[3].foreground);
});
test('preload without a p5 loader falls back cleanly for every layer', () => {
  const target = createMockP5();
  delete target.loadImage;
  const runtime = installSketch(target, { logger: silentLogger });

  assert.doesNotThrow(() => target.preload());

  assert.ok(runtime.assets.errors.length > 0);
  assert.equal(runtime.assets.errors.length, runtime.assets.fallbacks.length);
  assert.equal(runtime.assets.errors[0].filename, '4.1.png');
  assert.equal(runtime.assets.errors[0].code, ERROR_CODES.ASSET_LOAD_FAILED);
  assert.match(runtime.assets.errors[0].message, /loadImage is not available/);
  assert.equal(runtime.animation.status, ANIMATION_STATES.MISSING_ASSET);
  assert.ok(runtime.animation.missing.includes('4.1.png'));
});

test('a throwing logger during preload is reported instead of aborting the hook', () => {
  const broken = createBrokenLogger();
  const target = createMockP5({
    onLoadImage(filename) {
      if (filename === 'b.png') throw new Error('particle missing');
      return undefined;
    },
  });
  const runtime = installSketch(target, { logger: broken.logger });

  assert.doesNotThrow(() => target.preload());
  assert.ok(broken.calls > 0);
  assert.equal(runtime.errors.length, 1);
  assert.equal(runtime.errors[0].context, 'preload');
  assert.equal(runtime.errors[0].message, 'particle missing');
  assert.equal(runtime.assets.scenes[0].foreground, null);
});

test('a throwing createCanvas is reported through the setup boundary', () => {
  const target = createMockP5();
  const runtime = installSketch(target, { logger: silentLogger });
  target.preload();
  target.createCanvas = () => {
    throw new Error('webgl unavailable');
  };

  assert.doesNotThrow(() => target.setup());
  assert.equal(runtime.errors.length, 1);
  assert.equal(runtime.errors[0].context, 'setup');
  assert.equal(runtime.errors[0].message, 'webgl unavailable');
  assert.equal(runtime.particle, null);
  assert.doesNotThrow(() => target.draw());
});

test('draw contains rendering errors and reports each unique failure once', () => {
  const target = createMockP5();
  const runtime = installSketch(target, { logger: silentLogger });
  target.preload();
  target.setup();

  const healthyBackground = target.background;
  target.background = () => {
    throw new Error('canvas context lost');
  };

  assert.doesNotThrow(() => target.draw());
  assert.doesNotThrow(() => target.draw());
  assert.equal(runtime.errors.length, 1);
  assert.equal(runtime.errors[0].context, 'draw');
  assert.equal(runtime.errors[0].message, 'canvas context lost');

  target.background = healthyBackground;
  assert.doesNotThrow(() => target.draw());
  target.background = () => {
    throw new Error('canvas context lost');
  };
  assert.doesNotThrow(() => target.draw());
  assert.equal(runtime.errors.length, 2);
});
// MARKER_APPEND
