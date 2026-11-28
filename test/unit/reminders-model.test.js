const assert = require('node:assert/strict');
const test = require('node:test');
const {
  MAX_TEXT_LENGTH,
  sanitizeText,
  normalizeReminder,
  sanitizeReminders,
  sortReminders,
  dueReminders,
  nextDueAt,
} = require('../../src/main/reminders-model');

const NOW = 1_700_000_000_000;

test('sanitizeText collapses whitespace, trims and clamps', () => {
  assert.equal(sanitizeText('  call   mom \n tonight '), 'call mom tonight');
  assert.equal(sanitizeText(''), '');
  assert.equal(sanitizeText(null), '');
  assert.equal(sanitizeText('x'.repeat(MAX_TEXT_LENGTH + 50)).length, MAX_TEXT_LENGTH);
});

test('normalizeReminder accepts a valid body and defaults createdAt', () => {
  const r = normalizeReminder({ text: '  Pay  rent ', dueAt: NOW + 1000 }, NOW);
  assert.deepEqual(r, { text: 'Pay rent', dueAt: NOW + 1000, createdAt: NOW, done: false });
});

test('normalizeReminder rejects missing text or due time', () => {
  assert.equal(normalizeReminder(null, NOW), null);
  assert.equal(normalizeReminder({}, NOW), null);
  assert.equal(normalizeReminder({ text: '   ', dueAt: NOW }, NOW), null);
  assert.equal(normalizeReminder({ text: 'hi' }, NOW), null);
  assert.equal(normalizeReminder({ text: 'hi', dueAt: 0 }, NOW), null);
  assert.equal(normalizeReminder({ text: 'hi', dueAt: 'soon' }, NOW), null);
});

test('normalizeReminder keeps a caller-supplied done flag', () => {
  assert.equal(normalizeReminder({ text: 'hi', dueAt: NOW, done: true }, NOW).done, true);
  assert.equal(normalizeReminder({ text: 'hi', dueAt: NOW, done: 'yes' }, NOW).done, false);
});

test('sanitizeReminders drops id-less and malformed entries, dedupes ids', () => {
  const list = [
    { id: 'a', text: 'one', dueAt: NOW + 1 },
    { id: 'a', text: 'duplicate id', dueAt: NOW + 2 },
    { text: 'no id', dueAt: NOW + 3 },
    { id: 'b', text: '', dueAt: NOW + 4 },
    { id: 'c', text: 'three', dueAt: NOW + 5, createdAt: NOW },
    null,
  ];
  assert.deepEqual(sanitizeReminders(list).map((r) => r.id), ['a', 'c']);
});

test('sanitizeReminders tolerates non-arrays', () => {
  assert.deepEqual(sanitizeReminders(null), []);
  assert.deepEqual(sanitizeReminders({}), []);
});

test('sortReminders puts pending soonest first and finished last', () => {
  const sorted = sortReminders([
    { id: 'done', text: 'd', dueAt: NOW - 100, done: true },
    { id: 'later', text: 'l', dueAt: NOW + 5000, done: false },
    { id: 'sooner', text: 's', dueAt: NOW + 1000, done: false },
  ]);
  assert.deepEqual(sorted.map((r) => r.id), ['sooner', 'later', 'done']);
});

test('dueReminders returns only pending reminders at or before now', () => {
  const list = [
    { id: 'past', text: 'p', dueAt: NOW - 1, done: false },
    { id: 'exact', text: 'e', dueAt: NOW, done: false },
    { id: 'future', text: 'f', dueAt: NOW + 1, done: false },
    { id: 'finished', text: 'd', dueAt: NOW - 1, done: true },
  ];
  assert.deepEqual(dueReminders(list, NOW).map((r) => r.id), ['past', 'exact']);
});

test('nextDueAt finds the earliest future pending reminder or null', () => {
  const list = [
    { id: 'past', text: 'p', dueAt: NOW - 1, done: false },
    { id: 'soon', text: 's', dueAt: NOW + 100, done: false },
    { id: 'later', text: 'l', dueAt: NOW + 900, done: false },
    { id: 'finished', text: 'd', dueAt: NOW + 50, done: true },
  ];
  assert.equal(nextDueAt(list, NOW), NOW + 100);
  assert.equal(nextDueAt([{ id: 'past', text: 'p', dueAt: NOW - 1, done: false }], NOW), null);
  assert.equal(nextDueAt([], NOW), null);
});
