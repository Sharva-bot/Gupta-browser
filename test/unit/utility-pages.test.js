const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const { KNOWN_PAGES, UTILITY_PAGES, isUtilityUrl } = require('../../src/main/utility-pages');
const read = (relative) => fs.readFileSync(path.join(__dirname, '..', '..', relative), 'utf8');

test('isUtilityUrl: utility hosts match, with paths and queries', () => {
  assert.equal(isUtilityUrl('gupta://bookmarks/'), true);
  assert.equal(isUtilityUrl('gupta://history/'), true);
  assert.equal(isUtilityUrl('gupta://downloads/'), true);
  assert.equal(isUtilityUrl('gupta://settings/'), true);
  assert.equal(isUtilityUrl('gupta://shortcuts/'), true);
  assert.equal(isUtilityUrl('gupta://tab-handoff/'), true);
  assert.equal(isUtilityUrl('gupta://tab-import/'), true);
  assert.equal(isUtilityUrl('gupta://reminders/'), true);
  assert.equal(isUtilityUrl('gupta://qr/?url=https%3A%2F%2Fexample.com%2F'), true);
  assert.equal(isUtilityUrl('gupta://settings/?section=sync'), true);
  assert.equal(isUtilityUrl('gupta://todos/'), true);
  assert.equal(isUtilityUrl('gupta://weather/'), true);
});

test('isUtilityUrl: non-utility internal pages and other schemes do not match', () => {
  assert.equal(isUtilityUrl('gupta://newtab/'), false);
  assert.equal(isUtilityUrl('gupta://newtab/?private=1'), false);
  assert.equal(KNOWN_PAGES.has('pdf'), true);
  assert.equal(isUtilityUrl('gupta://pdf/?id=abc'), false);
  assert.equal(KNOWN_PAGES.has('image'), true);
  assert.equal(isUtilityUrl('gupta://image/?id=abc'), false);
  assert.equal(KNOWN_PAGES.has('calculator'), true);
  assert.equal(isUtilityUrl('gupta://calculator/'), true);
  assert.equal(isUtilityUrl('gupta://error/?url=x'), false);
  assert.equal(KNOWN_PAGES.has('auth'), false);
  assert.equal(isUtilityUrl('gupta://auth/'), false);
  assert.equal(isUtilityUrl('https://settings/'), false);
  assert.equal(isUtilityUrl('https://example.com/gupta://settings/'), false);
  assert.equal(isUtilityUrl('not a url'), false);
  assert.equal(isUtilityUrl(''), false);
  assert.equal(isUtilityUrl(undefined), false);
});

test('UTILITY_PAGES are exactly the popup sheet pages', () => {
  assert.deepEqual([...UTILITY_PAGES].sort(),
    ['bookmarks', 'calculator', 'downloads', 'history', 'qr', 'reminders', 'settings', 'shortcuts', 'tab-handoff', 'tab-import', 'todos', 'weather']);
});

test('todos and weather open as popup cards, not tabs', () => {
  for (const page of ['todos', 'weather']) {
    assert.ok(KNOWN_PAGES.has(page), page);
    assert.equal(UTILITY_PAGES.has(page), true, page);
    assert.equal(isUtilityUrl(`gupta://${page}/`), true, page);
  }
});

test('alarms and world clock remain managed tabs', () => {
  for (const page of ['alarms', 'worldclock']) {
    assert.ok(KNOWN_PAGES.has(page), page);
    assert.equal(UTILITY_PAGES.has(page), false, page);
    assert.equal(isUtilityUrl(`gupta://${page}/`), false, page);
  }
});

test('the Island exposes calculator and todo buttons and page routes', () => {
  const renderer = read('src/renderer/renderer.js');
  assert.match(renderer, /pillButton\('calculator'/);
  assert.match(renderer, /pillButton\('todos'/);
  assert.match(read('src/main/main.js'), /\['bookmarks', 'history', 'downloads', 'tab-import', 'reminders', 'calculator', 'todos', 'alarms', 'worldclock', 'weather'\]/);
});

test('mahjong is a known page but never a utility page', () => {
  assert.ok(KNOWN_PAGES.has('mahjong'));
  assert.equal(UTILITY_PAGES.has('mahjong'), false);
  assert.equal(isUtilityUrl('gupta://mahjong/'), false);
  assert.equal(isUtilityUrl('gupta://mahjong/?private=1'), false);
  // Every utility page is also a known page — the two sets must not drift.
  for (const page of UTILITY_PAGES) assert.ok(KNOWN_PAGES.has(page));
});
