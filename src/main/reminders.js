// Reminders service (main process): persistence, a single due-time timer and
// OS notifications. Scheduling policy lives in reminders-model.js; this file
// only wires it to Electron and the device-local reminders.json store.
//
// Reminders are device-local on purpose: a due time is a wall-clock event on
// this machine, so they are not synced like Favorites or settings.

const { BrowserWindow, Notification } = require('electron');
const { randomUUID } = require('node:crypto');
const { JsonStore } = require('./store');
const {
  MAX_REMINDERS,
  normalizeReminder,
  sanitizeReminders,
  sortReminders,
  dueReminders,
  nextDueAt,
} = require('./reminders-model');

// setTimeout stores a signed 32-bit delay; clamp long waits and re-arm.
const MAX_TIMER_MS = 2_147_483_000;

let store = null;
const ensureStore = () => (store ??= new JsonStore(
  'reminders', { reminders: [] }, { scope: 'device' },
));

let timer = null;
let started = false;
let translate = (key) => key;

function read() {
  return sanitizeReminders(ensureStore().data.reminders);
}

function persist(next) {
  ensureStore().update((data) => {
    data.reminders = next.slice(0, MAX_REMINDERS);
  });
}

function list() {
  return sortReminders(read());
}

function add(input) {
  const now = Date.now();
  const body = normalizeReminder(input, now);
  if (!body) return null;
  const reminder = { id: randomUUID(), ...body, createdAt: now, done: false };
  const next = read();
  next.push(reminder);
  persist(next);
  reschedule();
  return reminder;
}

function remove(id) {
  if (typeof id !== 'string' || !id) return false;
  const current = read();
  const next = current.filter((reminder) => reminder.id !== id);
  if (next.length === current.length) return false;
  persist(next);
  reschedule();
  return true;
}

function markDone(id) {
  if (typeof id !== 'string' || !id) return false;
  const next = read();
  let changed = false;
  for (const reminder of next) {
    if (reminder.id === id && !reminder.done) {
      reminder.done = true;
      changed = true;
    }
  }
  if (!changed) return false;
  persist(next);
  reschedule();
  return true;
}

function clearDone() {
  const next = read().filter((reminder) => !reminder.done);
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

function showNotification(reminder) {
  try {
    if (!Notification.isSupported()) return;
    const notification = new Notification({
      title: translate('reminders.notificationTitle'),
      body: reminder.text,
    });
    notification.on('click', focusAppWindow);
    notification.show();
  } catch {
    // Best-effort: a notification failure must not break scheduling.
  }
}

function fireDue(now) {
  const due = dueReminders(read(), now);
  if (!due.length) return;
  const ids = new Set(due.map((reminder) => reminder.id));
  for (const reminder of due) showNotification(reminder);
  persist(read().map((reminder) => (
    ids.has(reminder.id) ? { ...reminder, done: true, firedAt: now } : reminder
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

/** Call once at app-ready. Fires anything that came due while Blanc was closed. */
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

module.exports = { init, dispose, list, add, remove, markDone, clearDone };
