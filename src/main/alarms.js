// Alarm service (main process): device-local persistence, one deadline timer
// and best-effort notifications. Policy lives in alarms-model.js.

const { BrowserWindow, Notification } = require('electron');
const { randomUUID } = require('node:crypto');
const { JsonStore } = require('./store');
const {
  MAX_ALARMS,
  dayKey,
  dueAlarms,
  nextAlarmAt,
  normalizeAlarm,
  sanitizeAlarms,
  sortAlarms,
} = require('./alarms-model');

const MAX_TIMER_MS = 2_147_483_000;

let store = null;
let timer = null;
let started = false;
let translate = (key) => key;

const ensureStore = () => (store ??= new JsonStore(
  'alarms', { alarms: [] }, { scope: 'device' },
));

function read() {
  return sanitizeAlarms(ensureStore().data.alarms);
}

function persist(next) {
  ensureStore().update((data) => {
    data.alarms = next.slice(0, MAX_ALARMS);
  });
}

function list() {
  return sortAlarms(read());
}

function add(input) {
  const body = normalizeAlarm(input);
  if (!body) return null;
  const alarm = { id: randomUUID(), ...body, lastFired: '' };
  const next = read();
  next.push(alarm);
  persist(next);
  reschedule();
  return alarm;
}

function remove(id) {
  if (typeof id !== 'string' || !id) return false;
  const current = read();
  const next = current.filter((alarm) => alarm.id !== id);
  if (next.length === current.length) return false;
  persist(next);
  reschedule();
  return true;
}

function toggle(id) {
  if (typeof id !== 'string' || !id) return false;
  const next = read();
  let changed = false;
  for (const alarm of next) {
    if (alarm.id === id) {
      alarm.enabled = !alarm.enabled;
      changed = true;
    }
  }
  if (!changed) return false;
  persist(next);
  reschedule();
  return true;
}

function focusAppWindow() {
  const win = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0];
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

function showNotification(alarm) {
  try {
    if (!Notification.isSupported()) return;
    const notification = new Notification({
      title: translate('alarms.notificationTitle'),
      body: alarm.label || alarm.time,
    });
    notification.on('click', focusAppWindow);
    notification.show();
  } catch {
    // Best-effort: a notification failure must not break scheduling.
  }
}

function fireDue(now) {
  const due = dueAlarms(read(), now);
  if (!due.length) return;
  const today = dayKey(now);
  const ids = new Set(due.map((alarm) => alarm.id));
  for (const alarm of due) showNotification(alarm);
  persist(read().map((alarm) => (
    ids.has(alarm.id) ? { ...alarm, lastFired: today, enabled: alarm.repeatDaily } : alarm
  )));
}

function reschedule() {
  clearTimeout(timer);
  timer = null;
  if (!started) return;
  const now = Date.now();
  const next = nextAlarmAt(read(), now);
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

module.exports = { init, dispose, list, add, remove, toggle };
