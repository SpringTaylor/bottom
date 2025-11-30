import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createEmptyAssets, getSceneCount } from '../src/assets.js';
import { CANVAS, PARTICLE, SCROLL_THROTTLE_MS, ZOOM } from '../src/config.js';
import {
  bootSketch,
  clampZoom,
  createGraphicsAdapter,
  createRuntime,
  handleMouseWheel,
  installSketch,
} from '../src/main.js';

const silentLogger = { warn() {}, error() {}, log() {} };

function createFakeP5() {
  const calls = [];
  let now = 0;

  const target = {
    CENTER: 'center',
    width: CANVAS.width,
    height: CANVAS.height,
    mouseX: 100,
    mouseY: 200,
    calls,
    setNow(value) {
      now = value;
    },
    loadImage(filename) {
      calls.push(['loadImage', filename]);
      return { name: filename, width: 400, height: 300 };
    },
    createCanvas(width, height) {
      calls.push(['createCanvas', width, height]);
      target.width = width;
      target.height = height;
    },
    imageMode(mode) {
      calls.push(['imageMode', mode]);
    },
    random() {
      return 0.5;
    },
    millis() {
      return now;
    },
    background(...args) {
      calls.push(['background', ...args]);
    },
    image(image, ...args) {
      calls.push(['image', image ? image.name : null, ...args]);
    },
    tint(...args) {
      calls.push(['tint', ...args]);
    },
    noTint() {
      calls.push(['noTint']);
    },
  };

  return target;
}

function createWheelRuntime() {
  return createRuntime(createEmptyAssets());
}

test('createRuntime starts from a clean, usable state', () => {
  const runtime = createRuntime();

  assert.equal(getSceneCount(runtime.assets), 4);
  assert.equal(runtime.index, 0);
  assert.equal(runtime.zoomLevel, ZOOM.initial);
  assert.equal(runtime.lastScrollTime, Number.NEGATIVE_INFINITY);
  assert.equal(runtime.particle, null);
});

test('clampZoom keeps zoom levels inside the configured range', () => {
  assert.equal(clampZoom(ZOOM.initial), ZOOM.initial);
  assert.equal(clampZoom(ZOOM.max), ZOOM.max);
  assert.equal(clampZoom(1.5), 1.5);
  assert.equal(clampZoom(0), ZOOM.initial);
  assert.equal(clampZoom(-4), ZOOM.initial);
  assert.equal(clampZoom(99), ZOOM.max);
  assert.equal(clampZoom(Number.NaN), ZOOM.initial);
});

test('scrolling forward zooms in by one step and throttles eagerly', () => {
  const runtime = createWheelRuntime();

  assert.equal(handleMouseWheel(runtime, 1, 1000), false);
  assert.equal(runtime.zoomLevel, ZOOM.initial + ZOOM.step);
  assert.equal(runtime.index, 0);
  assert.equal(runtime.lastScrollTime, 1000);

  handleMouseWheel(runtime, 1, 1000 + SCROLL_THROTTLE_MS - 1);
  assert.equal(runtime.zoomLevel, ZOOM.initial + ZOOM.step);

  handleMouseWheel(runtime, 1, 1000 + SCROLL_THROTTLE_MS);
  assert.equal(runtime.zoomLevel, ZOOM.initial + ZOOM.step + ZOOM.step);
});

test('scrolling forward past maxZoom advances scene and resets zoom', () => {
  const runtime = createWheelRuntime();
  runtime.zoomLevel = ZOOM.max - ZOOM.step / 2;

  handleMouseWheel(runtime, 1, 1000);
  assert.equal(runtime.index, 1);
  assert.equal(runtime.zoomLevel, ZOOM.initial);

  runtime.index = 3;
  runtime.zoomLevel = ZOOM.max - 0.001;
  handleMouseWheel(runtime, 1, 2000);
  assert.equal(runtime.index, 0);
  assert.equal(runtime.zoomLevel, ZOOM.initial);
});

