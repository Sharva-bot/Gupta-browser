'use strict';

// Selectable mouse cursors (Settings → Customize). This is the single source
// for the settings enum, the chrome-scheme asset allowlist, and the PNG names
// the generator (scripts/build-cursors.mjs) writes. Pure data, no Electron.

// 'system' keeps the OS cursor; the others ship the Gupta cursor set.
const CURSOR_STYLES = ['system', 'ink', 'snow', 'sunrise'];

// Pointer states, in the same order the generator writes them. `css` is the
// native fallback keyword; `hotspot` is [x, y] on the 32px grid the generator
// authors. Keep both in sync with scripts/build-cursors.mjs and the cursor
// rules in styles.css / pages.css.
const CURSOR_STATES = [
  { id: 'default', css: 'default', hotspot: [4, 2] },
  { id: 'pointer', css: 'pointer', hotspot: [12, 3] },
  { id: 'text', css: 'text', hotspot: [16, 16] },
  { id: 'crosshair', css: 'crosshair', hotspot: [16, 16] },
  { id: 'grab', css: 'grab', hotspot: [16, 10] },
  { id: 'grabbing', css: 'grabbing', hotspot: [16, 12] },
  { id: 'col-resize', css: 'col-resize', hotspot: [16, 16] },
  { id: 'row-resize', css: 'row-resize', hotspot: [16, 16] },
  { id: 'wait', css: 'wait', hotspot: [16, 16] },
  { id: 'not-allowed', css: 'not-allowed', hotspot: [16, 16] },
];

const CURSOR_IMAGE_STYLES = CURSOR_STYLES.filter((style) => style !== 'system');

// Chrome-scheme paths (served relative to the renderer directory) for every
// shipped cursor PNG, so gupta-chrome://index/ and gupta:// can load them.
const CURSOR_ASSET_PATHS = CURSOR_IMAGE_STYLES.flatMap(
  (style) => CURSOR_STATES.map((state) => `/pages/cursor-${style}-${state.id}.png`),
);

module.exports = {
  CURSOR_STYLES,
  CURSOR_STATES,
  CURSOR_IMAGE_STYLES,
  CURSOR_ASSET_PATHS,
};
