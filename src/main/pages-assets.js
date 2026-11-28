'use strict';
// Pure gupta:// asset resolution (no Electron): a page's root serves
// <host>.html; any deeper path is a flat file in PAGES_DIR, except the
// virtual strings.js answered with the active language's catalog.
const path = require('path');
const { KNOWN_PAGES } = require('./utility-pages');

// The wallpaper folder is the only served subdirectory; anything else
// deeper than one level is rejected.
function resolvePagesAsset(host, pathname) {
  if (!KNOWN_PAGES.has(host)) return { kind: 'error', status: 404 };
  if (pathname === '/') return { kind: 'file', name: `${host}.html` };
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return { kind: 'error', status: 400 };
  }
  if (decoded.split('/').some((part) => part === '..')) return { kind: 'error', status: 400 };
  let name;
  const bgMatch = /^\/bg\/([\w.-]+)$/.exec(decoded);
  if (bgMatch) {
    name = `bg/${bgMatch[1]}`;
  } else {
    name = path.basename(decoded);
  }
  if (name === 'strings.js') return { kind: 'strings' };
  // Virtual: answered with the selected cursor style (like strings.js).
  if (name === 'cursor.js') return { kind: 'cursor' };
  if (!/^[\w.-]+$/.test(name) && !/^bg\/[\w.-]+$/.test(name)) return { kind: 'error', status: 400 };
  return { kind: 'file', name };
}

module.exports = { resolvePagesAsset };
