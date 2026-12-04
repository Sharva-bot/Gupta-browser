'use strict';

const EMPTY_MEDIA_STATE = Object.freeze({
  present: false,
  title: '',
  artist: '',
  src: '',
  duration: 0,
  currentTime: 0,
  paused: true,
});

const MEDIA_PROBE = `(() => {
  const nodes = [...document.querySelectorAll('audio, video')];
  const el = nodes.find((n) => !n.paused) || nodes.find((n) => n.currentSrc || n.src) || null;
  if (!el) return null;
  const md = navigator.mediaSession && navigator.mediaSession.metadata;
  return {
    title: String(el.getAttribute('title') || (md && md.title) || el.title || ''),
    artist: String((md && md.artist) || el.getAttribute('artist') || ''),
    src: String(el.currentSrc || el.src || ''),
    duration: Number.isFinite(el.duration) ? el.duration : 0,
    currentTime: Number.isFinite(el.currentTime) ? el.currentTime : 0,
    paused: !!el.paused,
  };
})()`;

function normalizeMediaState(raw) {
  if (!raw || typeof raw !== 'object') return { ...EMPTY_MEDIA_STATE };
  const duration = Number.isFinite(raw.duration) && raw.duration > 0 ? raw.duration : 0;
  let currentTime = Number.isFinite(raw.currentTime) && raw.currentTime >= 0 ? raw.currentTime : 0;
  if (duration) currentTime = Math.min(currentTime, duration);
  return {
    present: true,
    title: String(raw.title || '').slice(0, 300),
    artist: String(raw.artist || '').slice(0, 300),
    src: String(raw.src || '').slice(0, 2000),
    duration,
    currentTime,
    paused: raw.paused !== false,
  };
}

/** Pick one track to display when every open tab is probed: a playing track
 * with a title wins, then any playing track, then any labelled track. */
function mergeMediaStates(states) {
  const present = (Array.isArray(states) ? states : []).filter((state) => state?.present);
  if (!present.length) return { ...EMPTY_MEDIA_STATE };
  return present.find((state) => !state.paused && state.title)
    || present.find((state) => !state.paused)
    || present.find((state) => state.title || state.src)
    || present[0];
}

function controlExpression(action, seconds) {
  // Control every media element in this tab, not just the first one. Main
  // applies the same expression to every live tab, which is what makes the
  // now-playing card window-wide instead of active-tab-only.
  const find = "const nodes = [...document.querySelectorAll('audio, video')];\n    if (!nodes.length) return false;\n    const targets = nodes.some((n) => !n.paused) ? nodes.filter((n) => !n.paused) : nodes;";
  if (action === 'toggle' || action === 'play' || action === 'pause') {
    const verb = action === 'toggle'
      ? 'if (el.paused) el.play().catch(() => {}); else el.pause();'
      : action === 'play'
        ? 'if (el.paused) el.play().catch(() => {});'
        : 'if (!el.paused) el.pause();';
    return `(() => {\n    ${find}\n    for (const el of targets) { ${verb} }\n    return true;\n  })()`;
  }
  if (action === 'seek') {
    const value = Number(seconds);
    if (!Number.isFinite(value) || value < 0) return 'false';
    return `(() => {\n    ${find}\n    for (const el of targets) { try { el.currentTime = ${value}; } catch {} }\n    return true;\n  })()`;
  }
  return 'false';
}

module.exports = {
  EMPTY_MEDIA_STATE,
  MEDIA_PROBE,
  normalizeMediaState,
  mergeMediaStates,
  controlExpression,
};
