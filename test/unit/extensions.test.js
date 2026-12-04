'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  extensionIdFromInput,
  crxDownloadUrl,
  readManifest,
  describe,
} = require('../../src/main/extensions');

const ID = 'abcdefghijklmnopabcdefghijklmnop';

test('extensionIdFromInput accepts ids, store URLs and update URLs', () => {
  assert.equal(extensionIdFromInput(ID), ID);
  assert.equal(extensionIdFromInput(`https://chromewebstore.google.com/detail/name/${ID}`), ID);
  assert.equal(extensionIdFromInput(`https://clients2.google.com/service/update2/crx?x=id%3D${ID}%26uc`), ID);
  assert.equal(extensionIdFromInput('not an id'), null);
  assert.equal(extensionIdFromInput('https://example.com/'), null);
});

test('crxDownloadUrl uses the Chrome update endpoint with a bounded id', () => {
  const url = new URL(crxDownloadUrl(ID));
  assert.equal(url.origin, 'https://clients2.google.com');
  assert.equal(url.pathname, '/service/update2/crx');
  assert.match(url.searchParams.get('x'), /^id=abcdefghijklmnopabcdefghijklmnop&uc$/);
});

test('readManifest validates MV2/MV3 manifests', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gupta-ext-'));
  try {
    fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({
      manifest_version: 2, name: 'Test', version: '1.0', permissions: ['storage'],
    }));
    assert.equal(readManifest(dir).name, 'Test');
    fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({
      manifest_version: 4, name: 'Bad', version: '1.0',
    }));
    assert.throws(() => readManifest(dir), /only MV2 and MV3/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('describe marks MV3 partial and MV2 supported', () => {
  const record = { id: ID, path: '/tmp/ext', profileId: 'default', enabled: true };
  const mv2 = describe(record, { manifest: { manifest_version: 2, name: 'A', version: '1' } });
  const mv3 = describe(record, { manifest: { manifest_version: 3, name: 'B', version: '2' } });
  assert.equal(mv2.mvBadge, 'MV2');
  assert.equal(mv3.mvBadge, 'MV3 Partial');
  assert.match(mv3.warning, /Electron limit/);
});
