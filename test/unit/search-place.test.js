const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('fs');
const os = require('os');
const path = require('path');

const electronId = require.resolve('electron');
const originalElectron = require.cache[electronId];
let activeUserData = null;
require.cache[electronId] = {
  id: electronId,
  filename: electronId,
  loaded: true,
  exports: { app: { getPath: () => activeUserData, on: () => {} } },
};

const loaded = [];
function loadSettings(userData) {
  activeUserData = userData;
  delete require.cache[require.resolve('../../src/main/settings')];
  delete require.cache[require.resolve('../../src/main/store')];
  const settings = require('../../src/main/settings');
  loaded.push({ userData, settings });
  return settings;
}

function freshProfile(t, name, stored) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `blanc-search-place-${name}-`));
  t.after(() => {
    for (const { userData, settings } of loaded) if (userData === dir) settings.flushSettings();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  if (stored) fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify({ onboardingVersion: 1, ...stored }));
  return loadSettings(dir);
}

test.after(() => {
  delete require.cache[require.resolve('../../src/main/settings')];
  delete require.cache[require.resolve('../../src/main/store')];
  if (originalElectron) require.cache[electronId] = originalElectron;
  else delete require.cache[electronId];
});

test('searchUrlFor defaults to the selected search engine and its id', (t) => {
  const settings = freshProfile(t, 'default');
  assert.equal(settings.getSettings().searchPlace, 'default');
  assert.equal(settings.currentSearchPlace().id, 'duckduckgo');
  assert.equal(settings.searchUrlFor('q'), 'https://duckduckgo.com/?q=q');
});

test('each place sends the query to the site own search', (t) => {
  const expectations = [
    ['reddit', 'Reddit', 'https://www.reddit.com/search/?q=kayak%20bag'],
    ['quora', 'Quora', 'https://www.quora.com/search?q=kayak%20bag'],
    ['youtube', 'YouTube', 'https://www.youtube.com/results?search_query=kayak%20bag'],
    ['wikipedia', 'Wikipedia', 'https://en.wikipedia.org/wiki/Special:Search?search=kayak%20bag'],
  ];
  for (const [id, label, url] of expectations) {
    const settings = freshProfile(t, id);
    assert.equal(settings.setSettings({ searchPlace: id }).searchPlace, id);
    assert.deepEqual({ id: settings.currentSearchPlace().id, label: settings.currentSearchPlace().label }, { id, label });
    assert.equal(settings.searchUrlFor('kayak bag'), url);
  }
});

test('a place refines the selected engine when the default returns', (t) => {
  const settings = freshProfile(t, 'engine');
  settings.setSettings({ searchEngine: 'kagi' });
  settings.setSettings({ searchPlace: 'wikipedia' });
  assert.match(settings.searchUrlFor('q'), /^https:\/\/en\.wikipedia\.org\//);
  settings.setSettings({ searchPlace: 'default' });
  assert.equal(settings.currentSearchPlace().id, 'kagi');
  assert.equal(settings.searchUrlFor('q'), 'https://kagi.com/search?q=q');
});

test('an unknown place id is refused on write and reads as default', (t) => {
  const settings = freshProfile(t, 'refused');
  assert.equal(settings.setSettings({ searchPlace: 'pinterest' }).searchPlace, 'default');
  assert.equal(settings.searchUrlFor('q'), 'https://duckduckgo.com/?q=q');

  const handEdited = freshProfile(t, 'read-unknown', { searchPlace: 'pinterest' });
  assert.equal(handEdited.getSettings().searchPlace, 'default');
});

test('searchPlace is device-local and never crosses sync', (t) => {
  const deviceA = freshProfile(t, 'sync-a');
  deviceA.setSettings({ searchPlace: 'youtube' });
  const payload = deviceA.exportForSync();
  assert.equal(payload.values.searchPlace, undefined);
  assert.equal(payload.meta.searchPlace, undefined);

  const deviceB = freshProfile(t, 'sync-b');
  deviceB.mergeFromSync({ ...payload, values: { ...payload.values, searchPlace: 'reddit' } });
  assert.equal(deviceB.getSettings().searchPlace, 'default');
});
