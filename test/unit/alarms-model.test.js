const test = require('node:test');
const assert = require('node:assert/strict');
const {
  normalizeTime,
  dayKey,
  occurrenceAt,
  dueAlarms,
  nextAlarmAt,
  normalizeAlarm,
  sanitizeAlarms,
  sortAlarms,
} = require('../../src/main/alarms-model');

const at = (day, time) => new Date(`${day}T${time}:00`).getTime();

test('normalizes alarm times and labels', () => {
  assert.equal(normalizeTime('7:05'), '07:05');
  assert.equal(normalizeTime('23:59'), '23:59');
  assert.equal(normalizeTime('24:00'), null);
  assert.equal(normalizeTime('9:7'), null);
  const alarm = normalizeAlarm({ time: '7:05', label: '  Wake  up ', repeatDaily: true });
  assert.equal(alarm.time, '07:05');
  assert.equal(alarm.label, 'Wake up');
  assert.equal(alarm.repeatDaily, true);
  assert.equal(alarm.enabled, true);
  assert.equal(normalizeAlarm({ time: 'bad' }), null);
});

test('sanitizes alarms and drops invalid records', () => {
  const list = sanitizeAlarms([
    { id: 'a', time: '08:00' },
    { id: 'a', time: '09:00' },
    { id: '', time: '09:00' },
    { id: 'b', time: 'bad' },
  ]);
  assert.deepEqual(list.map((alarm) => alarm.id), ['a']);
});

test('computes next occurrence and due alarms', () => {
  const now = at('2026-11-27', '10:30');
  const once = { id: 'once', time: '08:00', enabled: true, repeatDaily: false, lastFired: '' };
  const repeat = { id: 'repeat', time: '11:00', enabled: true, repeatDaily: true, lastFired: '' };
  const off = { id: 'off', time: '11:00', enabled: false, repeatDaily: true, lastFired: '' };
  assert.equal(dayKey(now), '2026-11-27');
  assert.deepEqual(dueAlarms([once, repeat, off], now).map((alarm) => alarm.id), ['once']);
  assert.equal(occurrenceAt(repeat, now), at('2026-11-27', '11:00'));
  assert.equal(occurrenceAt(once, now), null);
  assert.equal(nextAlarmAt([once, repeat, off], now), at('2026-11-27', '11:00'));
});

test('sorts enabled alarms by time first', () => {
  const list = [
    { id: 'off', time: '01:00', enabled: false },
    { id: 'late', time: '20:00', enabled: true },
    { id: 'early', time: '07:00', enabled: true },
  ];
  assert.deepEqual(sortAlarms(list).map((alarm) => alarm.id), ['early', 'late', 'off']);
});
