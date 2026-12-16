'use strict';

const { webFrame } = require('electron');

const STYLES = `
input[type="color"] {
  border-style: solid !important;
  border-width: 1px !important;
  border-color: rgba(128, 110, 80, 0.42) !important;
  border-radius: 8px !important;
  padding: 2px !important;
  background: #fbf7ef !important;
  box-shadow: 0 1px 0 rgba(0, 0, 0, 0.04) !important;
}
input[type="color"]::-webkit-color-swatch-wrapper { padding: 0 !important; }
input[type="color"]::-webkit-color-swatch { border: none !important; border-radius: 5px !important; }
input[type="color"]:focus-visible { outline: 2px solid #c69a4b !important; outline-offset: 2px !important; }
input[type="checkbox"], input[type="radio"], input[type="range"], progress, meter {
  accent-color: #b98a3d !important;
}
input[type="file"]::file-selector-button {
  margin-right: 8px !important;
  padding: 4px 10px !important;
  border: 1px solid rgba(128, 110, 80, 0.42) !important;
  border-radius: 8px !important;
  background: #f2eadb !important;
  color: #2b2621 !important;
  font: 500 12px/1.2 inherit !important;
  cursor: pointer !important;
}
@media (prefers-color-scheme: dark) {
  input[type="color"] { border-color: #4a4237 !important; background: #1e1b17 !important; }
  input[type="color"]:focus-visible { outline-color: #e2be78 !important; }
  input[type="checkbox"], input[type="radio"], input[type="range"], progress, meter {
    accent-color: #e2be78 !important;
  }
  input[type="file"]::file-selector-button {
    border-color: #4a4237 !important;
    background: #2a251e !important;
    color: #f3ece0 !important;
  }
}

.gupta-cp-host {
  position: fixed !important;
  inset: 0 !important;
  z-index: 2147483647 !important;
  pointer-events: none !important;
}
.gupta-cp-backdrop {
  position: fixed !important;
  inset: 0 !important;
  background: transparent !important;
  pointer-events: auto !important;
}
.gupta-cp-panel {
  --gp-bg: #fbf7ef;
  --gp-ink: #2b2621;
  --gp-dim: #7b7164;
  --gp-line: #e5dbc9;
  --gp-raise: #f2eadb;
  --gp-accent: #b98a3d;
  --gp-accent-ink: #ffffff;
  --gp-danger: #b4413c;
  position: fixed !important;
  box-sizing: border-box !important;
  width: 252px !important;
  padding: 14px !important;
  border-radius: 16px !important;
  border: 1px solid var(--gp-line) !important;
  background: var(--gp-bg) !important;
  color: var(--gp-ink) !important;
  box-shadow: 0 18px 50px -14px rgba(40, 30, 10, 0.5), 0 2px 10px rgba(0, 0, 0, 0.14) !important;
  font: 12px/1.35 Inter, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif !important;
  text-align: left !important;
  letter-spacing: normal !important;
  pointer-events: auto !important;
  user-select: none !important;
  -webkit-user-select: none !important;
}
@media (prefers-color-scheme: dark) {
  .gupta-cp-panel {
    --gp-bg: #201c17;
    --gp-ink: #f3ece0;
    --gp-dim: #a99e8e;
    --gp-line: #3a332a;
    --gp-raise: #2a251e;
    --gp-accent: #e2be78;
    --gp-accent-ink: #241f18;
    --gp-danger: #e07a72;
  }
}
.gupta-cp-sv {
  position: relative !important;
  height: 140px !important;
  border-radius: 10px !important;
  cursor: crosshair !important;
  touch-action: none !important;
  background: linear-gradient(to top, #000, transparent),
    linear-gradient(to right, #fff, hsl(var(--gp-hue, 0) 100% 50%)) !important;
}
.gupta-cp-sv:focus-visible { outline: 2px solid var(--gp-accent) !important; outline-offset: 2px !important; }
.gupta-cp-knob {
  position: absolute !important;
  width: 16px !important;
  height: 16px !important;
  margin: -8px 0 0 -8px !important;
  border: 2px solid #fff !important;
  border-radius: 50% !important;
  box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.3), 0 1px 3px rgba(0, 0, 0, 0.35) !important;
  pointer-events: none !important;
}
.gupta-cp-hue {
  display: block !important;
  width: 100% !important;
  height: 14px !important;
  margin: 12px 0 0 !important;
  padding: 0 !important;
  border: 0 !important;
  border-radius: 999px !important;
  -webkit-appearance: none !important;
  appearance: none !important;
  cursor: pointer !important;
  background: linear-gradient(to right, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00) !important;
}
.gupta-cp-hue::-webkit-slider-thumb {
  -webkit-appearance: none !important;
  width: 16px !important;
  height: 16px !important;
  border: 2px solid #fff !important;
  border-radius: 50% !important;
  background: transparent !important;
  box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.3), 0 1px 3px rgba(0, 0, 0, 0.35) !important;
}
.gupta-cp-row { display: flex !important; align-items: center !important; gap: 8px !important; margin-top: 12px !important; }
.gupta-cp-preview {
  flex: 0 0 auto !important;
  width: 26px !important;
  height: 30px !important;
  border: 1px solid var(--gp-line) !important;
  border-radius: 8px !important;
}
.gupta-cp-hex {
  flex: 1 1 auto !important;
  min-width: 0 !important;
  height: 30px !important;
  box-sizing: border-box !important;
  padding: 0 9px !important;
  border: 1px solid var(--gp-line) !important;
  border-radius: 8px !important;
  background: var(--gp-raise) !important;
  color: var(--gp-ink) !important;
  font: 600 12.5px/1 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace !important;
  text-transform: uppercase !important;
  letter-spacing: 0.02em !important;
}
.gupta-cp-hex:focus { outline: none !important; border-color: var(--gp-accent) !important; }
.gupta-cp-hex[aria-invalid="true"] { border-color: var(--gp-danger) !important; }
.gupta-cp-swatches {
  display: grid !important;
  grid-template-columns: repeat(8, 1fr) !important;
  gap: 6px !important;
  margin-top: 12px !important;
}
.gupta-cp-swatch {
  height: 20px !important;
  padding: 0 !important;
  border: 1px solid rgba(0, 0, 0, 0.14) !important;
  border-radius: 6px !important;
  cursor: pointer !important;
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.25) !important;
}
.gupta-cp-swatch:focus-visible { outline: 2px solid var(--gp-accent) !important; outline-offset: 2px !important; }
.gupta-cp-actions { display: flex !important; justify-content: flex-end !important; gap: 8px !important; margin-top: 12px !important; }
.gupta-cp-btn {
  display: grid !important;
  place-items: center !important;
  width: 32px !important;
  height: 32px !important;
  padding: 0 !important;
  border: 1px solid var(--gp-line) !important;
  border-radius: 9px !important;
  background: var(--gp-raise) !important;
  color: var(--gp-ink) !important;
  cursor: pointer !important;
}
.gupta-cp-btn:hover { background: var(--gp-line) !important; }
.gupta-cp-btn:focus-visible { outline: 2px solid var(--gp-accent) !important; outline-offset: 2px !important; }
.gupta-cp-btn.primary { background: var(--gp-accent) !important; border-color: transparent !important; color: var(--gp-accent-ink) !important; }
.gupta-cp-btn svg { display: block !important; width: 16px !important; height: 16px !important; }
`;

