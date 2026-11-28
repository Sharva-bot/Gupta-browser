// Reminder scheduling policy (pure, unit-tested; no Electron here).
//
// A reminder is a small user-authored note bound to an absolute epoch-ms
// dueAt. The main process owns persistence, timers and OS notifications; this
// module only validates records, orders the list for display, and answers the
// two scheduling questions: what is due now, and when is the next thing due.

const MAX_TEXT_LENGTH = 280;
const MAX_REMINDERS = 200;

/** Collapse whitespace and clamp length; empty when nothing usable remains. */
function sanitizeText(value) {
  if (typeof value !== 'string') return '';
  return value.replace(/\s+/g, ' ').trim().slice(0, MAX_TEXT_LENGTH);
}

/**
 * Validate untrusted add input into a reminder body (no id).
 * @param {unknown} input
 * @param {number} now
 * @returns {{text: string, dueAt: number, createdAt: number, done: boolean}|null}
 */
function normalizeReminder(input, now = Date.now()) {
  if (!input || typeof input !== 'object') return null;
  const text = sanitizeText(input.text);
  if (!text) return null;
  const dueAt = Math.round(Number(input.dueAt));
  if (!Number.isFinite(dueAt) || dueAt <= 0) return null;
  const createdAt = Math.round(Number(input.createdAt));
  return {
    text,
    dueAt,
    createdAt: Number.isFinite(createdAt) && createdAt > 0 ? createdAt : now,
    done: input.done === true,
  };
}

/** Validate persisted records; drops anything without a usable id or body. */
function sanitizeReminders(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  const seen = new Set();
  for (const entry of list) {
    if (!entry || typeof entry !== 'object') continue;
    const id = typeof entry.id === 'string' && entry.id ? entry.id : null;
    if (!id || seen.has(id)) continue;
    const body = normalizeReminder(entry);
    if (!body) continue;
    seen.add(id);
    out.push({ id, ...body });
  }
  return out.slice(0, MAX_REMINDERS);
}

/** Pending reminders by soonest due first, finished ones last. */
function sortReminders(list) {
  return [...list].sort((a, b) => {
    if (a.done !== b.done) return a.done ? 1 : -1;
    return a.done ? b.dueAt - a.dueAt : a.dueAt - b.dueAt;
  });
}

/** Pending reminders whose due time has arrived. */
function dueReminders(list, now = Date.now()) {
  return list.filter((reminder) => !reminder.done && reminder.dueAt <= now);
}

/** Epoch ms of the next pending reminder strictly after `now`, or null. */
function nextDueAt(list, now = Date.now()) {
  let next = null;
  for (const reminder of list) {
    if (reminder.done || reminder.dueAt <= now) continue;
    if (next === null || reminder.dueAt < next) next = reminder.dueAt;
  }
  return next;
}

module.exports = {
  MAX_TEXT_LENGTH,
  MAX_REMINDERS,
  sanitizeText,
  normalizeReminder,
  sanitizeReminders,
  sortReminders,
  dueReminders,
  nextDueAt,
};
