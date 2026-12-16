import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SHORTCUTS, keySpec, matchesShortcut, normalizeShortcuts } from './keys.ts';

test('keySpec names single keys', () => {
  assert.equal(keySpec({ key: ' ' }), 'Space');
  assert.equal(keySpec({ key: 's' }), 'S');
  assert.equal(keySpec({ key: 'Delete' }), 'Delete');
  assert.equal(keySpec({ key: 'ArrowRight' }), 'Right');
});

test('keySpec keeps modifiers in a stable order', () => {
  assert.equal(keySpec({ key: 's', ctrlKey: true }), 'Ctrl+S');
  assert.equal(keySpec({ key: 'z', ctrlKey: true, shiftKey: true }), 'Ctrl+Shift+Z');
  assert.equal(keySpec({ key: 'i', metaKey: true }), 'Ctrl+I');
});

test('matchesShortcut is case insensitive and falls back to the default', () => {
  assert.ok(matchesShortcut('ctrl+s', {}, 'save'));
  assert.ok(matchesShortcut('s', {}, 'split'));
  assert.ok(!matchesShortcut('s', {}, 'save'));
  assert.ok(matchesShortcut('K', { split: 'k' }, 'split'));
});

test('normalizeShortcuts fills in the defaults', () => {
  const merged = normalizeShortcuts({ split: 'X' });
  assert.equal(merged.split, 'X');
  assert.equal(merged.play, DEFAULT_SHORTCUTS.play);
  assert.equal(normalizeShortcuts(undefined).delete, 'Delete');
});
