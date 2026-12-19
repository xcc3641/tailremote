import test from 'node:test';
import assert from 'node:assert/strict';
import { APPLE_NAV, createInputHarness } from './input-harness.mjs';

const keyFrames = (sent) =>
  sent.filter((m) => m.type === 'key').map(({ action, code, modifiers }) => ({ action, code, modifiers }));

const harness = (platform) => createInputHarness({ nav: APPLE_NAV, getHost: () => ({ platform }) });

test('Mac viewer on a Windows host sends left Cmd as Ctrl and releases it', () => {
  const { sent, dispatchStageKey } = harness('windows');
  dispatchStageKey('keydown', { code: 'MetaLeft', metaKey: true });
  dispatchStageKey('keydown', { code: 'KeyC', metaKey: true });
  dispatchStageKey('keyup', { code: 'MetaLeft', metaKey: false });
  assert.deepEqual(keyFrames(sent), [
    { action: 'down', code: 'ControlLeft', modifiers: 2 },
    { action: 'down', code: 'KeyC', modifiers: 2 },
    { action: 'up', code: 'KeyC', modifiers: 2 },
    { action: 'up', code: 'ControlLeft', modifiers: 0 },
  ]);
});

test('right Cmd stays the Windows key on a Windows host', () => {
  const { sent, dispatchStageKey } = harness('windows');
  dispatchStageKey('keydown', { code: 'MetaRight', metaKey: true });
  dispatchStageKey('keydown', { code: 'KeyD', metaKey: true });
  dispatchStageKey('keyup', { code: 'MetaRight', metaKey: false });
  assert.deepEqual(keyFrames(sent), [
    { action: 'down', code: 'MetaRight', modifiers: 8 },
    { action: 'down', code: 'KeyD', modifiers: 8 },
    { action: 'up', code: 'KeyD', modifiers: 8 },
    { action: 'up', code: 'MetaRight', modifiers: 0 },
  ]);
});

test('Cmd is left alone when the host is a Mac', () => {
  const { sent, dispatchStageKey } = harness('macos');
  dispatchStageKey('keydown', { code: 'MetaLeft', metaKey: true });
  dispatchStageKey('keyup', { code: 'MetaLeft', metaKey: false });
  assert.deepEqual(keyFrames(sent), [
    { action: 'down', code: 'MetaLeft', modifiers: 8 },
    { action: 'up', code: 'MetaLeft', modifiers: 0 },
  ]);
});
