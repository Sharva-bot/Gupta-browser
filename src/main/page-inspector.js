// Pure policy behind the pill's eyedropper and font-identifier buttons,
// extracted so it's unit-testable without Electron (main.js reaches settings,
// which needs electron's `app`). Same pattern as view-source.js,
// external-protocols.js, and utility-pages.js.
//
// The page-side half lives here as a self-contained function that main stringifies
// into an isolated world. It owns the crosshair, the tooltip, and the pick; main
// only ever receives the finished string, so clipboard access never crosses into
// page script.

// 1001 is 1Password fill and 1002 is Dark Reader; the picker owns the next
// slot so page worlds never share globals.
const PAGE_INSPECTOR_WORLD_ID = 1003;

const INSPECTOR_MODES = Object.freeze(['color', 'font']);

/** Pages the inspector may run on. `gupta://` surfaces and devtools documents
 * belong to the app, not to a site, and have nothing meaningful to sample. */
function isInspectablePage(url) {
  try {
    const { protocol } = new URL(url);
    return protocol === 'http:' || protocol === 'https:' || protocol === 'file:';
  } catch {
    return false;
  }
}

/**
 * The page-side picker. Self-contained on purpose: it is stringified into the
 * isolated world, so it must not close over anything in this module. It returns
 * a promise resolving to `{ value, kind }` or null when the user cancels.
 *
 * The host is pointer-events:none and lives in a closed shadow root, so page CSS
 * cannot restyle it and it cannot swallow the events used to sample elements.
 * Escape, right-click, and another pick call all cancel.
 */
