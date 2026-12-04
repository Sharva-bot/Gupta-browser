'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const engine = import(
  pathToFileURL(path.resolve(__dirname, '../../src/renderer/pages/calculator-engine.mjs')).href,
);

test('evaluates arithmetic with precedence and parentheses', async () => {
  const { evaluate } = await engine;
  assert.equal(evaluate('2+3*4'), 14);
  assert.equal(evaluate('(2+3)*4'), 20);
  assert.equal(evaluate('10/4'), 2.5);
  assert.equal(evaluate('2^3^2'), 512, 'exponent is right-associative');
  assert.equal(evaluate('-2^2'), -4);
  assert.equal(evaluate('2^-2'), 0.25);
});

test('supports implicit multiplication, constants and postfix operators', async () => {
  const { evaluate } = await engine;
  assert.ok(Math.abs(evaluate('2pi') - 2 * Math.PI) < 1e-12);
  assert.equal(evaluate('3(4+1)'), 15);
  assert.equal(evaluate('5!'), 120);
  assert.equal(evaluate('50%'), 0.5);
  assert.equal(evaluate('200%'), 2);
});

test('trigonometry follows the selected angle mode', async () => {
  const { evaluate } = await engine;
  assert.ok(Math.abs(evaluate('sin(30)', { angleMode: 'deg' }) - 0.5) < 1e-12);
  assert.ok(Math.abs(evaluate('sin(pi/2)', { angleMode: 'rad' }) - 1) < 1e-12);
  assert.ok(Math.abs(evaluate('asin(0.5)', { angleMode: 'deg' }) - 30) < 1e-12);
  assert.ok(Math.abs(evaluate('sqrt(81)') - 9) < 1e-12);
  assert.ok(Math.abs(evaluate('log(1000)') - 3) < 1e-12);
  assert.ok(Math.abs(evaluate('ln(e)') - 1) < 1e-12);
});

test('rejects malformed input instead of guessing', async () => {
  const { evaluate } = await engine;
  for (const bad of ['', '   ', '2+', '(2+3', '2)', 'nope(1)', 'sqrt(-1)']) {
    assert.throws(() => evaluate(bad), bad);
  }
  assert.equal(evaluate('1/0.0'), Infinity);
  assert.throws(() => evaluate('1.5!'), /factorial/);
});

test('converts length, temperature, time and data', async () => {
  const { convert } = await engine;
  assert.equal(convert(1, 'length', 'm', 'cm'), 100);
  assert.equal(convert(1, 'length', 'km', 'm'), 1000);
  assert.ok(Math.abs(convert(1, 'length', 'in', 'cm') - 2.54) < 1e-12);
  assert.equal(convert(0, 'temperature', 'c', 'f'), 32);
  assert.equal(convert(100, 'temperature', 'c', 'f'), 212);
  assert.equal(convert(32, 'temperature', 'f', 'c'), 0);
  assert.ok(Math.abs(convert(0, 'temperature', 'c', 'k') - 273.15) < 1e-9);
  assert.equal(convert(1, 'time', 'h', 'min'), 60);
  assert.equal(convert(1000, 'data', 'mb', 'gb'), 1);
  assert.equal(convert(1, 'area', 'ha', 'm2'), 10000);
});

test('unit converter covers 100+ units across every major category', async () => {
  const { UNIT_CATEGORIES, convert } = await engine;
  const total = UNIT_CATEGORIES.reduce((sum, category) => sum + category.units.length, 0);
  assert.ok(total >= 140, `expected 140+ units, got ${total}`);
  for (const id of ['length', 'mass', 'temperature', 'area', 'volume', 'speed', 'time', 'data',
    'pressure', 'energy', 'power', 'force', 'angle', 'frequency', 'fuel', 'torque', 'flow',
    'datarate', 'radiation', 'concentration', 'current', 'voltage', 'resistance', 'capacitance']) {
    assert.ok(UNIT_CATEGORIES.some((category) => category.id === id), id);
  }
  assert.ok(Math.abs(convert(10, 'fuel', 'mpg', 'l100km') - 23.52) < 0.02);
  assert.ok(Math.abs(convert(1, 'torque', 'nm', 'lbft') - 0.7376) < 0.001);
  assert.equal(convert(1, 'datarate', 'mbps', 'MBs').toFixed(3), '0.125');
});

test('rejects unknown units', async () => {
  const { convert } = await engine;
  assert.throws(() => convert(1, 'length', 'm', 'furlong'), /unknown unit/);
  assert.throws(() => convert(1, 'nope', 'a', 'b'), /unknown category/);
});

test('formats results without floating-point noise', async () => {
  const { evaluate, formatNumber } = await engine;
  assert.equal(formatNumber(evaluate('0.1+0.2'), 'en'), '0.3');
  assert.equal(formatNumber(1234567, 'en'), '1,234,567');
  assert.equal(formatNumber(-0, 'en'), '0');
  assert.match(formatNumber(1e-9, 'en'), /e-9$/);
  assert.equal(formatNumber(NaN, 'en'), 'Error');
});
