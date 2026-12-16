import test from 'node:test';
import assert from 'node:assert/strict';
import { inputSender } from '../web/input-sender.js';
import { isViewOnly, onViewOnlyChange, setViewOnly } from '../web/view-only.js';

function fakeChannel() {
  const frames = [];
  return {
    frames,
    readyState: 'open',
    bufferedAmount: 0,
    send(data) {
      frames.push(data);
    },
  };
}

const controlEvents = [
  { type: 'pointer', action: 'move', x: 0.5, y: 0.5, buttons: 0, modifiers: 0 },
  { type: 'pointer', action: 'down', button: 0, x: 0.5, y: 0.5, buttons: 1, modifiers: 0 },
  { type: 'pointer', action: 'up', button: 0, x: 0.5, y: 0.5, buttons: 0, modifiers: 0 },
  { type: 'wheel', x: 0.5, y: 0.5, dx: 0, dy: 40, modifiers: 0 },
  { type: 'key', action: 'down', code: 'KeyA', modifiers: 0, repeat: false },
  { type: 'key', action: 'up', code: 'KeyA', modifiers: 0, repeat: false },
  { type: 'text', text: 'hello' },
  { type: 'magnify', phase: 'begin', x: 0.5, y: 0.5, amount: 0 },
  { type: 'sas' },
];

test('view-only drops every control message and reports it as not sent', (t) => {
  t.after(() => setViewOnly(false));
  const channel = fakeChannel();
  const mouse = fakeChannel();
  const send = inputSender(channel, mouse);
  setViewOnly(true);
  for (const event of controlEvents) assert.equal(send(event), false, event.type);
  assert.equal(channel.frames.length, 0);
  assert.equal(mouse.frames.length, 0);
});

test('turning view-only off restores forwarding', () => {
  const channel = fakeChannel();
  const send = inputSender(channel, fakeChannel());
  setViewOnly(true);
  send({ type: 'key', action: 'down', code: 'KeyB', modifiers: 0, repeat: false });
  setViewOnly(false);
  assert.equal(send({ type: 'key', action: 'down', code: 'KeyB', modifiers: 0, repeat: false }), true);
  assert.equal(channel.frames.length, 1);
});

test('moves and wheels queued before view-only never flush afterwards', async (t) => {
  t.after(() => setViewOnly(false));
  const channel = fakeChannel();
  const mouse = fakeChannel();
  channel.bufferedAmount = 1; // force wheel pacing so it stays pending
  const send = inputSender(channel, mouse);
  send({ type: 'wheel', x: 0.5, y: 0.5, dx: 0, dy: 10, modifiers: 0 });
  send({ type: 'pointer', action: 'move', x: 0.1, y: 0.1, buttons: 0, modifiers: 0 });
  send({ type: 'pointer', action: 'move', x: 0.9, y: 0.9, buttons: 0, modifiers: 0 });
  const sentBefore = channel.frames.length + mouse.frames.length;
  setViewOnly(true);
  channel.bufferedAmount = 0;
  await new Promise((resolve) => setTimeout(resolve, 250));
  assert.equal(channel.frames.length + mouse.frames.length, sentBefore);
});

test('setViewOnly notifies listeners only on change', () => {
  const seen = [];
  const off = onViewOnlyChange((on) => seen.push(on));
  setViewOnly(true);
  setViewOnly(true);
  setViewOnly(false);
  off();
  setViewOnly(true);
  setViewOnly(false);
  assert.deepEqual(seen, [true, false]);
  assert.equal(isViewOnly(), false);
});