function pageInspector(mode) {
  const HOST_ID = '__blanc_page_inspector__';
  const prior = document.getElementById(HOST_ID);
  if (prior) prior.dispatchEvent(new Event('blanc-inspector-cancel', { bubbles: true }));

  const COLOR = mode === 'color';
  const host = document.createElement('div');
  host.id = HOST_ID;
  host.style.cssText = 'all:initial;position:fixed;inset:0;z-index:2147483647;pointer-events:none;';


  let shadow;
  try {
    shadow = host.attachShadow({ mode: 'closed' });
  } catch {
    shadow = host.attachShadow({ mode: 'open' });
  }

  const style = document.createElement('style');
  style.textContent = [
    '.tip{position:fixed;top:0;left:0;display:flex;gap:10px;align-items:center;',
    'max-width:320px;padding:9px 12px;border-radius:12px;',
    "font:500 12px/1.35 ui-sans-serif,-apple-system,'Segoe UI',sans-serif;",
    'color:#f7f7f8;background:rgba(20,21,26,.94);',
    'box-shadow:0 10px 30px rgba(0,0,0,.35),0 0 0 1px rgba(255,255,255,.08);',
    'backdrop-filter:blur(8px);white-space:nowrap;will-change:transform}',
    '.tip[hidden]{display:none}',
    '.swatch{flex:none;width:26px;height:26px;border-radius:8px;',
    'box-shadow:inset 0 0 0 1px rgba(255,255,255,.22)}',
    '.sample{flex:none;min-width:26px;font-size:22px;line-height:1;text-align:center}',
    '.meta{display:flex;flex-direction:column;gap:2px;min-width:0}',
    '.value{font-weight:600;overflow:hidden;text-overflow:ellipsis}',
    '.detail{opacity:.68;font-size:11px;overflow:hidden;text-overflow:ellipsis}',
    '.ok{color:#7ee2a8}',
  ].join('');

  const tip = document.createElement('div');
  tip.className = 'tip';
  tip.hidden = true;
  shadow.append(style, tip);
  document.documentElement.appendChild(host);

  const cursorStyle = document.createElement('style');
  cursorStyle.textContent = 'html,html *{cursor:crosshair!important;-webkit-user-select:none!important;user-select:none!important}';
  document.documentElement.appendChild(cursorStyle);

  const parse = (value) => {
    const match = /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+))?\s*\)/i.exec(value || '');
    if (!match) return null;
    return {
      r: Number(match[1]),
      g: Number(match[2]),
      b: Number(match[3]),
      a: match[4] === undefined ? 1 : Number(match[4]),
    };
  };

  const hex = (c) => (
    '#' + [c.r, c.g, c.b]
      .map((part) => Math.round(Math.max(0, Math.min(255, part))).toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );

  const effectiveBackground = (element) => {
    for (let node = element; node; node = node.parentElement) {
      const color = parse(getComputedStyle(node).backgroundColor);
      if (color && color.a > 0.01) return color;
    }
    return matchMedia('(prefers-color-scheme: dark)').matches
      ? { r: 0, g: 0, b: 0, a: 1 }
      : { r: 255, g: 255, b: 255, a: 1 };
  };

  const add = (tag, className, text) => {
    const el = document.createElement(tag);
    el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
  };

  let settle = null;
  let finished = false;

  const cleanup = () => {
    document.removeEventListener('pointermove', onMove, true);
    document.removeEventListener('pointerdown', onDown, true);
    document.removeEventListener('click', onPick, true);
    document.removeEventListener('keydown', onKey, true);
    document.removeEventListener('contextmenu', onCancel, true);
    document.removeEventListener('blanc-inspector-cancel', onCancel, true);
    cursorStyle.remove();
    host.remove();
  };

  const finish = (value) => {
    if (finished) return;
    finished = true;
    document.removeEventListener('pointermove', onMove, true);
    document.removeEventListener('pointerdown', onDown, true);
    document.removeEventListener('click', onPick, true);
    document.removeEventListener('keydown', onKey, true);
    document.removeEventListener('contextmenu', onCancel, true);
    document.removeEventListener('blanc-inspector-cancel', onCancel, true);
    tip.replaceChildren(add('span', 'value ok', `\u2713 ${value}`));
    tip.hidden = false;
    setTimeout(cleanup, 700);
    settle({ value, kind: mode });
  };

  const cancel = () => {
    if (finished) return;
    finished = true;
    cleanup();
    settle(null);
  };

  const place = (x, y) => {
    const width = tip.offsetWidth;
    const height = tip.offsetHeight;
    let left = x + 18;
    let top = y + 20;
    if (left + width > innerWidth - 8) left = x - width - 18;
    if (top + height > innerHeight - 8) top = y - height - 20;
    tip.style.transform = `translate(${Math.max(8, left)}px,${Math.max(8, top)}px)`;
  };

  const inspect = (event) => {
    const element = document.elementFromPoint(event.clientX, event.clientY);
    if (!element) return null;
    const computed = getComputedStyle(element);
    if (COLOR) {
      const background = effectiveBackground(element);
      const value = background.a < 0.999
        ? `rgba(${Math.round(background.r)}, ${Math.round(background.g)}, ${Math.round(background.b)}, ${Number(background.a.toFixed(3))})`
        : hex(background);
      const swatch = add('span', 'swatch');
      swatch.style.background = value;
      tip.replaceChildren(
        swatch,
        (() => {
          const meta = add('span', 'meta');
          const rgb = `rgb(${Math.round(background.r)}, ${Math.round(background.g)}, ${Math.round(background.b)})`;
          meta.append(add('span', 'value', value), add('span', 'detail', rgb));
          return meta;
        })(),
      );
      return value;
    }
    const family = (computed.fontFamily || '').split(',')[0].trim().replace(/^["']|["']$/g, '');
    const value = family || computed.fontFamily || '--';
    const sample = add('span', 'sample', 'Ag');
    sample.style.fontFamily = computed.fontFamily;
    const meta = add('span', 'meta');
    meta.append(
      add('span', 'value', value),
      add('span', 'detail', `${computed.fontSize} \u00b7 ${computed.fontWeight} \u00b7 ${hex(parse(computed.color) || { r: 0, g: 0, b: 0 })}`),
    );
    tip.replaceChildren(sample, meta);
    return value;
  };

  function onMove(event) {
    const value = inspect(event);
    if (value === null) {
      tip.hidden = true;
      return;
    }
    tip.hidden = false;
    place(event.clientX, event.clientY);
  }

  // Picking on click (rather than pointerdown) lets the same capture listener
  // stop the page's own activation: a sample on a link must never navigate.
  function onDown(event) {
    event.preventDefault();
    event.stopPropagation();
  }

  function onPick(event) {
    if (event.button !== 0) return;
    const value = inspect(event);
    if (value === null) return;
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
    finish(value);
  }

  function onKey(event) {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    cancel();
  }

  function onCancel(event) {
    event.preventDefault();
    event.stopPropagation();
    cancel();
  }

  return new Promise((resolve) => {
    settle = resolve;
    document.addEventListener('pointermove', onMove, true);
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('click', onPick, true);
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('contextmenu', onCancel, true);
    document.addEventListener('blanc-inspector-cancel', onCancel, true);
  });
}

/** Source for `executeJavaScriptInIsolatedWorld`. Slotting the mode through
 * JSON.stringify keeps the call an expression with a literal argument. */
function buildPageInspectorSource(mode) {
  if (!INSPECTOR_MODES.includes(mode)) throw new Error(`unknown inspector mode: ${mode}`);
  return `(${pageInspector.toString()})(${JSON.stringify(mode)})`;
}

module.exports = {
  PAGE_INSPECTOR_WORLD_ID,
  INSPECTOR_MODES,
  isInspectablePage,
  buildPageInspectorSource,
};
