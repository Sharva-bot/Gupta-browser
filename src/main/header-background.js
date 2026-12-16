'use strict';
// The user's header background image lives beside their profile so it survives
// relaunches. Only one is kept: saving replaces every previous file. The chrome
// strip loads it through the gupta-chrome protocol, which re-checks this
// directory on every request, so a deleted file simply falls back to the theme.
const fs = require('node:fs');
const path = require('node:path');
const { sniff, MAX_IMAGE_BYTES } = require('./image-documents');

const PREFIX = 'header-background.';

function resolve(userData) {
  let names;
  try {
    names = fs.readdirSync(userData);
  } catch {
    return null;
  }
  for (const name of names) {
    if (!name.startsWith(PREFIX)) continue;
    const full = path.join(userData, name);
    try {
      const stat = fs.statSync(full);
      if (!stat.isFile() || stat.size === 0 || stat.size > MAX_IMAGE_BYTES) continue;
    } catch {
      continue;
    }
    return { path: full };
  }
  return null;
}

function clear(userData) {
  let names;
  try {
    names = fs.readdirSync(userData);
  } catch {
    return;
  }
  for (const name of names) {
    if (!name.startsWith(PREFIX)) continue;
    try {
      fs.rmSync(path.join(userData, name), { force: true });
    } catch {
      // A failed removal leaves the old file in place; saving overwrites it.
    }
  }
}

function save(userData, sourcePath) {
  let fd = null;
  try {
    const stat = fs.statSync(sourcePath);
    if (!stat.isFile() || stat.size === 0) return { error: 'empty' };
    if (stat.size > MAX_IMAGE_BYTES) return { error: 'too-large' };
    fd = fs.openSync(sourcePath, 'r');
    const head = Buffer.alloc(16);
    fs.readSync(fd, head, 0, head.length, 0);
    fs.closeSync(fd);
    fd = null;
    const type = sniff(head);
    if (!type) return { error: 'unsupported' };
    clear(userData);
    const dest = path.join(userData, `${PREFIX}${type.ext}`);
    fs.copyFileSync(sourcePath, dest);
    return { ok: true, ext: type.ext };
  } catch {
    return { error: 'unreadable' };
  } finally {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch {
        // Already closed.
      }
    }
  }
}

module.exports = { resolve, save, clear };
