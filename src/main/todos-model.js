'use strict';

// Todo-list policy (pure, unit-tested; no Electron here). Todos are tasks with
// an optional wall-clock deadline; overdue means pending and past due.

const MAX_TEXT_LENGTH = 280;
const MAX_TODOS = 300;

function sanitizeText(value) {
  if (typeof value !== 'string') return '';
  return value.replace(/\s+/g, ' ').trim().slice(0, MAX_TEXT_LENGTH);
}

function normalizeTodo(input, now = Date.now()) {
  if (!input || typeof input !== 'object') return null;
  const text = sanitizeText(input.text);
  if (!text) return null;
  let dueAt = 0;
  if (input.dueAt !== undefined && input.dueAt !== null && input.dueAt !== '') {
    dueAt = Math.round(Number(input.dueAt));
    if (!Number.isFinite(dueAt) || dueAt <= 0) dueAt = 0;
  }
  const createdAt = Math.round(Number(input.createdAt));
  const notifiedAt = Math.round(Number(input.notifiedAt));
  return {
    text,
    dueAt,
    createdAt: Number.isFinite(createdAt) && createdAt > 0 ? createdAt : now,
    done: input.done === true,
    notifiedAt: Number.isFinite(notifiedAt) && notifiedAt > 0 ? notifiedAt : 0,
  };
}

function sanitizeTodos(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  const seen = new Set();
  for (const entry of list) {
    if (!entry || typeof entry !== 'object') continue;
    const id = typeof entry.id === 'string' && entry.id ? entry.id : null;
    if (!id || seen.has(id)) continue;
    const body = normalizeTodo(entry);
    if (!body) continue;
    seen.add(id);
    out.push({ id, ...body });
  }
  return out.slice(0, MAX_TODOS);
}

/** Pending work with a deadline first (soonest first), then deadline-free
 * work by creation order; finished items always trail. */
function sortTodos(list) {
  return [...list].sort((a, b) => {
    if (a.done !== b.done) return a.done ? 1 : -1;
    if (!a.dueAt && !b.dueAt) return a.createdAt - b.createdAt;
    if (!a.dueAt) return 1;
    if (!b.dueAt) return -1;
    return a.dueAt - b.dueAt;
  });
}

function dueTodos(list, now = Date.now()) {
  return list.filter((todo) => !todo.done && !todo.notifiedAt && todo.dueAt > 0 && todo.dueAt <= now);
}

function nextDueAt(list, now = Date.now()) {
  let next = null;
  for (const todo of list) {
    if (todo.done || todo.dueAt <= now) continue;
    if (next === null || todo.dueAt < next) next = todo.dueAt;
  }
  return next;
}

function todoCounts(list, now = Date.now()) {
  let pending = 0;
  let overdue = 0;
  for (const todo of list) {
    if (todo.done) continue;
    pending += 1;
    if (todo.dueAt > 0 && todo.dueAt <= now) overdue += 1;
  }
  return { pending, overdue };
}

module.exports = {
  MAX_TEXT_LENGTH,
  MAX_TODOS,
  sanitizeText,
  normalizeTodo,
  sanitizeTodos,
  sortTodos,
  dueTodos,
  nextDueAt,
  todoCounts,
};
