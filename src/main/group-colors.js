'use strict';

// Shared palette for tab group colors. Pure data — no electron require —
// so settings/contract/session code and the unit tests can all lift it.
// ids are stable identifiers (persisted in session.json, workspace captures
// and closed-tab entries); the hex values that renderers paint with live in
// styles.css/pages.css under --group-color-<id>.

const GROUP_COLOR_IDS = Object.freeze([
  'grey', 'blue', 'teal', 'green', 'yellow', 'orange', 'red', 'pink', 'purple',
]);

const DEFAULT_GROUP_COLOR = 'grey';

function isGroupColorId(value) {
  return typeof value === 'string' && GROUP_COLOR_IDS.includes(value);
}

/** Deterministic starting color for a new group: spread differently-named
 * groups across the palette by name hash instead of stacking them all on
 * grey. Explicit re-coloring via setGroupColor always wins. */
function groupColorForName(name) {
  const hash = String(name ?? '')
    .split('')
    .reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) | 0, 0);
  const index = Math.abs(hash) % GROUP_COLOR_IDS.length;
  return GROUP_COLOR_IDS[index];
}

/** Sanitize a stored/mutated group record's color field in place-safe style:
 * returns a valid id, falling back when the value is absent or retired. */
function cleanGroupColor(value) {
  return isGroupColorId(value) ? value : null;
}

module.exports = { GROUP_COLOR_IDS, DEFAULT_GROUP_COLOR, isGroupColorId, groupColorForName, cleanGroupColor };
