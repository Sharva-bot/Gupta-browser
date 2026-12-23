'use strict';

const TAB_IMPORT_SCHEME = 'gupta-import';
const LEGACY_TAB_IMPORT_SCHEME = 'blanc-import';

/**
 * electron-builder emits the macOS URL type and Linux desktop MIME metadata.
 * Windows needs the packaged executable to claim its private scheme in HKCU;
 * do that on every packaged startup so repairs and per-user installs converge.
 */
function registerWindowsTabImportProtocol(app, { platform = process.platform } = {}) {
  if (!app?.isPackaged || platform !== 'win32') {
    return { attempted: false, registered: false };
  }
  try {
    const registered = app.setAsDefaultProtocolClient(TAB_IMPORT_SCHEME) === true;
    // Legacy scheme stays claimed so pre-rename shared links keep opening us.
    try { app.setAsDefaultProtocolClient(LEGACY_TAB_IMPORT_SCHEME); } catch {}
    return { attempted: true, registered };
  } catch {
    return { attempted: true, registered: false };
  }
}

module.exports = { TAB_IMPORT_SCHEME, LEGACY_TAB_IMPORT_SCHEME, registerWindowsTabImportProtocol };
