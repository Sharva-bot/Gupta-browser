'use strict';

// Pure sealed-vault model. Electron owns the key: callers pass an AES-256 key
// that is itself wrapped by safeStorage, so this module never touches disk and
// stays unit-testable. Entries never cross renderer IPC; only the service layer
// projects metadata.

const crypto = require('node:crypto');

const VAULT_VERSION = 1;
const KEY_BYTES = 32;
const IV_BYTES = 12;
const MAX_ENTRIES = 500;
const MAX_FIELD_LENGTH = 2048;

function newKey() {
  return crypto.randomBytes(KEY_BYTES);
}

function clip(value) {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, MAX_FIELD_LENGTH);
}

function parseHttpUrl(input) {
  if (typeof input !== 'string' || !input.trim()) return null;
  let url;
  try {
    url = new URL(input.trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  return url;
}

function hostForUrl(input) {
  return parseHttpUrl(input)?.hostname.toLowerCase() ?? '';
}

function sanitizeEntry(input) {
  if (!input || typeof input !== 'object') return null;
  const url = parseHttpUrl(input.url);
  const password = clip(input.password);
  if (!url || !password) return null;
  return {
    id: typeof input.id === 'string' && input.id ? input.id.slice(0, 64) : crypto.randomUUID(),
    title: clip(input.title) || url.hostname,
    username: clip(input.username),
    password,
    url: url.href,
    host: url.hostname.toLowerCase(),
    createdAt: Number.isFinite(input.createdAt) ? input.createdAt : Date.now(),
    updatedAt: Number.isFinite(input.updatedAt) ? input.updatedAt : Date.now(),
  };
}

function sanitizeEntries(input) {
  if (!Array.isArray(input)) return [];
  const seen = new Set();
  const out = [];
  for (const raw of input) {
    const entry = sanitizeEntry(raw);
    if (!entry || seen.has(entry.id)) continue;
    seen.add(entry.id);
    out.push(entry);
    if (out.length >= MAX_ENTRIES) break;
  }
  return out;
}

/** Exact host first, then a stored registrable host that owns the target as a
 * subdomain. Deliberately avoids guessing public suffixes. */
function hostMatches(storedHost, targetHost) {
  if (!storedHost || !targetHost) return false;
  return targetHost === storedHost || targetHost.endsWith(`.${storedHost}`);
}

function findMatches(entries, targetUrl) {
  const targetHost = hostForUrl(targetUrl);
  if (!targetHost) return [];
  return (Array.isArray(entries) ? entries : [])
    .filter((entry) => hostMatches(entry.host, targetHost))
    .map((entry) => ({ id: entry.id, title: entry.title, username: entry.username, host: entry.host }));
}

function upsertEntry(entries, input) {
  const entry = sanitizeEntry(input);
  if (!entry) return { entries: sanitizeEntries(entries), entry: null };
  const next = sanitizeEntries(entries);
  const index = next.findIndex((candidate) => candidate.id === entry.id);
  if (index >= 0) {
    next[index] = { ...entry, createdAt: next[index].createdAt, updatedAt: Date.now() };
    return { entries: next, entry: next[index] };
  }
  if (next.length >= MAX_ENTRIES) return { entries: next, entry: null };
  next.push({ ...entry, createdAt: Date.now(), updatedAt: Date.now() });
  return { entries: next, entry: next[next.length - 1] };
}

function removeEntry(entries, id) {
  const list = sanitizeEntries(entries);
  const next = list.filter((entry) => entry.id !== id);
  return { entries: next, removed: next.length !== list.length };
}

function sealEntries(entries, key, { iv = crypto.randomBytes(IV_BYTES) } = {}) {
  if (!Buffer.isBuffer(key) || key.length !== KEY_BYTES) throw new Error('password vault key must be 32 bytes');
  if (!Buffer.isBuffer(iv) || iv.length !== IV_BYTES) throw new Error('password vault iv must be 12 bytes');
  const plaintext = Buffer.from(JSON.stringify(sanitizeEntries(entries)), 'utf8');
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  return {
    version: VAULT_VERSION,
    iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
    data: data.toString('base64'),
  };
}

function openEntries(payload, key) {
  if (!payload || typeof payload !== 'object' || payload.version !== VAULT_VERSION) {
    throw new Error('unsupported password vault payload');
  }
  if (!Buffer.isBuffer(key) || key.length !== KEY_BYTES) throw new Error('password vault key must be 32 bytes');
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    key,
    Buffer.from(String(payload.iv ?? ''), 'base64')
  );
  decipher.setAuthTag(Buffer.from(String(payload.tag ?? ''), 'base64'));
  const plaintext = Buffer.concat([
    decipher.update(Buffer.from(String(payload.data ?? ''), 'base64')),
    decipher.final(),
  ]).toString('utf8');
  return sanitizeEntries(JSON.parse(plaintext));
}

module.exports = {
  VAULT_VERSION,
  KEY_BYTES,
  IV_BYTES,
  MAX_ENTRIES,
  MAX_FIELD_LENGTH,
  newKey,
  hostForUrl,
  sanitizeEntry,
  sanitizeEntries,
  hostMatches,
  findMatches,
  upsertEntry,
  removeEntry,
  sealEntries,
  openEntries,
};
