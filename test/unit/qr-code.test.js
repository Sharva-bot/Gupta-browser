'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { MAX_TEXT_LENGTH, encode } = require('../../src/main/qr-code');

test('encode returns a square, self-consistent matrix', () => {
  const result = encode('https://example.com/some/path?q=1');
  assert.ok(result);
  assert.equal(result.modules.length, result.size);
  for (const row of result.modules) assert.equal(row.length, result.size);
  assert.equal(result.version, (result.size - 17) / 4);
  assert.ok(Number.isInteger(result.version) && result.version >= 1);
});

test('encode draws the three finder patterns', () => {
  const { modules, size } = encode('https://example.com');
  const finderAt = (row, col) => {
    // A finder is a 7x7 dark border, a 1-module light ring, and a 3x3 core.
    for (let r = 0; r < 7; r += 1) {
      for (let c = 0; c < 7; c += 1) {
        const border = r === 0 || r === 6 || c === 0 || c === 6;
        const core = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        assert.equal(modules[row + r][col + c], border || core, `finder ${row},${col} at ${r},${c}`);
      }
    }
  };
  finderAt(0, 0);
  finderAt(0, size - 7);
  finderAt(size - 7, 0);
});

test('encode is deterministic', () => {
  assert.deepEqual(encode('https://gupta.example/'), encode('https://gupta.example/'));
});

test('encode rejects unusable payloads', () => {
  assert.equal(encode(''), null);
  assert.equal(encode('   '), null);
  assert.equal(encode(null), null);
  assert.equal(encode(42), null);
  assert.equal(encode('x'.repeat(MAX_TEXT_LENGTH + 1)), null);
});
