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
