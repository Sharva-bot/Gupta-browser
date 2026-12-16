'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { developmentBrandAssetPath } = require('./development-brand-preview');
const { captureRuntimeForPlatform } = require('./capture-platform');
const { stringsScriptFor } = require('./i18n');
const { CURSOR_ASSET_PATHS } = require('./cursor-style');

const CHROME_SCHEME = 'gupta-chrome';
// No `persist:` prefix: privileged UI state lives in an in-memory session that
// ordinary and private browsing WebContents never share.
const CHROME_PARTITION = 'gupta-chrome';
const CHROME_INDEX_URL = `${CHROME_SCHEME}://index/`;
const CHROME_OVERLAY_URL = `${CHROME_SCHEME}://overlay/`;
const CHROME_PERMISSION_URL = `${CHROME_SCHEME}://permission/`;
const CHROME_MINDFUL_URL = `${CHROME_SCHEME}://mindful/`;
const CHROME_FILL_STATUS_URL = `${CHROME_SCHEME}://fill-status/`;
const CHROME_DISPLAY_CAPTURE_HELPER_URL = `${CHROME_SCHEME}://display-capture-helper/`;
const RENDERER_DIR = path.join(__dirname, '../renderer');
// Interface strings: /strings.js is virtual — the handler answers it with the
// active language's generated catalog plus the runtime formatting locale. This
// path must never exist on disk; /i18n.js is the shared formatter.
const STRINGS_VIRTUAL_PATH = path.join(RENDERER_DIR, 'pages', 'strings.js');
const SHARED_ALIASES = new Map([
  ['/strings.js', STRINGS_VIRTUAL_PATH],
  ['/i18n.js', path.join(RENDERER_DIR, 'pages', 'i18n.js')],
]);
const ENGLISH_STRINGS_PATH = path.join(RENDERER_DIR, 'pages', 'strings.en.js');

// Chrome is intentionally much smaller than the internal-pages surface. Each
// host receives only its own document/script plus the exact shared assets the
// stylesheet references. Encoded paths, query strings, credentials, ports,
// directories, and future files all fail closed until explicitly reviewed.
const SHARED_ASSETS = new Set([
  '/styles.css',
  '/chrome-appearance.js',
  '/panel-left.svg',
  '/pages/sunrise-favicon-mark.png',
  '/pages/inter-latin.woff2',
  '/pages/jetbrains-mono-latin.woff2',
  // Pure keyboard-gate logic, no IPC and no application data — the chrome
  // strip and the start page share one copy so they cannot disagree.
  '/pages/type-to-open.js',
  // Selectable cursor PNGs (Settings → Customize); the chrome strip's
  // stylesheet references them, so they must be reachable here.
  ...CURSOR_ASSET_PATHS,
]);
const HOST_ASSETS = new Map([
  ['index', new Map([
    ['/', 'index.html'],
    ['/renderer.js', 'renderer.js'],
    ['/vertical-tabs.js', 'vertical-tabs.js'],
    // The vertical rail is its own transparent WebContentsView so it can float
    // over a full-width website pane without resizing it.
    ['/vertical-tabs.html', 'vertical-tabs.html'],
    ['/rail-host.js', 'rail-host.js'],
    // Pure drag-to-reorder controller shared by the rail and the island so the
    // two surfaces cannot disagree. No IPC of its own and no application data.
    ['/tab-drag.js', 'tab-drag.js'],
    // Pure Blanc Spaces identity (presets, symbols, readability guard). No IPC
    // and no application data; the strip mark and the Spaces menu share it.
    ['/space-identity.js', 'space-identity.js'],
    // Paints the strip's chosen header background from the settings payload.
    ['/header-background.js', 'header-background.js'],
  ])],
  ['overlay', new Map([
    ['/', 'overlay.html'],
    ['/overlay.js', 'overlay.js'],
    ['/extensions-panel.js', 'extensions-panel.js'],
    ['/extensions-panel.css', 'extensions-panel.css'],
    ['/workspace-ui.js', 'workspace-ui.js'],
    ['/tab-drag.js', 'tab-drag.js'],
    // Pure Blanc Spaces identity (presets, symbols, readability guard). No IPC
    // and no application data; the strip mark and the Spaces menu share it.
    ['/space-identity.js', 'space-identity.js'],
    // The Spaces editor's colour picker, drawn inside the overlay (a native
    // colour panel would take focus and blur-dismiss the menu).
    ['/space-picker.js', 'space-picker.js'],
    ['/sunrise-hero-mark.png', 'sunrise-hero-mark.png'],
  ])],
  ['permission', new Map([
    ['/', 'permission.html'],
    ['/permission.js', 'permission.js'],
  ])],
  // Mindful Pause: the 10-second breathing surface main attaches over the
  // page pane while a listed site is pending an open decision.
  ['mindful', new Map([
    ['/', 'mindful.html'],
    ['/mindful.js', 'mindful.js'],
  ])],
  ['fill-status', new Map([
    ['/', 'fill-status.html'],
    ['/fill-status.js', 'fill-status.js'],
    ['/fill-status-copy.js', 'fill-status-copy.js'],
  ])],
  ['display-capture-helper', new Map([
    ['/', 'display-capture-helper.html'],
    ['/display-capture-helper.js', 'display-capture-helper.js'],
  ])],
]);

