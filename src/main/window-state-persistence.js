// Pure naming/options seam for Electron's native window-state persistence,
// plus the rule for what closing a window does to the saved session.
// Main-window runtime ids already survive session restore, so the same native
// window gets the same persistence key without putting platform geometry into
// session.json (whose rollback mirror deliberately stays browser-data-only).

const WINDOW_STATE_NAME_PREFIX = 'gupta-window-';

// A frameless window restored from a saved maximized state can come back as a
// normal window sized to (or slightly beyond) the display's work area. Those
// bounds overhang the Windows taskbar, so a window that is within this many
// pixels of the work area is re-maximized instead of merely clamped.
const WORK_AREA_MAXIMIZE_TOLERANCE = 24;

function windowStateName(runtimeId) {
  const id = String(runtimeId ?? '');
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(id)) {
    throw new Error(`Invalid window runtime id: ${id}`);
  }
  return `${WINDOW_STATE_NAME_PREFIX}${id}`;
}

function windowStatePersistenceOptions(runtimeId) {
  return {
    name: windowStateName(runtimeId),
    windowStatePersistence: {
      bounds: true,
      displayMode: true,
    },
  };
}

/** Shrink and shift `bounds` until it lies inside `workArea`. Returns the
 * adjusted rect, or null when the rect already fits (nothing to change) or the
 * input is unusable. Kept pure so the restore policy is unit-tested without
 * Electron or a real display. */
function clampBoundsToWorkArea(bounds, workArea) {
  if (!bounds || !workArea) return null;
  if (workArea.width <= 0 || workArea.height <= 0) return null;
  const width = Math.min(bounds.width, workArea.width);
  const height = Math.min(bounds.height, workArea.height);
  if (!(width > 0) || !(height > 0)) return null;
  const x = Math.min(Math.max(bounds.x, workArea.x), workArea.x + workArea.width - width);
  const y = Math.min(Math.max(bounds.y, workArea.y), workArea.y + workArea.height - height);
  if (x === bounds.x && y === bounds.y && width === bounds.width && height === bounds.height) {
    return null;
  }
  return { x, y, width, height };
}

/** Decide how a restored window's bounds should be corrected so it cannot cover
 * the taskbar. Returns `{type: 'maximize'}` when the window nearly fills the
 * work area, `{type: 'clamp', bounds}` when it only overhangs, or null when it
 * already fits. */
function restoredWindowAdjustment(bounds, workArea) {
  if (!bounds || !workArea) return null;
  if (workArea.width <= 0 || workArea.height <= 0) return null;
  if (bounds.width >= workArea.width - WORK_AREA_MAXIMIZE_TOLERANCE
    && bounds.height >= workArea.height - WORK_AREA_MAXIMIZE_TOLERANCE) {
    return { type: 'maximize' };
  }
  const clamped = clampBoundsToWorkArea(bounds, workArea);
  return clamped ? { type: 'clamp', bounds: clamped } : null;
}

/** What a user's close of one window does to Gupta's saved session, decided
 * when the close begins. Quit and forced closes never ask.
 * - 'dock': the macOS primary window. Its workspace survives for Dock reopen,
 *   so the saved session is left as it is.
 * - 'quit': the last open window on Windows or Linux. Closing it quits Gupta
 *   (window-all-closed), so the window and its tabs stay saved, as Quit
 *   keeps them.
 * - 'remove': any other window. It leaves the saved session (F32-1). */
function windowCloseSessionEffect({ platform, isPrimaryWindow, otherOpenWindows }) {
  if (platform === 'darwin') return isPrimaryWindow ? 'dock' : 'remove';
  return otherOpenWindows > 0 ? 'remove' : 'quit';
}

/** Persist live windows across a real app quit (and the primary macOS window
 * across Dock close, and the last Windows/Linux window, whose close quits),
 * but forget a window that the user explicitly removed from Gupta's saved
 * session. On Windows and Linux that includes the primary: there is no Dock
 * reopen to keep it for. Kept pure so the lifecycle policy is covered without
 * loading Electron or matching main.js source text. */
function shouldClearPersistedWindowState({ platform, isQuitting, isPrimaryWindow, closeEffect = null }) {
  if (isQuitting || closeEffect === 'quit') return false;
  return !(isPrimaryWindow && platform === 'darwin');
}

/** Whether a window runtime belongs in session.json: while its window is open,
 * or while it still holds tabs (the macOS primary after Dock close). A
 * windowless runtime with no tabs, such as a primary the launch never used,
 * would only come back as an extra, empty window. */
function savesSessionEntry(runtime) {
  return !runtime.resident && (Boolean(runtime.window) || runtime.tabOrder.length > 0);
}

module.exports = {
  WINDOW_STATE_NAME_PREFIX,
  clampBoundsToWorkArea,
  restoredWindowAdjustment,
  savesSessionEntry,
  shouldClearPersistedWindowState,
  windowCloseSessionEffect,
  windowStateName,
  windowStatePersistenceOptions,
};