test('scrolling backward at initialZoom rewinds scene and clamps at maxZoom', () => {
  const runtime = createWheelRuntime();
  runtime.index = 2;
  runtime.zoomLevel = ZOOM.initial;

  handleMouseWheel(runtime, -1, 1000);
  assert.equal(runtime.index, 1);
  assert.equal(runtime.zoomLevel, ZOOM.max);

  runtime.index = 0;
  runtime.zoomLevel = ZOOM.initial;
  handleMouseWheel(runtime, -1, 2000);
  assert.equal(runtime.index, 3);
  assert.equal(runtime.zoomLevel, ZOOM.max);
});

test('scrolling backward from the first zoom step wraps to the previous scene', () => {
  const runtime = createWheelRuntime();
  runtime.zoomLevel = ZOOM.initial + ZOOM.step;

  handleMouseWheel(runtime, -1, 1000);
  assert.equal(runtime.index, 3);
  assert.equal(runtime.zoomLevel, ZOOM.max);

  const midScene = createWheelRuntime();
  midScene.zoomLevel = 0.3;
  handleMouseWheel(midScene, -1, 1000);
  assert.equal(midScene.index, 0);
  assert.ok(midScene.zoomLevel < 0.3);
  assert.ok(midScene.zoomLevel >= ZOOM.initial);
});

test('full forward cycle wraps back to the first scene', () => {
  const runtime = createWheelRuntime();
  let sceneChanges = 0;

  for (let step = 0; step < 200 && sceneChanges < 4; step += 1) {
    const before = runtime.index;
    handleMouseWheel(runtime, 1, step * 200);
    if (runtime.index !== before) sceneChanges += 1;
    assert.ok(runtime.zoomLevel >= ZOOM.initial);
    assert.ok(runtime.zoomLevel <= ZOOM.max);
  }

  assert.equal(sceneChanges, 4);
  assert.equal(runtime.index, 0);
});

test('invalid wheel input is ignored without mutating state', () => {
  const runtime = createWheelRuntime();

  assert.equal(handleMouseWheel(null, 1, 1000), false);

  handleMouseWheel(runtime, 0, 1000);
  assert.equal(runtime.zoomLevel, ZOOM.initial);
  assert.equal(runtime.lastScrollTime, Number.NEGATIVE_INFINITY);

  handleMouseWheel(runtime, Number.NaN, 1000);
  handleMouseWheel(runtime, Infinity, 1000);
  handleMouseWheel(runtime, 1, Number.NaN);
  handleMouseWheel(runtime, 1, undefined);
  assert.equal(runtime.zoomLevel, ZOOM.initial);
  assert.equal(runtime.index, 0);
  assert.equal(runtime.lastScrollTime, Number.NEGATIVE_INFINITY);

  const empty = createRuntime({ scenes: [] });
  handleMouseWheel(empty, 1, 1000);
  assert.equal(empty.zoomLevel, ZOOM.initial);
  assert.equal(empty.index, 0);
});

test('createGraphicsAdapter reads p5 globals lazily and falls back safely', () => {
  const calls = [];
  const target = {
    width: 800,
    height: 600,
    mouseX: 5,
    mouseY: 6,
    millis: () => 42,
    background: (...args) => calls.push(['background', ...args]),
    image: (...args) => calls.push(['image', ...args]),
    tint: (...args) => calls.push(['tint', ...args]),
    noTint: () => calls.push(['noTint']),
  };

  const graphics = createGraphicsAdapter(target);
  assert.equal(graphics.width, 800);
  assert.equal(graphics.height, 600);
  assert.equal(graphics.mouseX, 5);
  assert.equal(graphics.mouseY, 6);
  assert.equal(graphics.millis(), 42);

  target.width = 1024;
  target.mouseX = 77;
  assert.equal(graphics.width, 1024);
  assert.equal(graphics.mouseX, 77);

  graphics.background(255);
  graphics.image('img', 1, 2, 3, 4);
  graphics.tint(255, 10);
  graphics.noTint();
  assert.deepEqual(calls, [
    ['background', 255],
    ['image', 'img', 1, 2, 3, 4],
    ['tint', 255, 10],
    ['noTint'],
  ]);

  const fallback = createGraphicsAdapter({});
  assert.equal(fallback.width, CANVAS.width);
  assert.equal(fallback.height, CANVAS.height);
  assert.equal(fallback.mouseX, CANVAS.width / 2);
  assert.equal(fallback.mouseY, CANVAS.height / 2);
  assert.equal(fallback.millis(), 0);
});

