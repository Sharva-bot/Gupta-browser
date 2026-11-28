// Applies main's chrome-appearance projection: the glass material mode, the
// Settings → Customize sliders, and the accent color. Both trusted chrome
// documents (strip and overlay) include this script and call apply() from their
// tabs:updated handlers, so every surface moves in the same frame as the
// payload that changed it.
(() => {
  'use strict';

  const MODES = new Set(['frosted']);
  const CURSORS = new Set(['system', 'ink', 'snow', 'sunrise']);
  const hex3 = /^#[0-9a-fA-F]{3}$/;
  const hex6 = /^#[0-9a-fA-F]{6}$/;

  // [css variable, min, max] in the settings' own units. A value at its neutral
  // (100 for the factors, 17 for the radius) reproduces the exact approved
  // material; anything else scales around it. Out-of-range or non-numeric
  // values fall back to the neutral before they reach the stylesheet.
  const FACTORS = {
    glassStrength: ['--glass-strength', 0, 100],
    chromeOpacity: ['--glass-opacity', 0, 100],
    chromeGlow: ['--glass-glow', 0, 100],
    chromeDensity: ['--chrome-density', 80, 120],
  };

  function clamp(value, min, max, fallback) {
    if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
    return Math.min(max, Math.max(min, value));
  }

  function apply(payload) {
    const root = document.documentElement;
    const mode = MODES.has(payload?.chromeAppearance) ? payload.chromeAppearance : 'frosted';
    root.dataset.appearance = mode;

    const custom = payload?.chromeCustomization ?? {};
    for (const [key, [prop, min, max]] of Object.entries(FACTORS)) {
      const pct = clamp(custom[key], min, max, 100);
      root.style.setProperty(prop, String(pct / 100));
    }
    // Radius is a pixel value, not a factor.
    const radius = clamp(custom.chromeRadius, 0, 40, 17);
    root.style.setProperty('--chrome-radius', `${radius}px`);

    // Selected mouse cursor; the stylesheet keys its cursor rules off
    // [data-cursor], and 'system' falls back to the OS cursor.
    const cursor = CURSORS.has(payload?.cursorStyle) ? payload.cursorStyle : 'system';
    root.dataset.cursor = cursor;

    const accent = typeof payload?.accentColor === 'string'
      && (hex3.test(payload.accentColor) || hex6.test(payload.accentColor))
      ? payload.accentColor
      : null;
    if (accent) root.style.setProperty('--accent-user', accent);
    else root.style.removeProperty('--accent-user');
  }

  window.blancChromeAppearance = Object.freeze({ apply });
})();
