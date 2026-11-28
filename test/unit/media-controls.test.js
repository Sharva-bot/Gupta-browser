const test = require('node:test');
const assert = require('node:assert/strict');
const {
  EMPTY_MEDIA_STATE,
  MEDIA_PROBE,
  normalizeMediaState,
  controlExpression,
} = require('../../src/main/media-controls');

test('probe targets only HTML5 media elements', () => {
  assert.ok(MEDIA_PROBE.includes("querySelectorAll('audio, video')"));
  assert.ok(MEDIA_PROBE.includes('navigator.mediaSession'));
});

test('normalizes media state and clamps playback position', () => {
  assert.deepEqual(normalizeMediaState(null), { ...EMPTY_MEDIA_STATE });
  const state = normalizeMediaState({
    title: 'A song',
    artist: 'An artist',
    src: 'https://example.test/a.mp3',
    duration: 120,
    currentTime: 999,
    paused: false,
  });
  assert.equal(state.present, true);
  assert.equal(state.title, 'A song');
  assert.equal(state.artist, 'An artist');
  assert.equal(state.duration, 120);
  assert.equal(state.currentTime, 120);
  assert.equal(state.paused, false);
});

test('control expressions are numeric-only and safe', () => {
  assert.match(controlExpression('toggle'), /el\.play\(\)/);
  assert.match(controlExpression('seek', 42.5), /currentTime = 42\.5/);
  assert.equal(controlExpression('seek', NaN), 'false');
  assert.equal(controlExpression('seek', -1), 'false');
  assert.equal(controlExpression('unknown'), 'false');
});