function chromeResourcePath(rawUrl, platform = process.platform) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return null;
  }
  if (
    parsed.protocol !== `${CHROME_SCHEME}:`
    || parsed.username
    || parsed.password
    || parsed.port
    || parsed.search
    || parsed.hash
  ) return null;

  const hostAssets = HOST_ASSETS.get(parsed.hostname);
  if (!hostAssets) return null;
  const alias = SHARED_ALIASES.get(parsed.pathname);
  if (alias) return alias;
  const relative = hostAssets.get(parsed.pathname)
    ?? (SHARED_ASSETS.has(parsed.pathname) ? parsed.pathname.slice(1) : null);
  if (!relative) return null;
  if (parsed.hostname === 'display-capture-helper' && relative === 'display-capture-helper.js') {
    return path.join(RENDERER_DIR, captureRuntimeForPlatform(platform).helper);
  }
  return path.join(RENDERER_DIR, relative);
}

// Processes without the main-process language state (display-capture brokers) serve English.
const englishStringsScript = () =>
  stringsScriptFor({ source: fs.readFileSync(ENGLISH_STRINGS_PATH, 'utf8'), formatLocale: 'en', strict: false });

function createChromeProtocolHandler({
  net,
  developmentBrandMarkPath = null,
  stringsScript = englishStringsScript,
  resolveHeaderBackground = () => null,
}) {
  return (request) => {
    let parsed;
    try {
      parsed = new URL(request.url);
    } catch {
      return new Response('Not found', { status: 404 });
    }
    // The user's header background is a userData file, not a bundled asset, so
    // it has its own route. The version segment only busts the strip's cache.
    if (
      parsed.protocol === `${CHROME_SCHEME}:`
      && parsed.hostname === 'index'
      && parsed.pathname.startsWith('/header-background/')
    ) {
      const image = resolveHeaderBackground();
      if (!image) return new Response('Not found', { status: 404 });
      return net.fetch(pathToFileURL(image.path).href);
    }
    const defaultPath = chromeResourcePath(request.url);
    if (!defaultPath) return new Response('Not found', { status: 404 });
    if (defaultPath === STRINGS_VIRTUAL_PATH) {
      return new Response(stringsScript(), { headers: { 'content-type': 'text/javascript; charset=utf-8' } });
    }
    const resource = developmentBrandAssetPath({
      name: path.basename(defaultPath),
      defaultPath,
      brandMarkPath: developmentBrandMarkPath,
    });
    return net.fetch(pathToFileURL(resource).href);
  };
}

function setupChromeProtocol({ session, net, developmentBrandMarkPath = null, stringsScript, resolveHeaderBackground }) {
  session.protocol.handle(CHROME_SCHEME, createChromeProtocolHandler({
    net,
    developmentBrandMarkPath,
    stringsScript,
    resolveHeaderBackground,
  }));
}

module.exports = {
  CHROME_SCHEME,
  CHROME_PARTITION,
  CHROME_INDEX_URL,
  CHROME_OVERLAY_URL,
  CHROME_PERMISSION_URL,
  CHROME_MINDFUL_URL,
  CHROME_FILL_STATUS_URL,
  CHROME_DISPLAY_CAPTURE_HELPER_URL,
  STRINGS_VIRTUAL_PATH,
  chromeResourcePath,
  createChromeProtocolHandler,
  setupChromeProtocol,
};
