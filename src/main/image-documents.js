'use strict';
// Bounded registry for images chosen in a native dialog. Renderers receive an
// opaque id and fetch bytes from a host-guarded gupta://image/file/<id> route;
// they never learn a file path and never write files themselves.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const MAX_IMAGE_BYTES = 32 * 1024 * 1024;
const MAX_IMAGES = 8;
const images = new Map();

const TYPES = [
  { ext: 'png', mime: 'image/png', match: (b) => b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) },
  { ext: 'jpg', mime: 'image/jpeg', match: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { ext: 'jpeg', mime: 'image/jpeg', match: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { ext: 'gif', mime: 'image/gif', match: (b) => ['GIF87a', 'GIF89a'].includes(b.subarray(0, 6).toString('ascii')) },
  { ext: 'webp', mime: 'image/webp', match: (b) => b.subarray(0, 4).toString('ascii') === 'RIFF' && b.subarray(8, 12).toString('ascii') === 'WEBP' },
  { ext: 'bmp', mime: 'image/bmp', match: (b) => b.subarray(0, 2).toString('ascii') === 'BM' },
];

function sniff(bytes) {
  return TYPES.find((type) => type.match(bytes)) ?? null;
}

function validateImage({ name, data }) {
  if (typeof name !== 'string') return { error: 'invalid' };
  const extension = path.extname(name).slice(1).toLowerCase();
  if (!TYPES.some((type) => type.ext === extension)) return { error: 'unsupported' };
  if (!Buffer.isBuffer(data) && !(data instanceof Uint8Array)) return { error: 'invalid' };
  if (!data.length) return { error: 'empty' };
  if (data.length > MAX_IMAGE_BYTES) return { error: 'too-large' };
  const bytes = Buffer.from(data);
  const type = sniff(bytes);
  if (!type) return { error: 'unsupported' };
  return { ok: true, mime: type.mime };
}

function register({ name, data }) {
  const checked = validateImage({ name, data });
  if (!checked.ok) return checked;
  if (images.size >= MAX_IMAGES) {
    const oldest = [...images.entries()].sort((a, b) => a[1].touched - b[1].touched)[0];
    if (oldest) images.delete(oldest[0]);
  }
  const id = crypto.randomUUID();
  images.set(id, {
    data: Buffer.from(data),
    name: path.basename(name),
    mime: checked.mime,
    touched: Date.now(),
  });
  return { ok: true, id };
}

function read(id) {
  if (typeof id !== 'string' || !/^[\w-]{1,64}$/.test(id)) return null;
  const image = images.get(id);
  if (!image) return null;
  image.touched = Date.now();
  return { data: image.data, name: image.name, mime: image.mime };
}

async function openDialog({ parent, title } = {}) {
  const { dialog } = require('electron');
  const picked = await dialog.showOpenDialog(parent ?? undefined, {
    title: title || 'Open Image',
    filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'] }],
    properties: ['openFile'],
  });
  if (picked.canceled || !picked.filePaths.length) return { cancelled: true };
  const filePath = path.resolve(picked.filePaths[0]);
  try {
    const stat = await fs.promises.stat(filePath);
    if (!stat.isFile() || stat.size > MAX_IMAGE_BYTES) return { error: 'unreadable' };
    const data = await fs.promises.readFile(filePath);
    return register({ name: path.basename(filePath), data });
  } catch {
    return { error: 'unreadable' };
  }
}

module.exports = { MAX_IMAGE_BYTES, MAX_IMAGES, sniff, validateImage, register, read, openDialog };
