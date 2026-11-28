const assert = require('node:assert/strict');
const test = require('node:test');

const {
  PAGE_INSPECTOR_WORLD_ID,
  INSPECTOR_MODES,
  isInspectablePage,
  buildPageInspectorSource,
} = require('../../src/main/page-inspector');
const { FILL_WORLD_ID } = require('../../src/main/onepassword-policy');

test('isInspectablePage: web and file documents qualify', () => {
  assert.equal(isInspectablePage('https://example.com/'), true);
  assert.equal(isInspectablePage('http://localhost:3000/a?b=c#d'), true);
  assert.equal(isInspectablePage('file:///C:/Users/me/page.html'), true);
  assert.equal(isInspectablePage('file:///Users/me/notes.html'), true);
});

test('isInspectablePage: app surfaces and script schemes are refused', () => {
  assert.equal(isInspectablePage('gupta://settings/'), false);
  assert.equal(isInspectablePage('gupta://newtab/'), false);
  assert.equal(isInspectablePage('devtools://devtools/bundled/inspector.html'), false);
  assert.equal(isInspectablePage('javascript:alert(1)'), false);
  assert.equal(isInspectablePage('data:text/html,<b>x'), false);
  assert.equal(isInspectablePage('about:blank'), false);
  assert.equal(isInspectablePage('view-source:https://example.com/'), false);
});

test('isInspectablePage: unparseable input falls through to false', () => {
  assert.equal(isInspectablePage('not a url'), false);
  assert.equal(isInspectablePage('example.com'), false);
  assert.equal(isInspectablePage(''), false);
  assert.equal(isInspectablePage(undefined), false);
  assert.equal(isInspectablePage(null), false);
});

test('inspector world is distinct from the fill and Dark Reader worlds', () => {
  assert.equal(PAGE_INSPECTOR_WORLD_ID, 1003);
  assert.notEqual(PAGE_INSPECTOR_WORLD_ID, FILL_WORLD_ID);
  assert.notEqual(PAGE_INSPECTOR_WORLD_ID, 1002);
});

test('INSPECTOR_MODES is frozen', () => {
  assert.deepEqual([...INSPECTOR_MODES], ['color', 'font']);
  assert.equal(Object.isFrozen(INSPECTOR_MODES), true);
});

test('buildPageInspectorSource: emits a syntactically valid expression per mode', () => {
  for (const mode of INSPECTOR_MODES) {
    const source = buildPageInspectorSource(mode);
    assert.match(source, /^\(function /);
    assert.ok(source.endsWith(`)(${JSON.stringify(mode)})`));
    // Compiling without invoking proves the stringified function survived.
    assert.doesNotThrow(() => new Function(`return ${source}`));
  }
});

test('buildPageInspectorSource: rejects an unknown mode before injection', () => {
  assert.throws(() => buildPageInspectorSource('password'), /unknown inspector mode/);
  assert.throws(() => buildPageInspectorSource(''), /unknown inspector mode/);
  assert.throws(() => buildPageInspectorSource(undefined), /unknown inspector mode/);
});

test('buildPageInspectorSource: mode cannot break out of its literal', () => {
  assert.throws(() => buildPageInspectorSource('color") ; alert(1) ; ("'), /unknown inspector mode/);
});
