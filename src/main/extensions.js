'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { DEFAULT_PROFILE_ID } = require('./local-profile-model');
const { normalPartitionFor } = require('./profile-sessions');

const ID_RE = /^[a-p]{32}$/;
const CRX_ENDPOINT = 'https://clients2.google.com/service/update2/crx';
const LOG_PREFIX = 'Gupta Extension Error';

function extensionIdFromInput(input) {
  const value = String(input || '').trim();
  if (ID_RE.test(value)) return value;
  let parsed;
  try { parsed = new URL(value); } catch { return null; }
  if (parsed.hostname === 'chromewebstore.google.com' || parsed.hostname === 'chrome.google.com') {
    const parts = parsed.pathname.split('/').filter(Boolean);
    const candidate = parts[parts.length - 1];
    return ID_RE.test(candidate) ? candidate : null;
  }
  for (const key of ['id', 'x']) {
    const value = parsed.searchParams.get(key);
    if (!value) continue;
    const candidate = key === 'x'
      ? new URLSearchParams(value).get('id') || value.split('&')[0].replace(/^id=/, '')
      : value;
    if (ID_RE.test(candidate)) return candidate;
  }
  return null;
}

function crxDownloadUrl(id, version = '1.34.0') {
  const url = new URL(CRX_ENDPOINT);
  url.searchParams.set('response', 'redirect');
  url.searchParams.set('acceptformat', 'crx2,crx3');
  url.searchParams.set('prodversion', version);
  url.searchParams.set('x', `id=${id}&uc`);
  return url.toString();
}

function readManifest(dir) {
  const file = path.join(dir, 'manifest.json');
  if (!fs.existsSync(file)) throw new Error('manifest.json is missing');
  const manifest = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!manifest || typeof manifest !== 'object') throw new Error('invalid manifest');
  if (!manifest.manifest_version || ![2, 3].includes(manifest.manifest_version)) {
    throw new Error('only MV2 and MV3 extensions are supported');
  }
  if (typeof manifest.name !== 'string' || manifest.name.length > 120) {
    throw new Error('manifest name is missing or too long');
  }
  return manifest;
}

function describe(record, runtimeExtension) {
  const manifest = runtimeExtension?.manifest || record.manifest || {};
  const version = manifest.manifest_version;
  return {
    id: record.id,
    name: manifest.name || runtimeExtension?.name || record.name || record.id,
    version: manifest.version || runtimeExtension?.version || '0',
    description: String(manifest.description || '').slice(0, 300),
    enabled: record.enabled !== false,
    manifestVersion: version,
    mvBadge: version === 3 ? 'MV3 Partial' : 'MV2',
    warning: version === 3
      ? 'This extension uses MV3; some features may not work in Gupta (Electron limit). Try an MV2 version.'
      : '',
    permissions: [
      ...(Array.isArray(manifest.permissions) ? manifest.permissions : []),
      ...(Array.isArray(manifest.host_permissions) ? manifest.host_permissions : []),
    ].slice(0, 40),
    path: record.path,
    profileId: record.profileId || DEFAULT_PROFILE_ID,
    partition: record.partition || '',
    optionsUrl: manifest.options_ui?.page || manifest.options_page || '',
    hasPopup: version === 3
      ? !!manifest.action?.default_popup
      : !!manifest.browser_action?.default_popup,
    error: record.error || '',
  };
}

