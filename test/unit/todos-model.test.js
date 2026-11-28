const test = require('node:test');
const assert = require('node:assert/strict');
const {
  normalizeTodo,
  sanitizeTodos,
  sortTodos,
  dueTodos,
  nextDueAt,
  todoCounts,
} = require('../../src/main/todos-model');

test('normalizes todo text and an optional deadline', () => {
  const base = normalizeTodo({ text: '  Write   docs  ', dueAt: 5000 }, 1000);
  assert.equal(base.text, 'Write docs');
  assert.equal(base.dueAt, 5000);
  assert.equal(base.createdAt, 1000);
  assert.equal(base.done, false);
  assert.equal(base.notifiedAt, 0);
  assert.equal(normalizeTodo({ text: 'No date' }).dueAt, 0);
  assert.equal(normalizeTodo({ text: '  ' }), null);
  assert.equal(normalizeTodo({ text: 'x', dueAt: 'not a date' }).dueAt, 0);
});

test('sanitizes persisted todos and drops duplicates', () => {
  const list = sanitizeTodos([
    { id: 'a', text: 'A', dueAt: 10 },
    { id: 'a', text: 'duplicate' },
    { text: 'no id' },
    { id: 'b', text: 'B' },
  ]);
  assert.deepEqual(list.map((todo) => todo.id), ['a', 'b']);
});

test('sorts pending deadlines first and finished items last', () => {
  const list = [
    { id: 'done', text: 'done', done: true, dueAt: 1, createdAt: 1 },
    { id: 'later', text: 'later', dueAt: 2000, createdAt: 2 },
    { id: 'none', text: 'none', dueAt: 0, createdAt: 3 },
    { id: 'soon', text: 'soon', dueAt: 1000, createdAt: 4 },
  ];
  assert.deepEqual(sortTodos(list).map((todo) => todo.id), ['soon', 'later', 'none', 'done']);
});

test('deadline helpers ignore finished and already-notified todos', () => {
  const list = [
    { id: 'due', text: 'due', dueAt: 100, done: false, notifiedAt: 0 },
    { id: 'notified', text: 'notified', dueAt: 100, done: false, notifiedAt: 110 },
    { id: 'future', text: 'future', dueAt: 500, done: false, notifiedAt: 0 },
    { id: 'done', text: 'done', dueAt: 100, done: true, notifiedAt: 0 },
  ];
  assert.deepEqual(dueTodos(list, 200).map((todo) => todo.id), ['due']);
  assert.equal(nextDueAt(list, 200), 500);
  assert.deepEqual(todoCounts(list, 200), { pending: 3, overdue: 2 });
});
