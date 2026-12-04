'use strict';
// Bounded, in-memory registry of PDFs chosen through a native dialog. A page
// never receives a file path: it gets an opaque id and fetches the bytes from
// a host-guarded gupta://pdf/document/<id> route served by main.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const MAX_PDF_BYTES = 64 * 1024 * 1024;
const MAX_DOCUMENTS = 8;
const documents = new Map();
let touchClock = 0;

function validatePdf({ name, data }) {
  if (typeof name !== 'string' || !/\.pdf$/i.test(name)) return { error: 'not-pdf' };
  if (!Buffer.isBuffer(data) && !(data instanceof Uint8Array)) return { error: 'invalid' };
  if (!data.length) return { error: 'empty' };
  if (data.length > MAX_PDF_BYTES) return { error: 'too-large' };
  // Some producers prepend a UTF-8 BOM or whitespace before the header.
  const header = Buffer.from(data.subarray(0, Math.min(1024, data.length))).toString('latin1');
  if (!header.includes('%PDF-')) return { error: 'not-pdf' };
  return { ok: true };
}

function register({ name, data }) {
  const checked = validatePdf({ name, data });
  if (!checked.ok) return checked;
  if (documents.size >= MAX_DOCUMENTS) {
    const oldest = [...documents.entries()].sort((a, b) => a[1].touched - b[1].touched)[0];
    if (oldest) documents.delete(oldest[0]);
  }
  const id = crypto.randomUUID();
  documents.set(id, {
    data: Buffer.from(data),
    name: path.basename(name),
    touched: ++touchClock,
  });
  return { ok: true, id };
}

function read(id) {
  if (typeof id !== 'string' || !/^[\w-]{1,64}$/.test(id)) return null;
  const document = documents.get(id);
  if (!document) return null;
  document.touched = ++touchClock;
  return { data: document.data, name: document.name };
}

async function openDialog({ parent, title } = {}) {
  const { dialog } = require('electron');
  const picked = await dialog.showOpenDialog(parent ?? undefined, {
    title: title || 'Open PDF',
    filters: [{ name: 'PDF', extensions: ['pdf'] }],
    properties: ['openFile'],
  });
  if (picked.canceled || !picked.filePaths.length) return { cancelled: true };
  const filePath = path.resolve(picked.filePaths[0]);
  try {
    const stat = await fs.promises.stat(filePath);
    if (!stat.isFile() || stat.size > MAX_PDF_BYTES) return { error: 'unreadable' };
    const data = await fs.promises.readFile(filePath);
    return register({ name: path.basename(filePath), data });
  } catch {
    return { error: 'unreadable' };
  }
}

module.exports = { MAX_PDF_BYTES, MAX_DOCUMENTS, validatePdf, register, read, openDialog };
