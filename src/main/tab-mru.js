'use strict';

/**
 * MRU tab order for the Ctrl/Cmd+Shift+Tab switcher.
 *
 * A window runtime keeps tab ids in activation order, most recent LAST
 * (tab-activation.js). The switcher rows list most-recent-FIRST, so line up
 * the current tab's previous activations until history is exhausted, then
 * fall back to the window's creation order (tabOrder) for any tab that was
 * never activated this session. The list is FROZEN while the overlay is
 * open (a prefix, plus survivors as tabs close), so repeated Tab presses
 * walk a stable carousel instead of jumping mid-hold.
 *
 * Pure functions, no Electron.
 */

/** Dead ids without shifting the visible order of the live ones. */
const compactOrder = (order, isAlive) =>
  order.filter((id) => id != null && isAlive(id));

/** Most-recent-first id list: current tab leads, never null. May omit tabs
 * entirely when `cap` bounds the list (the switcher rows are capped). */
function buildMruOrder({ history, activeId, tabOrder = [], cap = Infinity, isAlive = () => true }) {
  const result = [];
  const push = (id) => {
    if (id == null || !isAlive(id) || result.includes(id)) return;
    result.push(id);
  };
  push(activeId);
  if (Array.isArray(history)) {
    for (let i = history.length - 1; i >= 0; i--) push(history[i]);
  }
  if (Array.isArray(tabOrder)) {
    for (const id of tabOrder) push(id);
  }
  return compactOrder(result, isAlive).slice(0, Math.max(1, cap));
}

/** Next index cycling backward through recency (forward presses wrap at 0).
 * `length` is always the LIVE index count; the index may outlive the list
 * after a close, so callers re-bucket through this. */
function nextMruIndex(index, length) {
  if (length <= 0) return null;
  return ((index ?? -1) + 1) % length;
}

/**
 * Where a frozen index points as entries close under the hold. Shrinking
 * wrap-around: clamp, then fall back to the LIVE list's previous-tab entry.
 */
function clampMruIndex(index, length) {
  if (length <= 0) return null;
  if (index == null || index >= length) return length - 1;
  return Math.max(0, index);
}

module.exports = { buildMruOrder, nextMruIndex, clampMruIndex };