test('installSketch wires preload, setup, draw and mouseWheel hooks', () => {
  const target = createFakeP5();
  const runtime = installSketch(target, { logger: silentLogger });

  assert.equal(typeof target.preload, 'function');
  assert.equal(typeof target.setup, 'function');
  assert.equal(typeof target.draw, 'function');
  assert.equal(typeof target.mouseWheel, 'function');

  target.preload();
  assert.equal(runtime.assets.errors.length, 0);
  assert.equal(runtime.assets.scenes.length, 4);
  assert.ok(runtime.assets.particle);
  assert.ok(runtime.assets.top);
  assert.ok(runtime.assets.bottom);

  target.setup();
  assert.deepEqual(
    target.calls.find(([name]) => name === 'createCanvas'),
    ['createCanvas', CANVAS.width, CANVAS.height],
  );
  assert.deepEqual(
    target.calls.find(([name]) => name === 'imageMode'),
    ['imageMode', 'center'],
  );

  assert.ok(runtime.particle);
  assert.equal(runtime.particle.x, 960);
  assert.equal(runtime.particle.y, 540);
  assert.equal(runtime.particle.velocityX, (PARTICLE.minVelocity + PARTICLE.maxVelocity) / 2);
  assert.equal(runtime.particle.velocityY, (PARTICLE.minVelocity + PARTICLE.maxVelocity) / 2);

  const drawStart = target.calls.length;
  target.draw();
  const drawCalls = target.calls.slice(drawStart);
  assert.deepEqual(drawCalls[0], ['background', 255]);
  assert.ok(drawCalls.some(([name, image]) => name === 'image' && image === '4b.png'));
  assert.ok(drawCalls.some(([name, image]) => name === 'image' && image === '4z.png'));

  target.setNow(1000);
  assert.equal(target.mouseWheel({ delta: 1 }), false);
  assert.equal(runtime.zoomLevel, ZOOM.initial + ZOOM.step);

  target.setNow(1010);
  target.mouseWheel({ delta: 1 });
  assert.equal(runtime.zoomLevel, ZOOM.initial + ZOOM.step);

  assert.equal(target.mouseWheel(null), false);
  assert.equal(target.mouseWheel(undefined), false);
});

test('installSketch warns through the logger when assets fail to load', () => {
  const warnings = [];
  const target = createFakeP5();
  target.loadImage = () => null;

  const runtime = installSketch(target, {
    logger: { warn: (message) => warnings.push(message) },
  });
  target.preload();

  assert.ok(runtime.assets.errors.length > 0);
  assert.equal(warnings.length, runtime.assets.errors.length + 2);
  assert.ok(warnings.some((message) => /p5\.sound is not available/.test(message)));
  assert.match(warnings[warnings.length - 1], /failed to load/);

  assert.doesNotThrow(() => target.setup());
  assert.doesNotThrow(() => target.draw());
});

test('bootSketch aborts cleanly when p5 is unavailable', () => {
  const originalError = console.error;
  const errors = [];
  console.error = (message) => errors.push(message);

  try {
    assert.equal(bootSketch({}), null);
    assert.equal(bootSketch(null), null);
    assert.equal(bootSketch(), null);
  } finally {
    console.error = originalError;
  }

  assert.equal(errors.length, 3);
  assert.match(errors[0], /p5\.js is not available/);
});
