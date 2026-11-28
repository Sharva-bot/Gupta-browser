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

function controlExpression(action, seconds) {
  const find = "const nodes = [...document.querySelectorAll('audio, video')];\n    const el = nodes.find((n) => !n.paused) || nodes[0];\n    if (!el) return false;";
  if (action === 'toggle') {
    return `(() => {\n    ${find}\n    if (el.paused) el.play().catch(() => {}); else el.pause();\n    return true;\n  })()`;
  }
  if (action === 'seek') {
    const value = Number(seconds);
    if (!Number.isFinite(value) || value < 0) return 'false';
    return `(() => {\n    ${find}\n    try { el.currentTime = ${value}; } catch {}\n    return true;\n  })()`;
  }
  return 'false';
}

module.exports = { EMPTY_MEDIA_STATE, MEDIA_PROBE, normalizeMediaState, controlExpression };
