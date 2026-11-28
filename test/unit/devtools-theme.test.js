const assert = require('node:assert/strict');
const test = require('node:test');
const { DEVTOOLS_CSS } = require('../../src/main/devtools-theme');

test('DevTools skin follows Gupta Sunrise in both schemes', () => {
  assert.match(DEVTOOLS_CSS, /--color-background: #17130f !important/);
  assert.match(DEVTOOLS_CSS, /--color-accent: #d4ad66 !important/);
  assert.match(DEVTOOLS_CSS, /@media \(prefers-color-scheme: light\)/);
  assert.match(DEVTOOLS_CSS, /--color-background: #f7f0e5 !important/);
  assert.match(DEVTOOLS_CSS, /--color-accent: #805d28 !important/);
});

test('DevTools skin uses Gupta type and rounded controls', () => {
  assert.match(DEVTOOLS_CSS, /--ui-font-family: "Inter"/);
  assert.match(DEVTOOLS_CSS, /--monospace-font-family: "JetBrains Mono"/);
  assert.match(DEVTOOLS_CSS, /border-radius: 8px !important/);
  assert.match(DEVTOOLS_CSS, /border-radius: 999px !important/);
});

test('DevTools skin keeps Chromium update nags hidden', () => {
  assert.match(DEVTOOLS_CSS, /\.experiment-badge\s*\{[^}]*display: none !important/);
  assert.match(DEVTOOLS_CSS, /aria-label="What's new"/);
});
