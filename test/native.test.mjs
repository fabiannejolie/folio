import { test } from 'node:test';
import assert from 'node:assert/strict';
import { back } from '../js/native.js';

const app = (over = {}) => ({ reader: { isOpen: false }, ui: { popped: null, panelMode: null }, peek: null, ...over });

test('back closes one level with Escape, or says there is nothing to close', () => {
  const keys = [];
  globalThis.KeyboardEvent = class { constructor(type, o) { this.type = type; this.key = o.key; } };
  globalThis.window = { dispatchEvent: (e) => keys.push(`${e.type} ${e.key}`) };
  assert.equal(back(app()), false);
  assert.deepEqual(keys, []);
  for (const over of [{ reader: { isOpen: true } }, { ui: { popped: {} } }, { ui: { panelMode: 'index' } }, { peek: {} }]) assert.equal(back(app(over)), true);
  assert.deepEqual(keys, Array(4).fill('keydown Escape'));
});
