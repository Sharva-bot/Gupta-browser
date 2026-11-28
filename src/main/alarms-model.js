'use strict';

// Alarm policy (pure, unit-tested; no Electron here). An alarm is a local
// wall-clock time with an optional daily repeat.

const MAX_LABEL_LENGTH = 120;
const MAX_ALARMS = 100;

function sanitizeLabel(value) {
  if (typeof value !== 'string') return '';
  return value.replace(/\s+/g, ' ').trim().slice(0, MAX_LABEL_LENGTH);
}

function normalizeTime(value) {
  if (typeof value !== 'string') return null;
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

function dayKey(now) {
  const date = new Date(now);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function minutesOfDay(time) {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

function occurrenceAt(alarm, now) {
  if (!alarm.enabled || !alarm.time) return null;
  const date = new Date(now);
  const due = new Date(date.getFullYear(), date.getMonth(), date.getDate(), ...alarm.time.split(':').map(Number));
  if (due.getTime() > now) return due.getTime();
  if (!alarm.repeatDaily) return null;
  due.setDate(due.getDate() + 1);
  return due.getTime();
}

function dueAlarms(list, now) {
  const today = dayKey(now);
  return list.filter((alarm) => (
    alarm.enabled && alarm.time && alarm.lastFired !== today && minutesOfDay(alarm.time) <= (
      new Date(now).getHours() * 60 + new Date(now).getMinutes()
    )
  ));
}

function nextAlarmAt(list, now) {
  let next = null;
  for (const alarm of list) {
    const at = occurrenceAt(alarm, now);
    if (at === null) continue;
    if (next === null || at < next) next = at;
  }
  return next;
}

function normalizeAlarm(input) {
  if (!input || typeof input !== 'object') return null;
  const time = normalizeTime(input.time);
  if (!time) return null;
  return {
    time,
    label: sanitizeLabel(input.label),
    repeatDaily: input.repeatDaily === true,
    enabled: input.enabled !== false,
    lastFired: typeof input.lastFired === 'string' ? input.lastFired : '',
  };
}

function sanitizeAlarms(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  const seen = new Set();
  for (const entry of list) {
    if (!entry || typeof entry !== 'object') continue;
    const id = typeof entry.id === 'string' && entry.id ? entry.id : null;
    if (!id || seen.has(id)) continue;
    const body = normalizeAlarm(entry);
    if (!body) continue;
    seen.add(id);
    out.push({ id, ...body });
  }
  return out.slice(0, MAX_ALARMS);
}

function sortAlarms(list) {
  return [...list].sort((a, b) => (
    (a.enabled === b.enabled ? minutesOfDay(a.time) - minutesOfDay(b.time) : (a.enabled ? -1 : 1))
  ));
}

module.exports = {
  MAX_LABEL_LENGTH,
  MAX_ALARMS,
  sanitizeLabel,
  normalizeTime,
  dayKey,
  minutesOfDay,
  occurrenceAt,
  dueAlarms,
  nextAlarmAt,
  normalizeAlarm,
  sanitizeAlarms,
  sortAlarms,
};
