import test from 'node:test';
import assert from 'node:assert/strict';
import { restoreBounds } from '../web/window-bounds.js';

const screen = { left: 0, top: 25, width: 1440, height: 875 };

test('restores saved size and position when it fits the screen', () => {
  assert.deepEqual(restoreBounds({ x: 100, y: 60, w: 1200, h: 760 }, screen), { x: 100, y: 60, w: 1200, h: 760 });
});

test('clamps an oversized window to the available screen', () => {
  const r = restoreBounds({ x: 0, y: 25, w: 3000, h: 2000 }, screen);
  assert.deepEqual(r, { x: 0, y: 25, w: 1440, h: 875 });
});

test('keeps size but drops a position from a monitor that is gone', () => {
  assert.deepEqual(restoreBounds({ x: 2000, y: 100, w: 1000, h: 700 }, screen), { x: null, y: null, w: 1000, h: 700 });
});

test('enforces a minimum size', () => {
  assert.deepEqual(restoreBounds({ x: 10, y: 30, w: 50, h: 40 }, screen), { x: 10, y: 30, w: 480, h: 320 });
});

test('ignores missing or corrupt data', () => {
  assert.equal(restoreBounds(null, screen), null);
  assert.equal(restoreBounds({ x: 'a', y: 0, w: 800, h: 600 }, screen), null);
  assert.equal(restoreBounds({ x: 0, y: 0, w: 800, h: 600 }, {}), null);
});
