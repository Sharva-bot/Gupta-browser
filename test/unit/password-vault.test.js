'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');

const vault = require('../../src/main/password-vault');

function entry(overrides = {}) {
  return {
    id: 'a1',
    title: 'Example',
    username: 'me@example.com',
    password: 'correct horse battery staple',
    url: 'https://www.example.com/login',
    ...overrides,
  };
}

test('hostForUrl accepts only http(s) and lowercases the host', () => {
  assert.equal(vault.hostForUrl('https://WWW.Example.com/a'), 'www.example.com');
  assert.equal(vault.hostForUrl('http://localhost:8080/'), 'localhost');
  assert.equal(vault.hostForUrl('file:///etc/passwd'), '');
  assert.equal(vault.hostForUrl('javascript:alert(1)'), '');
  assert.equal(vault.hostForUrl('not a url'), '');
});

test('findMatches prefers exact hosts and never guesses public suffixes', () => {
  const entries = vault.sanitizeEntries([
    entry({ id: 'a', url: 'https://example.com/login' }),
    entry({ id: 'b', url: 'https://accounts.example.com/login' }),
    entry({ id: 'c', url: 'https://evil-example.com/login' }),
  ]);

  assert.deepEqual(vault.findMatches(entries, 'https://example.com/x').map((e) => e.id), ['a']);
  assert.deepEqual(
    vault.findMatches(entries, 'https://accounts.example.com/x').map((e) => e.id),
    ['a', 'b']
  );
  assert.deepEqual(vault.findMatches(entries, 'https://evil-example.com/x').map((e) => e.id), ['c']);
  assert.deepEqual(vault.findMatches(entries, 'https://sub.accounts.example.com/x').map((e) => e.id), ['a', 'b']);
});

test('sanitizeEntry requires a password and an http(s) URL, and bounds fields', () => {
  assert.equal(vault.sanitizeEntry(entry({ password: '' })), null);
  assert.equal(vault.sanitizeEntry(entry({ url: 'ftp://example.com' })), null);
  assert.equal(vault.sanitizeEntry(null), null);

  const long = vault.sanitizeEntry(entry({ username: 'u'.repeat(5000), title: '' }));
  assert.equal(long.username.length, vault.MAX_FIELD_LENGTH);
  assert.equal(long.title, 'www.example.com');
  assert.equal(long.host, 'www.example.com');
});

test('upsertEntry inserts once, then updates in place without losing createdAt', () => {
  const first = vault.upsertEntry([], entry());
  assert.equal(first.entries.length, 1);
  assert.equal(first.entry.id, 'a1');

  const second = vault.upsertEntry(first.entries, entry({ password: 'rotated', title: 'Renamed' }));
  assert.equal(second.entries.length, 1);
  assert.equal(second.entry.password, 'rotated');
  assert.equal(second.entry.title, 'Renamed');
  assert.equal(second.entry.createdAt, first.entry.createdAt);
});

test('upsertEntry refuses new entries past the cap and removeEntry is exact', () => {
  let entries = [];
  for (let i = 0; i < vault.MAX_ENTRIES + 5; i += 1) {
    entries = vault.upsertEntry(entries, entry({ id: `id-${i}` })).entries;
  }
  assert.equal(entries.length, vault.MAX_ENTRIES);

  const removed = vault.removeEntry(entries, 'id-0');
  assert.equal(removed.removed, true);
  assert.equal(removed.entries.length, vault.MAX_ENTRIES - 1);
  assert.equal(vault.removeEntry(removed.entries, 'missing').removed, false);
});

test('sealEntries and openEntries round-trip through AES-256-GCM', () => {
  const key = vault.newKey();
  const entries = vault.sanitizeEntries([entry(), entry({ id: 'b2', url: 'https://other.test/' })]);
  const sealed = vault.sealEntries(entries, key);

  assert.equal(sealed.version, vault.VAULT_VERSION);
  assert.equal(typeof sealed.iv, 'string');
  assert.equal(typeof sealed.tag, 'string');
  assert.equal(typeof sealed.data, 'string');

  const opened = vault.openEntries(sealed, key);
  assert.equal(opened.length, 2);
  assert.equal(opened[0].password, entries[0].password);
  assert.equal(opened[1].host, 'other.test');
});

test('openEntries fails closed on a wrong key, tampering, or an unknown version', () => {
  const key = vault.newKey();
  const sealed = vault.sealEntries([entry()], key);

  assert.throws(() => vault.openEntries(sealed, vault.newKey()));
  assert.throws(() => vault.openEntries({ ...sealed, data: Buffer.from('nope').toString('base64') }, key));
  assert.throws(() => vault.openEntries({ ...sealed, version: 99 }, key));
});
