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
