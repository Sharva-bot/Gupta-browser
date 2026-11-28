// Todo service (main process): device-local persistence, a single deadline
// timer and best-effort notifications. Policy lives in todos-model.js.

const { BrowserWindow, Notification } = require('electron');
const { randomUUID } = require('node:crypto');
const { JsonStore } = require('./store');
const {
  MAX_TODOS,
  normalizeTodo,
  sanitizeTodos,
  sortTodos,
  dueTodos,
  nextDueAt,
  todoCounts,
} = require('./todos-model');

const MAX_TIMER_MS = 2_147_483_000;

let store = null;
let timer = null;
let started = false;
let translate = (key) => key;

const ensureStore = () => (store ??= new JsonStore(
  'todos', { todos: [] }, { scope: 'device' },
));

function read() {
  return sanitizeTodos(ensureStore().data.todos);
}

function persist(next) {
  ensureStore().update((data) => {
    data.todos = next.slice(0, MAX_TODOS);
  });
}

function list() {
  return sortTodos(read());
}

function summary() {
  return todoCounts(read());
}

function add(input) {
  const now = Date.now();
  const body = normalizeTodo(input, now);
  if (!body) return null;
  const todo = { id: randomUUID(), ...body, createdAt: now, done: false, notifiedAt: 0 };
  const next = read();
  next.push(todo);
  persist(next);
  reschedule();
  return todo;
}

function remove(id) {
  if (typeof id !== 'string' || !id) return false;
  const current = read();
  const next = current.filter((todo) => todo.id !== id);
  if (next.length === current.length) return false;
  persist(next);
  reschedule();
  return true;
}

function toggle(id) {
  if (typeof id !== 'string' || !id) return false;
  const next = read();
  let changed = false;
  for (const todo of next) {
    if (todo.id === id) {
      todo.done = !todo.done;
      changed = true;
    }
  }
  if (!changed) return false;
  persist(next);
  reschedule();
  return true;
}

function clearDone() {
  const next = read().filter((todo) => !todo.done);
  persist(next);
  reschedule();
}

function focusAppWindow() {
  const win = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0];
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

function showNotification(todo) {
  try {
    if (!Notification.isSupported()) return;
    const notification = new Notification({
      title: translate('todos.notificationTitle'),
      body: todo.text,
    });
    notification.on('click', focusAppWindow);
    notification.show();
  } catch {
    // Best-effort: a notification failure must not break scheduling.
  }
}

function fireDue(now) {
  const due = dueTodos(read(), now);
  if (!due.length) return;
  const ids = new Set(due.map((todo) => todo.id));
  for (const todo of due) showNotification(todo);
  persist(read().map((todo) => (
    ids.has(todo.id) ? { ...todo, notifiedAt: now } : todo
  )));
}

function reschedule() {
  clearTimeout(timer);
  timer = null;
  if (!started) return;
  const now = Date.now();
  const next = nextDueAt(read(), now);
  if (next === null) return;
  timer = setTimeout(tick, Math.min(Math.max(0, next - now), MAX_TIMER_MS));
  if (typeof timer.unref === 'function') timer.unref();
}

function tick() {
  timer = null;
  fireDue(Date.now());
  reschedule();
}

function init(options = {}) {
  if (typeof options.i18n?.t === 'function') translate = options.i18n.t.bind(options.i18n);
  started = true;
  fireDue(Date.now());
  reschedule();
}

function dispose() {
  started = false;
  clearTimeout(timer);
  timer = null;
}

module.exports = { init, dispose, list, summary, add, remove, toggle, clearDone };