function createExtensionsManager({
  chromeSession,
  sessionForProfile,
  hooks,
  onPopup = () => {},
  onError = () => {},
  onChanged = () => {},
} = {}) {
  if (!chromeSession || typeof sessionForProfile !== 'function' || !hooks) {
    throw new TypeError('chromeSession, sessionForProfile and hooks are required');
  }

  const { app, dialog, net, session } = require('electron');
  const {
    ElectronChromeExtensions,
    setSessionPartitionResolver,
  } = require('electron-chrome-extensions');
  const unzipCrx = require('unzip-crx-3');
  const { JsonStore } = require('./store');
  const store = new JsonStore('extensions', { items: [] });
  const instances = new Map();
  const restored = new Set();
  let popupHandlerInstalled = false;

  const fail = (name, error) => {
    const reason = error?.message || String(error);
    console.error(`${LOG_PREFIX}: ${name} - ${reason}`);
    onError({ name, reason });
    return { ok: false, error: reason };
  };

  function installPopupHandler(instance) {
    if (popupHandlerInstalled) return;
    popupHandlerInstalled = true;
    instance.on('browser-action-popup-created', (popup) => {
      try {
        popup.webContents.on('did-finish-load', () => {
          popup.webContents.insertCSS(`
            html, body { background: #f7f2e8 !important; color: #29251e !important;
              font-family: system-ui, sans-serif !important; }
          `).catch(() => {});
        });
        onPopup(popup);
      } catch (error) {
        fail('popup', error);
      }
    });
  }

  function ensureInstance(ses) {
    if (instances.has(ses)) return instances.get(ses);
    const instance = new ElectronChromeExtensions({
      session: ses,
      createTab: (details) => hooks.createTab(details),
      selectTab: (webContents) => hooks.selectTab(webContents),
      removeTab: (webContents) => hooks.removeTab(webContents),
      createWindow: (details) => hooks.createWindow(details),
      removeWindow: (browserWindow) => hooks.removeWindow(browserWindow),
      requestPermissions: (extension, permissions) => hooks.requestPermissions
        ? hooks.requestPermissions(extension, permissions)
        : Promise.resolve(true),
    });
    instances.set(ses, instance);
    installPopupHandler(instance);
    return instance;
  }

  function recordFor(id) {
    return store.data.items.find((item) => item.id === id) || null;
  }

  function partitionForProfile(profileId) {
    const ses = sessionForProfile(profileId || DEFAULT_PROFILE_ID);
    return ses === session.defaultSession ? '' : (ses.partition || '');
  }

  function runtimeExtension(ses, id) {
    try {
      return ses.extensions.getAllExtensions().find((extension) => extension.id === id) || null;
    } catch {
      return null;
    }
  }

  async function restore(profileId) {
    const ses = sessionForProfile(profileId || DEFAULT_PROFILE_ID);
    ensureInstance(ses);
    const key = ses.partition || 'default';
    if (restored.has(key)) return;
    restored.add(key);
    for (const record of [...store.data.items]) {
      if ((record.profileId || DEFAULT_PROFILE_ID) !== (profileId || DEFAULT_PROFILE_ID)) continue;
      if (record.enabled === false) continue;
      if (runtimeExtension(ses, record.id)) continue;
      try {
        if (!fs.existsSync(path.join(record.path, 'manifest.json'))) throw new Error('path is missing');
        const extension = await ses.loadExtension(record.path, { allowFileAccess: false });
        record.manifest = extension.manifest;
        record.error = '';
      } catch (error) {
        record.error = error?.message || String(error);
        fail(manifestName(record), error);
      }
    }
  }

  const manifestName = (record) => record?.manifest?.name || record?.name || record?.id || 'extension';

  async function loadDirectory(profileId, dir) {
    const manifest = readManifest(dir);
    const ses = sessionForProfile(profileId || DEFAULT_PROFILE_ID);
    ensureInstance(ses);
    await restore(profileId);
    let extension;
    try {
      extension = await ses.loadExtension(dir, { allowFileAccess: false });
    } catch (error) {
      return fail(manifest.name, error);
    }
    const record = {
      id: extension.id,
      name: extension.name || manifest.name,
      version: extension.version || manifest.version,
      manifest: extension.manifest,
      path: dir,
      profileId: profileId || DEFAULT_PROFILE_ID,
      partition: partitionForProfile(profileId),
      enabled: true,
      error: '',
    };
    store.update((data) => {
      data.items = data.items.filter((item) => item.id !== record.id);
      data.items.push(record);
    });
    onChanged();
    return { ok: true, extension: describe(record, extension) };
  }

  async function loadCrxFile(profileId, crxPath) {
    const id = `gupta-crx-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const dest = path.join(app.getPath('userData'), 'extensions', id);
    fs.mkdirSync(dest, { recursive: true });
    try {
      await unzipCrx(crxPath, dest);
    } catch (error) {
      return fail(path.basename(crxPath), error);
    }
    return loadDirectory(profileId, dest);
  }

  async function loadFromStore(profileId, input) {
    const id = extensionIdFromInput(input);
    if (!id) return fail('Web Store input', new Error('enter a 32-character extension ID or Web Store URL'));
    const dest = path.join(app.getPath('userData'), 'extensions', id);
    fs.mkdirSync(dest, { recursive: true });
    const crxPath = path.join(dest, 'extension.crx');
    try {
      const response = await net.fetch(crxDownloadUrl(id, app.getVersion()));
      if (!response.ok) throw new Error(`Web Store returned ${response.status}`);
      fs.writeFileSync(crxPath, Buffer.from(await response.arrayBuffer()));
      await unzipCrx(crxPath, dest);
      fs.rmSync(crxPath, { force: true });
    } catch (error) {
      return fail(id, error);
    }
    return loadDirectory(profileId, dest);
  }

  async function chooseUnpacked(profileId) {
    const result = await dialog.showOpenDialog({
      properties: ['openDirectory'],
      title: 'Load unpacked extension',
    });
    if (result.canceled || !result.filePaths[0]) return { ok: false, cancelled: true };
    return loadDirectory(profileId, result.filePaths[0]);
  }

  async function chooseCrx(profileId) {
    const result = await dialog.showOpenDialog({
      properties: ['openFile'],
      filters: [{ name: 'Chrome extension', extensions: ['crx'] }],
      title: 'Load CRX extension',
    });
    if (result.canceled || !result.filePaths[0]) return { ok: false, cancelled: true };
    return loadCrxFile(profileId, result.filePaths[0]);
  }

  async function setEnabled(profileId, id, enabled) {
    const record = recordFor(id);
    if (!record) return fail(id, new Error('extension is not loaded'));
    const ses = sessionForProfile(profileId || record.profileId || DEFAULT_PROFILE_ID);
    ensureInstance(ses);
    await restore(profileId || record.profileId);
    try {
      if (enabled) {
        if (!runtimeExtension(ses, id)) {
          const extension = await ses.loadExtension(record.path, { allowFileAccess: false });
          record.manifest = extension.manifest;
        }
      } else {
        ses.removeExtension(id);
      }
      record.enabled = !!enabled;
      record.error = '';
      store.update(() => {});
      onChanged();
      return { ok: true, extension: describe(record, runtimeExtension(ses, id)) };
    } catch (error) {
      return fail(manifestName(record), error);
    }
  }

  function removeExtension(id) {
    const record = recordFor(id);
    if (!record) return { ok: false, error: 'extension is not loaded' };
    try {
      sessionForProfile(record.profileId || DEFAULT_PROFILE_ID).removeExtension(id);
    } catch {}
    store.update((data) => { data.items = data.items.filter((item) => item.id !== id); });
    onChanged();
    return { ok: true };
  }

  function list(profileId) {
    const items = store.data.items
      .filter((item) => !profileId || (item.profileId || DEFAULT_PROFILE_ID) === profileId)
      .map((record) => {
        const ses = sessionForProfile(record.profileId || DEFAULT_PROFILE_ID);
        return describe(record, runtimeExtension(ses, record.id));
      });
    return { items, partition: partitionForProfile(profileId || DEFAULT_PROFILE_ID) };
  }

  function actions(profileId) {
    const ses = sessionForProfile(profileId || DEFAULT_PROFILE_ID);
    ensureInstance(ses);
    return { partition: partitionForProfile(profileId || DEFAULT_PROFILE_ID) };
  }

  function safeMode() {
    for (const ses of instances.keys()) {
      for (const extension of ses.extensions.getAllExtensions()) {
        try { ses.removeExtension(extension.id); } catch {}
      }
    }
    store.update((data) => {
      for (const item of data.items) item.enabled = false;
    });
    onChanged();
    app.relaunch();
    app.exit(0);
    return { ok: true };
  }

  setSessionPartitionResolver((partition) => {
    if (!partition || partition === '_self') return session.defaultSession;
    return session.fromPartition(partition);
  });
  ElectronChromeExtensions.handleCRXProtocol(chromeSession);

  return {
    restore,
    ensureInstance,
    registerTab(webContents, browserWindow) {
      ensureInstance(webContents.session);
      instances.get(webContents.session).addTab(webContents, browserWindow);
    },
    unregisterTab(webContents) {
      instances.get(webContents.session)?.removeTab(webContents);
    },
    selectTab(webContents) {
      instances.get(webContents.session)?.selectTab(webContents);
    },
    chooseUnpacked,
    chooseCrx,
    loadDirectory,
    loadCrxFile,
    loadFromStore,
    list,
    actions,
    setEnabled,
    remove: removeExtension,
    safeMode,
  };
}

module.exports = {
  createExtensionsManager,
  extensionIdFromInput,
  crxDownloadUrl,
  readManifest,
  describe,
  LOG_PREFIX,
};