function installGuptaColorPicker() {
  const W = window;
  const D = document;
  if (W.__guptaColorPickerInstalled) return;
  W.__guptaColorPickerInstalled = true;

  const clamp01 = (n) => (n < 0 ? 0 : n > 1 ? 1 : n);
  const make = (tag, cls) => {
    const el = D.createElement(tag);
    if (cls) el.className = cls;
    return el;
  };

  function parseHex(value) {
    if (typeof value !== 'string') return null;
    let t = value.trim().toLowerCase();
    if (t.charAt(0) !== '#') t = '#' + t;
    if (/^#[0-9a-f]{3}$/.test(t)) {
      t = '#' + t[1] + t[1] + t[2] + t[2] + t[3] + t[3];
    }
    return /^#[0-9a-f]{6}$/.test(t) ? t : null;
  }

  function hexToHsv(hex) {
    const r = parseInt(hex.slice(1, 3), 16) / 255;
    const g = parseInt(hex.slice(3, 5), 16) / 255;
    const b = parseInt(hex.slice(5, 7), 16) / 255;
    const max = Math.max(r, g, b);
    const d = max - Math.min(r, g, b);
    let h = 0;
    if (d) {
      if (max === r) h = ((g - b) / d) % 6;
      else if (max === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h *= 60;
      if (h < 0) h += 360;
    }
    return { h, s: max ? d / max : 0, v: max };
  }

  function hsvToHex(h, s, v) {
    const f = (n) => {
      const k = (n + h / 60) % 6;
      return v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
    };
    const to = (x) => {
      const n = Math.round(clamp01(x) * 255).toString(16);
      return n.length < 2 ? '0' + n : n;
    };
    return '#' + to(f(5)) + to(f(3)) + to(f(1));
  }

  function icon(paths) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = D.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    for (const d of paths) {
      const path = D.createElementNS(ns, 'path');
      path.setAttribute('d', d);
      svg.appendChild(path);
    }
    return svg;
  }

  let state = null;
  let dragging = null;

  const currentHex = () => hsvToHex(state.hsv.h, state.hsv.s, state.hsv.v);

  function emit(type) {
    const input = state.input;
    input.value = currentHex();
    input.dispatchEvent(new Event(type, { bubbles: true, composed: true }));
  }

  function paint(syncHex) {
    const hex = currentHex();
    state.sv.style.setProperty('--gp-hue', String(Math.round(state.hsv.h)));
    state.knob.style.left = state.hsv.s * 100 + '%';
    state.knob.style.top = (1 - state.hsv.v) * 100 + '%';
    state.knob.style.background = hex;
    state.preview.style.background = hex;
    state.hue.value = String(Math.round(state.hsv.h));
    if (syncHex !== false) {
      state.hex.value = hex.toUpperCase();
      state.hex.setAttribute('aria-invalid', 'false');
    }
    state.sv.setAttribute(
      'aria-valuetext',
      Math.round(state.hsv.s * 100) + '% saturation, ' +
        Math.round(state.hsv.v * 100) + '% brightness'
    );
  }

  function live(syncHex) {
    paint(syncHex);
    emit('input');
  }

  function fromPointer(event) {
    const rect = state.sv.getBoundingClientRect();
    state.hsv.s = clamp01((event.clientX - rect.left) / (rect.width || 1));
    state.hsv.v = 1 - clamp01((event.clientY - rect.top) / (rect.height || 1));
    live();
  }

  function position() {
    if (!state) return;
    const input = state.input;
    if (!input.isConnected) {
      close(false);
      return;
    }
    const r = input.getBoundingClientRect();
    const pw = state.panel.offsetWidth || 252;
    const ph = state.panel.offsetHeight || 320;
    const m = 10;
    const vw = W.innerWidth;
    const vh = W.innerHeight;
    let left = r.left;
    let top = r.bottom + 8;
    if (top + ph + m > vh) top = r.top - ph - 8;
    if (top < m) top = m;
    if (left + pw + m > vw) left = vw - pw - m;
    if (left < m) left = m;
    state.panel.style.left = Math.round(left) + 'px';
    state.panel.style.top = Math.round(top) + 'px';
  }

  const onViewport = () => position();

  function close(commit) {
    if (!state) return;
    const s = state;
    state = null;
    try {
      if (commit === false) {
        s.input.value = s.original;
        s.input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
      }
      s.input.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    } catch (e) {}
    W.removeEventListener('scroll', onViewport, true);
    W.removeEventListener('resize', onViewport, true);
    if (s.host.parentNode) s.host.parentNode.removeChild(s.host);
    try {
      s.input.focus({ preventScroll: true });
    } catch (e) {}
  }

  function onHexInput() {
    const parsed = parseHex(state.hex.value);
    const long = state.hex.value.replace('#', '').length >= 6;
    state.hex.setAttribute('aria-invalid', String(!parsed && long));
    if (!parsed) return;
    state.hsv = hexToHsv(parsed);
    live(false);
  }

  function onHexKey(event) {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    const parsed = parseHex(state.hex.value);
    if (parsed) {
      state.hsv = hexToHsv(parsed);
      paint(true);
      emit('input');
    }
    state.hex.blur();
  }

  function open(input) {
    if (state) close(true);
    const original = input.value;
    const value = parseHex(original) || '#000000';

    const host = make('div', 'gupta-cp-host');
    const backdrop = make('div', 'gupta-cp-backdrop');
    const panel = make('div', 'gupta-cp-panel');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-label', 'Color picker');

    const sv = make('div', 'gupta-cp-sv');
    sv.tabIndex = 0;
    sv.setAttribute('role', 'slider');
    sv.setAttribute('aria-label', 'Saturation and brightness');
    const knob = make('span', 'gupta-cp-knob');
    sv.appendChild(knob);

    const hue = make('input', 'gupta-cp-hue');
    hue.type = 'range';
    hue.min = '0';
    hue.max = '359';
    hue.step = '1';
    hue.setAttribute('aria-label', 'Hue');

    const row = make('div', 'gupta-cp-row');
    const preview = make('span', 'gupta-cp-preview');
    const hex = make('input', 'gupta-cp-hex');
    hex.type = 'text';
    hex.maxLength = 7;
    hex.spellcheck = false;
    hex.autocomplete = 'off';
    hex.setAttribute('aria-label', 'Hex color');
    row.append(preview, hex);

    const swatches = make('div', 'gupta-cp-swatches');
    const presets = ['#111111', '#d4ad66', '#4c8bf5', '#e0575b', '#3fb27f', '#8b5cf6', '#f59e0b', '#0ea5e9'];
    for (const color of presets) {
      const swatch = make('button', 'gupta-cp-swatch');
      swatch.type = 'button';
      swatch.style.background = color;
      swatch.setAttribute('aria-label', color);
      swatch.addEventListener('click', () => {
        if (!state) return;
        state.hsv = hexToHsv(color);
        live();
      });
      swatches.appendChild(swatch);
    }

    const actions = make('div', 'gupta-cp-actions');
    if (typeof W.EyeDropper === 'function') {
      const pick = make('button', 'gupta-cp-btn');
      pick.type = 'button';
      pick.setAttribute('aria-label', 'Pick a color from the page');
      pick.appendChild(icon([
        'M2 22l1-1h3l9-9',
        'M3 21v-3l9-9',
        'm15 6 3.4-3.4a2.1 2.1 0 0 1 3 3L18 9l.4.4a2.1 2.1 0 1 1-3 3l-3.8-3.8a2.1 2.1 0 1 1 3-3l.4.4Z',
      ]));
      pick.addEventListener('click', () => {
        try {
          new W.EyeDropper().open().then((result) => {
            const parsed = parseHex(result && result.sRGBHex);
            if (parsed && state) {
              state.hsv = hexToHsv(parsed);
              live();
            }
          }).catch(() => {});
        } catch (e) {}
      });
      actions.appendChild(pick);
    }
    const done = make('button', 'gupta-cp-btn primary');
    done.type = 'button';
    done.setAttribute('aria-label', 'Done');
    done.appendChild(icon(['M20 6 9 17l-5-5']));
    done.addEventListener('click', () => close(true));
    actions.appendChild(done);

    panel.append(sv, hue, row, swatches, actions);
    host.append(backdrop, panel);
    (D.documentElement || D.body).appendChild(host);

    state = {
      input,
      original,
      hsv: hexToHsv(value),
      host,
      panel,
      sv,
      knob,
      hue,
      hex,
      preview,
    };

    paint();
    backdrop.addEventListener('click', () => {
      if (state) close(true);
    });
    sv.addEventListener('pointerdown', (event) => {
      dragging = event.pointerId;
      if (sv.setPointerCapture) sv.setPointerCapture(event.pointerId);
      if (sv.focus) sv.focus();
      fromPointer(event);
    });
    sv.addEventListener('pointermove', (event) => {
      if (dragging === event.pointerId) fromPointer(event);
    });
    const end = (event) => {
      if (dragging !== event.pointerId) return;
      dragging = null;
      emit('change');
    };
    sv.addEventListener('pointerup', end);
    sv.addEventListener('pointercancel', end);
    sv.addEventListener('keydown', (event) => {
      const step = event.shiftKey ? 0.1 : 0.01;
      const delta = {
        ArrowLeft: ['s', -step],
        ArrowRight: ['s', step],
        ArrowDown: ['v', -step],
        ArrowUp: ['v', step],
      }[event.key];
      if (!delta) return;
      event.preventDefault();
      state.hsv[delta[0]] = clamp01(state.hsv[delta[0]] + delta[1]);
      live();
    });
    hue.addEventListener('input', () => {
      state.hsv.h = Number(hue.value);
      live();
    });
    hue.addEventListener('change', () => emit('change'));
    hex.addEventListener('input', onHexInput);
    hex.addEventListener('change', () => paint(true));
    hex.addEventListener('keydown', onHexKey);

    W.addEventListener('scroll', onViewport, true);
    W.addEventListener('resize', onViewport, true);
    position();
    requestAnimationFrame(position);
    hex.focus();
    hex.select();
  }

  function onDocClick(event) {
    const path = event.composedPath ? event.composedPath() : [];
    for (let i = 0; i < path.length; i += 1) {
      const node = path[i];
      if (node && node.tagName === 'INPUT' && node.type === 'color') {
        event.preventDefault();
        event.stopImmediatePropagation();
        open(node);
        return;
      }
    }
  }

  function onDocKey(event) {
    if (!state) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close(false);
      return;
    }
    if (event.key !== 'Tab') return;
    const focusables = state.panel.querySelectorAll('button, input, [tabindex="0"]');
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = D.activeElement;
    if (event.shiftKey && (active === first || !state.panel.contains(active))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (active === last || !state.panel.contains(active))) {
      event.preventDefault();
      first.focus();
    }
  }

  function patchShowPicker() {
    const proto = W.HTMLInputElement && W.HTMLInputElement.prototype;
    if (!proto || typeof proto.showPicker !== 'function' || proto.showPicker.__guptaTheme) {
      return;
    }
    const native = proto.showPicker;
    const wrapped = function () {
      if (this && this.tagName === 'INPUT' && this.type === 'color') {
        open(this);
        return;
      }
      return native.apply(this, arguments);
    };
    wrapped.__guptaTheme = true;
    try {
      proto.showPicker = wrapped;
    } catch (e) {}
  }

  patchShowPicker();
  D.addEventListener('click', onDocClick, true);
  D.addEventListener('keydown', onDocKey, true);
}

if (window.location.protocol === 'http:' || window.location.protocol === 'https:') {
  webFrame.insertCSS(STYLES, { cssOrigin: 'user' });
  webFrame.executeJavaScript('(' + installGuptaColorPicker.toString() + ')();', true).catch(() => {});
}
