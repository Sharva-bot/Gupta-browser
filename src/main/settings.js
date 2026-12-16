const { JsonStore } = require('./store');
const { app } = require('electron');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { isValidDohTemplate, reconcileSecureDnsWrite, coerceSecureDnsRead } = require('./network-privacy');
const {
  VERTICAL_TABS_DEFAULT_WIDTH,
  normalizeVerticalTabsWidth,
} = require('./chrome-layout');
const APP_ICON_ASSETS = require('./app-icon-assets');
const { normalizeHomepage } = require('./top-level-url-policy');
const { CURSOR_STYLES } = require('./cursor-style');
const { DEFAULT_MAPPING, mappingOrDefault, validMapping } = require('./mouse-gestures');
const {
  isValidSearchTemplate,
  searchUrlFromTemplate,
  searchTemplateLabel,
  reconcileSearchEngineWrite,
} = require('./search-engine-template');

const SEARCH_ENGINES = {
  duckduckgo: { label: 'DuckDuckGo', url: (q) => `https://duckduckgo.com/?q=${encodeURIComponent(q)}` },
  google: { label: 'Google', url: (q) => `https://www.google.com/search?q=${encodeURIComponent(q)}` },
  bing: { label: 'Bing', url: (q) => `https://www.bing.com/search?q=${encodeURIComponent(q)}` },
  brave: { label: 'Brave Search', url: (q) => `https://search.brave.com/search?q=${encodeURIComponent(q)}` },
  kagi: { label: 'Kagi', url: (q) => `https://kagi.com/search?q=${encodeURIComponent(q)}` },
  // The user's own address (searchEngineTemplate). No url here: every search
  // goes through currentSearchEngine(), which builds it from the template.
  custom: { label: 'Custom' },
};
// Own keys only: SEARCH_ENGINES.constructor is truthy, but not an engine.
const isSearchEngineId = (id) => typeof id === 'string' && Object.hasOwn(SEARCH_ENGINES, id);

// 'Search place': where the address bar's searches land — the selected
// search engine, or one site's own search. Device-local, deliberately not
// synced: it describes this device's answering habit, not the browser.
const SEARCH_PLACES = {
  reddit: { url: (q) => `https://www.reddit.com/search/?q=${encodeURIComponent(q)}`, label: 'Reddit' },
  quora: { url: (q) => `https://www.quora.com/search?q=${encodeURIComponent(q)}`, label: 'Quora' },
  youtube: { url: (q) => `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`, label: 'YouTube' },
  wikipedia: { url: (q) => `https://en.wikipedia.org/wiki/Special:Search?search=${encodeURIComponent(q)}`, label: 'Wikipedia' },
};
// The 'default' sentinel defers to the selected search engine
// (SEARCH_ENGINES): a Custom template or a new engine id needs no extra
// entry here.
const SEARCH_PLACE_DEFAULT = 'default';
const SEARCH_PLACE_IDS = [SEARCH_PLACE_DEFAULT, ...Object.keys(SEARCH_PLACES)];

/** Accept #rgb or lowercase-normalized #rrggbb hex values only; null when the
 * string is not a color a renderer can paint safely. */
function normalizeAccentColor(value) {
  if (typeof value !== 'string') return null;
  const hex = value.trim();
  if (/^#[0-9a-fA-F]{3}$/.test(hex)) {
    return `#${hex.slice(1).split('').map((c) => c.repeat(1)).join('').toLowerCase()}`;
  }
  if (/^#[0-9a-fA-F]{6}$/.test(hex)) {
    return `#${hex.slice(1).toLowerCase()}`;
  }
  return null;
}

const THEMES = ['system', 'light', 'dark'];
const TAB_LAYOUTS = ['island', 'vertical', 'horizontal'];
// Tab-chrome glass material: 'frosted' — the soft translucent blur material —
// is the only choice. Device-local (deliberately not in SYNCED_KEYS). The
// retired 'plain' and 'liquid' values no longer sanitize, so a profile still
// storing either falls back to frosted glass.
const CHROME_APPEARANCES = ['frosted'];
// Header background behind the Island (Settings → General). 'default' keeps
// the theme and site tint; 'white' and 'black' paint the strip; 'custom' shows
// the image the user uploaded next to their profile. Device-local.
const HEADER_BACKGROUNDS = ['default', 'white', 'black', 'custom'];
// Slider ranges for Settings → Customize. Integer percentages (and a pixel
// radius); a value outside its range clamps in, so a hand-edited settings.json
// or a tampered sync blob can never push the chrome material out of bounds.
const CHROME_CUSTOMIZATION_RANGES = {
  glassStrength: [0, 100],
  chromeRadius: [0, 40],
  chromeOpacity: [0, 100],
  chromeGlow: [0, 100],
  chromeDensity: [80, 120],
};

function clampChromeCustomization(key, value) {
  const range = CHROME_CUSTOMIZATION_RANGES[key];
  if (!range || !Number.isFinite(value)) return undefined;
  return Math.min(range[1], Math.max(range[0], Math.round(value)));
}
// Start-page layouts (Bowser Design System, "New tab v2" handoff). Same class
// of preference as the theme — it describes the browser you want, so it syncs.
const NEWTAB_LAYOUTS = ['ledger', 'billboard', 'shelf', 'tally'];
// Start-page wallpapers: a static choice or the four-phase local clock.
const NEWTAB_WALLPAPER_MODES = ['still', 'dynamic'];
const NEWTAB_WALLPAPER_STILLS = [
  'night', 'dawn', 'day', 'dusk',
  'photo01', 'photo02', 'photo03', 'photo04', 'photo05', 'photo06', 'photo07',
  'photo08', 'photo09', 'photo10', 'photo11', 'photo12', 'photo13', 'photo14',
  'photo15', 'photo16', 'photo17', 'photo18', 'photo19', 'photo20',
  'art01', 'art02', 'art03', 'art04', 'art05', 'art06', 'art07', 'art08',
  'art09', 'art10',
];
// Clock typefaces bundled for the billboard start page; 'default' keeps the
// system stack. Values match the woff2/CSS in src/renderer/pages/.
const NEWTAB_CLOCK_FONTS = ['default', 'lavishly-yours', 'cormorant-garamond', 'tangerine', 'libre-caslon-text', 'manrope', 'instrument-serif'];
// Browser interface typeface identifiers; 'default' keeps the shipped Inter
// stack. Device-local (never in SYNCED_KEYS).
const UI_FONTS = [
  'default', 'inter', 'manrope', 'newsreader', 'jetbrains-mono', 'caveat',
  'lavishly-yours', 'cormorant-garamond', 'tangerine', 'libre-caslon-text', 'instrument-serif',
];
const UI_FONT_STACKS = {
  default: '"Inter", -apple-system, "Segoe UI Variable", "Segoe UI", system-ui, sans-serif',
  inter: '"Inter", -apple-system, "Segoe UI Variable", "Segoe UI", system-ui, sans-serif',
  manrope: '"Manrope", -apple-system, "Segoe UI Variable", "Segoe UI", system-ui, sans-serif',
  newsreader: '"Newsreader Condensed", "Newsreader", Georgia, serif',
  'jetbrains-mono': '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace',
  caveat: '"Caveat", "Comic Sans MS", cursive',
  'lavishly-yours': '"Lavishly Yours", "Snell Roundhand", cursive',
  'cormorant-garamond': '"Cormorant Garamond", Georgia, serif',
  tangerine: '"Tangerine", "Segoe Script", cursive',
  'libre-caslon-text': '"Libre Caslon Text", Georgia, serif',
  'instrument-serif': '"Instrument Serif", Georgia, serif',
};
function uiFontStack(id) {
  const key = UI_FONTS.includes(id) ? id : 'default';
  const stack = UI_FONT_STACKS[key];
  return typeof stack === 'string' ? stack : UI_FONT_STACKS.default;
}
// Device-local Quiet Tabs memory policy; deliberately not in SYNCED_KEYS.
const TAB_SLEEP_DELAYS = ['off', '30m', '1h', '6h'];
// Interface language: 'system' or a BCP 47 language code. Device-local (never
// in SYNCED_KEYS) and written ONLY by setUiLanguage(): the generic whitelist
// has no entry, so pages:settings:set cannot bypass the relaunch flow.
const UI_LANGUAGE_CODE = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/;
const isUiLanguageValue = (value) => value === 'system' || (typeof value === 'string' && UI_LANGUAGE_CODE.test(value));
// Unix milliseconds beyond this point are corrupted sync metadata, not a
// plausible device clock. The bound also leaves ample safe-integer headroom
// for the Lamport increment applied after a future-dated write is observed.
const MAX_SYNC_TIMESTAMP = Date.UTC(3000, 0, 1);

// Network-privacy enums (bare arrays, like THEMES — build.mjs parses them by name).
const WEBRTC_POLICIES = ['standard', 'compatibility', 'strict'];
// WebRTC audio playout policy. Stable targets 400 ms and Resilient 1000 ms in
// the receiver jitter buffer; Automatic leaves Chromium's tradeoff untouched.
const WEBRTC_AUDIO_BUFFERS = ['automatic', 'stable', 'resilient'];
const SECURE_DNS_OPTIONS = ['auto', 'off', 'cloudflare', 'quad9', 'mullvad', 'custom'];
const FIRST_RUN_VERSION = 1;
// One deliberate reset for the release that establishes Sunrise + Billboard
// as Blanc's new presentation defaults. Existing profiles without this marker
// are reset once; choices made afterward survive every later update.
const PRESENTATION_DEFAULTS_RESET_VERSION = 1;

// Keys that sync across devices (see the profile-sync spec). Deliberately
// excludes tabLayout, verticalTabsWidth, appIcon, searchSuggestions, and the
// device's 1Password integration configuration
// (device-local) and usagePing (per-install consent).
const SYNCED_KEYS = ['searchEngine', 'searchEngineTemplate', 'adblockEnabled', 'homePage', 'theme', 'adblockExceptions', 'newtabLayout', 'newtabDynamicWallpaper', 'newtabWallpaperMode', 'newtabWallpaperStill', 'newtabClockFont'];

// App icon variants — id maps to src/renderer/pages/icon-<id>.png; order here
// is also the tile order Settings renders.
const APP_ICON_LABELS = {
  sunrise: 'Sunrise',
  'sunrise-dark': 'Sunrise Dark',
};
const APP_ICONS = Object.keys(APP_ICON_LABELS);

// A selectable id without a packaged native stack would silently fall back to
// Sunrise on macOS 26+, so fail fast during startup if the two sources drift.
const missingNativeAppIcons = APP_ICONS
  .filter((id) => !APP_ICON_ASSETS[id]);
if (missingNativeAppIcons.length) {
  throw new Error(`Missing native app-icon assets: ${missingNativeAppIcons.join(', ')}`);
}

function normalizeAdblockHostname(value) {
  if (typeof value !== 'string') return null;
  const input = value.trim();
  if (!input) return null;
  try {
    return new URL(input.includes('://') ? input : `https://${input}`).hostname
      .toLowerCase()
      .replace(/^www\./, '') || null;
  } catch {
    return null;
  }
}

function normalizeHostnameList(value) {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.map(normalizeAdblockHostname).filter(Boolean))];
}

// The Mindful Pause redirect button's exact target. Only an https URL the
// renderer can safely open (e.g. a Slack or Teams channel); the hostname is
// bounded so a hand-edited settings.json keeps the typos out of reach.
function normalizeMindfulRedirectUrl(value) {
  if (typeof value !== 'string') return null;
  const input = value.trim();
  if (input === '') return '';
  let url;
  try {
    url = new URL(input);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || !url.hostname || input.length > 2048) return null;
  return input;
}

const DEFAULTS = {
  searchEngine: 'duckduckgo',
  // The Custom engine's address, with %s where the query goes. Synced with
  // searchEngine; search-engine-template.js validates it on write and read.
  searchEngineTemplate: '',
  // Where the address bar searches: the selected engine ('default') or a
  // single site's own search (SEARCH_PLACES). Device-local, never synced.
  searchPlace: 'default',
  // Live address-bar prefixes are sent to the selected search provider.
  // Device-local and user-disableable; private tabs override it off.
  searchSuggestions: true,
  adblockEnabled: true,
  // Provider/configuration are device/profile local, outside Profile Sync.
  adblockProvider: 'blanc',
  // Empty string = the built-in gupta://newtab page.
  homePage: '',
  theme: 'system',
  // How gupta://newtab arranges itself — the shipped ledger plus three
  // alternatives from the design system's "New tab v2" handoff.
  newtabLayout: 'billboard',
  newtabDynamicWallpaper: false,
  // 'still' shows newtabWallpaperStill; 'dynamic' follows the local clock.
  newtabWallpaperMode: 'still',
  newtabWallpaperStill: 'night',
  newtabClockFont: 'default',
  // Device-local presentation preference; deliberately not Profile Synced.
  tabLayout: 'island',
  // Retired opt-in flag for the switchable tab layouts. Kept so older settings
  // files round-trip; it no longer gates tabLayout.
  // Device-local, deliberately not Profile Synced.
  betaTabLayouts: false,
  // Glass material for tab chrome (pill, panels, floating surfaces). Device-local.
  chromeAppearance: 'frosted',
  // Customize controls for the chrome glass material (Settings → Customize).
  // All device-local, deliberately not Profile Synced. Defaults reproduce the
  // approved frosted material exactly (every factor is 1 at 100).
  glassStrength: 100,
  chromeRadius: 17,
  chromeOpacity: 100,
  chromeGlow: 100,
  chromeDensity: 100,
  // Header background behind the Island; 'custom' pairs with the uploaded
  // image file. headerBackgroundVersion changes when a new image is saved so
  // the strip reloads it instead of the browser cache. Device-local.
  headerBackground: 'default',
  headerBackgroundVersion: 0,
  // Accent color for chrome highlights; '' follows the theme. Device-local.
  accentColor: '',
  // Browser interface typeface; 'default' keeps the shipped Inter stack.
  // Device-local, never Profile Synced.
  uiFont: 'default',
  // Selectable mouse cursor. 'system' keeps the OS cursor; the others ship the
  // Gupta cursor set (src/renderer/pages/cursor-<style>-<state>.png). Device-local.
  // Custom cursor is OFF by default: 'system' keeps the OS cursor until the
  // user explicitly picks a hand-drawn set in Settings → Customize.
  cursorStyle: 'system',
  // Paint the Island strip with the active site's top-edge/theme color.
  // Off keeps it on the theme background. Device-local, not Profile Synced.
  islandSiteColors: true,
  // Preferred rail width. The live layout may temporarily cap it to preserve
  // the minimum website pane, but that window-size cap is never persisted.
  verticalTabsWidth: VERTICAL_TABS_DEFAULT_WIDTH,
  // Auto-hide for the vertical rail: it sleeps as a thin edge strip until the
  // pointer or keyboard wakes it. Device-local, deliberately not Profile Synced.
  railAutoHide: false,
  // Built-in MCP bridge. Off until enabled; mcpToken is a user-supplied BYOK
  // bearer secret (never synced, never sent anywhere except localhost clients).
  mcpEnabled: false,
  mcpToken: '',
  // 'off' disables automatic quieting; the manual /sleep command still works.
  tabSleep: '1h',
  // 'system' follows the OS; a stored code that is no longer selectable is kept
  // and renders English (see src/main/i18n.js). Device-local, not Profile Synced.
  uiLanguage: 'system',
  mouseGesturesEnabled: false,
  mouseGestureMapping: { ...DEFAULT_MAPPING },
  appIcon: 'sunrise',
  // Device-local migration marker; never user-writable or Profile Synced.
  presentationDefaultsResetVersion: PRESENTATION_DEFAULTS_RESET_VERSION,
  // Lowercased hostnames, no protocol/path/www. prefix.
  adblockExceptions: [],
  // Dark websites: darken sites without their own dark mode while Blanc is
  // dark. Off until chosen. Device-local — deliberately NOT in SYNCED_KEYS.
  darkWebsites: false,
  // Sites left as drawn; same normalization as adblockExceptions.
  darkWebsitesExceptions: [],
  // Mindful Pause (device-local — deliberately NOT in SYNCED_KEYS). Off until
  // enabled; opening a listed site shows the breathing pause and two buttons.
  mindfulPauseEnabled: false,
  // Lowercased hostnames, no protocol/path/www. prefix; same normalization as
  // adblockExceptions.
  mindfulPauseSites: [],
  // The redirect button's target: an exact https URL the user entered (e.g.
  // their Slack or Teams channel). Empty disables the redirect button.
  mindfulPauseRedirectUrl: '',
  // Network privacy (device-local — deliberately NOT in SYNCED_KEYS).
  webrtcPolicy: 'standard',
  // Call playback continuity (device-local — deliberately NOT in SYNCED_KEYS).
  webrtcAudioBuffer: 'automatic',
  secureDns: 'auto',
  secureDnsTemplate: '',
  // Optional, device-local bridge to the user's installed 1Password app.
  // Off until explicitly enabled. The account name/id is routing metadata,
  // never a password or service-account token, and never Profile Synced.
  onePasswordEnabled: false,
  onePasswordAccount: '',
  // Anonymous "app launched" ping — see main/telemetry.js. On by default
  // (opt-out in Settings); no browsing data, only version/OS plus a random
  // per-install id used solely to count distinct active users.
  usagePing: true,
  // Device-local completion marker for the compact first-run privacy card.
  // Existing profiles are promoted to the current version when their
  // pre-existing settings file is first opened; only a truly missing
  // settings file starts at 0.
  onboardingVersion: 0,
  // Device-local moving-in checklist state. Completion means the migration
  // action succeeded at least once; it is not cleared if the feature is later
  // turned off or used again. None of these keys are Profile Synced.
  migrationChecklistDismissed: false,
  syncMigrationCompleted: false,
  tabImportCompleted: false,
  // F41: "Make your first space" completed, and the one-time introduction of
  // that task (so a checklist that already retired stays retired).
  spaceMigrationCompleted: false,
  spaceChecklistIntroduced: false,
  // Per-key last-write timestamps and equal-clock tie-breakers for sync's LWW
  // merge; only SYNCED_KEYS are ever stamped or transmitted. See
  // exportForSync/mergeFromSync.
  _syncMeta: {},
  // UUID tie-breakers make equal timestamp writes converge across devices.
  // Kept separate so older clients can continue reading the numeric meta map.
  _syncTieBreakers: {},
};

function validSyncTimestamp(value) {
  return Number.isSafeInteger(value) && value >= 0 && value < MAX_SYNC_TIMESTAMP;
}

// A device clock can be ahead of this one. Once we have observed that
// device's per-key timestamp, a later LOCAL choice must advance beyond it or
// the same remote value will win again on every pull until wall time catches
// up. Treat the saved timestamp as a Lamport-clock floor while retaining
// Date.now() for ordinary cross-device ordering.
function nextSyncWriteTimestamp(previous, now = Date.now()) {
  const observed = validSyncTimestamp(previous) ? previous : 0;
  return Math.max(now, observed + 1);
}

function normalizeSyncTieBreaker(value) {
  return typeof value === 'string' && value.length <= 128 ? value : '';
}

function canonicalSyncValue(value) {
  return JSON.stringify(value);
}

// Smaller tokens win so a missing token from an older Blanc version remains
// authoritative on an equal-clock conflict. If both tokens are legacy (or a
// copied profile duplicated one), the value itself supplies a final stable
// ordering. This makes the merge commutative instead of "local wins ties".
function remoteWinsSyncTie(remoteTie, localTie, remoteValue, localValue) {
  if (remoteTie !== localTie) return remoteTie < localTie;
  return canonicalSyncValue(remoteValue) < canonicalSyncValue(localValue);
}

let store = null;
let existingProfileHint = null;
const listeners = new Set();

function setExistingProfileHint(existed) {
  if (store) throw new Error('setExistingProfileHint must run before settings are loaded');
  existingProfileHint = !!existed;
}

function ensureStore() {
  if (!store) {
    const settingsFile = path.join(app.getPath('userData'), 'settings.json');
    const profileAlreadyExisted = existingProfileHint ?? fs.existsSync(settingsFile);
    let storedSettings = null;
    try {
      storedSettings = JSON.parse(fs.readFileSync(settingsFile, 'utf8'));
    } catch {
      // Missing/corrupt settings have no trustworthy onboarding marker.
    }
    const hasOnboardingMarker =
      storedSettings &&
      Object.prototype.hasOwnProperty.call(storedSettings, 'onboardingVersion');
    const storedPresentationResetVersion = Number.isInteger(
      storedSettings?.presentationDefaultsResetVersion,
    ) ? storedSettings.presentationDefaultsResetVersion : 0;
    store = new JsonStore('settings', DEFAULTS);
    // Remove the unreleased city preference from development profiles. The
    // wallpaper follows this machine's clock and retains no location choice.
    if (Object.prototype.hasOwnProperty.call(store.data, 'newtabWallpaperCity')) {
      store.updateAndFlush((data) => { delete data.newtabWallpaperCity; });
    }
    // Profiles created before the first-run card already made their privacy
    // choices through Settings (or accepted the then-current defaults).
    // An explicit marker — including version 0 — belongs to the new flow and
    // must survive a quit before the user decides.
    const legacyProfile =
      profileAlreadyExisted &&
      (!fs.existsSync(settingsFile) || (storedSettings && !hasOnboardingMarker));
    if (legacyProfile && store.data.onboardingVersion < FIRST_RUN_VERSION) {
      store.data.onboardingVersion = FIRST_RUN_VERSION;
      store.flush();
    } else if (!profileAlreadyExisted || !storedSettings) {
      // Persist version 0 immediately. Other stores (especially session.json)
      // may appear before the choice is made; this marker prevents the next
      // launch from mistaking that interrupted first run for a legacy profile.
      store.flush();
    }
    if (
      profileAlreadyExisted &&
      storedPresentationResetVersion < PRESENTATION_DEFAULTS_RESET_VERSION
    ) {
      const resetAt = Date.now();
      store.updateAndFlush((data) => {
        data.appIcon = DEFAULTS.appIcon;
        data.newtabLayout = DEFAULTS.newtabLayout;
        data.presentationDefaultsResetVersion = PRESENTATION_DEFAULTS_RESET_VERSION;
        // newtabLayout is synced. Give this deliberate local reset a fresh
        // clock so an older remote preference cannot immediately undo it.
        data._syncMeta ??= {};
        data._syncMeta.newtabLayout = nextSyncWriteTimestamp(
          data._syncMeta.newtabLayout,
          resetAt,
        );
        data._syncTieBreakers ??= {};
        data._syncTieBreakers.newtabLayout = crypto.randomUUID();
      });
    }
    // Mahjong is now a standalone game. Persist Billboard with a fresh Sync
    // clock so an old client cannot restore the retired layout on the next pull.
    if (store.data.newtabLayout === 'mahjong') {
      store.updateAndFlush((data) => {
        data.newtabLayout = DEFAULTS.newtabLayout;
        data._syncMeta ??= {};
        data._syncMeta.newtabLayout = nextSyncWriteTimestamp(data._syncMeta.newtabLayout);
        data._syncTieBreakers ??= {};
        data._syncTieBreakers.newtabLayout = crypto.randomUUID();
      });
    }
  }
  return store;
}

// The appIcon read back is sanitized the same way setSettings() validates
// writes — a stale/hand-edited retired id must never reach a renderer or
// applyAppIcon() as if it were still valid.
function getSettings() {
  const data = { ...ensureStore().data };
  if (typeof data.searchSuggestions !== 'boolean') {
    data.searchSuggestions = DEFAULTS.searchSuggestions;
  }
  if (!Number.isInteger(data.onboardingVersion) || data.onboardingVersion < 0) {
    data.onboardingVersion = DEFAULTS.onboardingVersion;
  }
  for (const key of ['migrationChecklistDismissed', 'syncMigrationCompleted', 'tabImportCompleted', 'spaceMigrationCompleted', 'spaceChecklistIntroduced']) {
    if (typeof data[key] !== 'boolean') data[key] = DEFAULTS[key];
  }
  if (!TAB_LAYOUTS.includes(data.tabLayout)) data.tabLayout = DEFAULTS.tabLayout;
  if (!UI_FONTS.includes(data.uiFont)) data.uiFont = DEFAULTS.uiFont;
  // Every tab layout is honored; the picker marks the experimental ones Beta.
  // betaTabLayouts stays stored for upgrade compatibility but no longer gates.
  if (!CHROME_APPEARANCES.includes(data.chromeAppearance)) data.chromeAppearance = DEFAULTS.chromeAppearance;
  if (!HEADER_BACKGROUNDS.includes(data.headerBackground)) data.headerBackground = DEFAULTS.headerBackground;
  if (!Number.isFinite(data.headerBackgroundVersion) || data.headerBackgroundVersion < 0) {
    data.headerBackgroundVersion = DEFAULTS.headerBackgroundVersion;
  }
  if (!CURSOR_STYLES.includes(data.cursorStyle)) data.cursorStyle = DEFAULTS.cursorStyle;
  for (const key of Object.keys(CHROME_CUSTOMIZATION_RANGES)) {
    const clamped = clampChromeCustomization(key, data[key]);
    data[key] = clamped === undefined ? DEFAULTS[key] : clamped;
  }
  if (data.accentColor === undefined) data.accentColor = DEFAULTS.accentColor;
  if (typeof data.accentColor !== 'string') data.accentColor = DEFAULTS.accentColor;
  if (data.accentColor.trim() === '') data.accentColor = '';
  else data.accentColor = normalizeAccentColor(data.accentColor.trim()) ?? DEFAULTS.accentColor;
  if (typeof data.islandSiteColors !== 'boolean') data.islandSiteColors = DEFAULTS.islandSiteColors;
  if (typeof data.darkWebsites !== 'boolean') data.darkWebsites = DEFAULTS.darkWebsites;
  data.darkWebsitesExceptions = normalizeHostnameList(data.darkWebsitesExceptions);
  if (typeof data.mindfulPauseEnabled !== 'boolean') data.mindfulPauseEnabled = DEFAULTS.mindfulPauseEnabled;
  data.mindfulPauseSites = normalizeHostnameList(data.mindfulPauseSites);
  data.mindfulPauseRedirectUrl = normalizeMindfulRedirectUrl(data.mindfulPauseRedirectUrl) ?? DEFAULTS.mindfulPauseRedirectUrl;
  if (typeof data.newtabDynamicWallpaper !== 'boolean') data.newtabDynamicWallpaper = DEFAULTS.newtabDynamicWallpaper;
  // One-time legacy migration: the boolean alone used to carry the choice.
  // Once a mode value exists (or a default-initialized profile) it decides.
  if (!NEWTAB_WALLPAPER_MODES.includes(data.newtabWallpaperMode)) {
    data.newtabWallpaperMode = data.newtabDynamicWallpaper === true ? 'dynamic' : 'still';
  }
  if (!NEWTAB_WALLPAPER_STILLS.includes(data.newtabWallpaperStill)) data.newtabWallpaperStill = DEFAULTS.newtabWallpaperStill;
  if (!NEWTAB_CLOCK_FONTS.includes(data.newtabClockFont)) data.newtabClockFont = DEFAULTS.newtabClockFont;
  if (!NEWTAB_LAYOUTS.includes(data.newtabLayout)) data.newtabLayout = DEFAULTS.newtabLayout;
  if (!TAB_SLEEP_DELAYS.includes(data.tabSleep)) data.tabSleep = DEFAULTS.tabSleep;
  if (!isUiLanguageValue(data.uiLanguage)) data.uiLanguage = DEFAULTS.uiLanguage;
  if (!['blanc', 'ublock-origin'].includes(data.adblockProvider)) data.adblockProvider = DEFAULTS.adblockProvider;
  if (typeof data.mouseGesturesEnabled !== 'boolean') data.mouseGesturesEnabled = false;
  data.mouseGestureMapping = mappingOrDefault(data.mouseGestureMapping);
  if (!WEBRTC_POLICIES.includes(data.webrtcPolicy)) data.webrtcPolicy = DEFAULTS.webrtcPolicy;
  if (!WEBRTC_AUDIO_BUFFERS.includes(data.webrtcAudioBuffer)) {
    data.webrtcAudioBuffer = DEFAULTS.webrtcAudioBuffer;
  }
  if (typeof data.onePasswordEnabled !== 'boolean') {
    data.onePasswordEnabled = DEFAULTS.onePasswordEnabled;
  }
  if (typeof data.onePasswordAccount !== 'string' || data.onePasswordAccount.length > 200) {
    data.onePasswordAccount = DEFAULTS.onePasswordAccount;
  }
  data.homePage = normalizeHomepage(data.homePage, DEFAULTS.homePage);
  data.verticalTabsWidth = normalizeVerticalTabsWidth(data.verticalTabsWidth);
  if (typeof data.railAutoHide !== 'boolean') data.railAutoHide = DEFAULTS.railAutoHide;
  if (typeof data.mcpEnabled !== 'boolean') data.mcpEnabled = DEFAULTS.mcpEnabled;
  if (typeof data.mcpToken !== 'string') data.mcpToken = DEFAULTS.mcpToken;
  if (!isAppIconAllowed(data.appIcon)) data.appIcon = DEFAULTS.appIcon;
  // Read coercion for a corrupted stored state (hand-edited settings.json): custom
  // without a valid template reads back as the default, never as plaintext-capable
  // custom. The setSettings guard prevents a valid user action from producing this.
  data.secureDns = coerceSecureDnsRead(data.secureDns, data.secureDnsTemplate, DEFAULTS.secureDns);
  // Read rule, like secureDns: an unknown id, or Custom without a valid
  // address (a hand-edited file, or a sync that delivered the engine before
  // an address this device accepts), reads as the default. A search never
  // goes to a broken address.
  if (typeof data.searchEngineTemplate !== 'string') data.searchEngineTemplate = DEFAULTS.searchEngineTemplate;
  if (!isSearchEngineId(data.searchEngine) ||
      (data.searchEngine === 'custom' && !isValidSearchTemplate(data.searchEngineTemplate))) {
    data.searchEngine = DEFAULTS.searchEngine;
  }
  if (!SEARCH_PLACE_IDS.includes(data.searchPlace)) data.searchPlace = DEFAULTS.searchPlace;
  return data;
}

function isAppIconAllowed(id) {
  return APP_ICONS.includes(id);
}

/** Validate a partial settings patch against the whitelist, returning only
 * the accepted keys. Shared by setSettings (user writes) and mergeFromSync
 * (remote writes) so a tampered sync blob can't inject unvalidated values. */
function sanitize(partial) {
  const clean = {};
  if (isSearchEngineId(partial.searchEngine)) clean.searchEngine = partial.searchEngine;
  if (SEARCH_PLACE_IDS.includes(partial.searchPlace)) clean.searchPlace = partial.searchPlace;
  if (typeof partial.searchEngineTemplate === 'string') {
    // Like secureDnsTemplate: empty or valid, else DROPPED so a bad value can
    // never overwrite a good stored address. setSettings then decides whether
    // Custom may be selected.
    const t = partial.searchEngineTemplate.trim();
    if (t === '' || isValidSearchTemplate(t)) clean.searchEngineTemplate = t;
  }
  if (typeof partial.searchSuggestions === 'boolean') {
    clean.searchSuggestions = partial.searchSuggestions;
  }
  if (typeof partial.adblockEnabled === 'boolean') clean.adblockEnabled = partial.adblockEnabled;
  if (['blanc', 'ublock-origin'].includes(partial.adblockProvider)) clean.adblockProvider = partial.adblockProvider;
  if (typeof partial.usagePing === 'boolean') clean.usagePing = partial.usagePing;
  if (typeof partial.mcpEnabled === 'boolean') clean.mcpEnabled = partial.mcpEnabled;
  if (typeof partial.mcpToken === 'string') clean.mcpToken = partial.mcpToken.slice(0, 512);
  for (const key of ['migrationChecklistDismissed', 'syncMigrationCompleted', 'tabImportCompleted', 'spaceMigrationCompleted', 'spaceChecklistIntroduced']) {
    if (typeof partial[key] === 'boolean') clean[key] = partial[key];
  }
  if (typeof partial.homePage === 'string') {
    clean.homePage = normalizeHomepage(partial.homePage.trim(), DEFAULTS.homePage);
  }
  if (THEMES.includes(partial.theme)) clean.theme = partial.theme;
  if (typeof partial.newtabDynamicWallpaper === 'boolean') {
    clean.newtabDynamicWallpaper = partial.newtabDynamicWallpaper;
    // Keep the synced mode in step when only the legacy carrier is written.
    if (!NEWTAB_WALLPAPER_MODES.includes(partial.newtabWallpaperMode)) {
      clean.newtabWallpaperMode = partial.newtabDynamicWallpaper ? 'dynamic' : 'still';
    }
  }
  if (NEWTAB_WALLPAPER_MODES.includes(partial.newtabWallpaperMode)) {
    clean.newtabWallpaperMode = partial.newtabWallpaperMode;
    // Keep the legacy boolean carrier in step for other profiles/devices.
    clean.newtabDynamicWallpaper = partial.newtabWallpaperMode === 'dynamic';
  }
  if (NEWTAB_WALLPAPER_STILLS.includes(partial.newtabWallpaperStill)) clean.newtabWallpaperStill = partial.newtabWallpaperStill;
  if (NEWTAB_CLOCK_FONTS.includes(partial.newtabClockFont)) clean.newtabClockFont = partial.newtabClockFont;
  if (NEWTAB_LAYOUTS.includes(partial.newtabLayout)) clean.newtabLayout = partial.newtabLayout;
  if (TAB_LAYOUTS.includes(partial.tabLayout)) clean.tabLayout = partial.tabLayout;
  if (UI_FONTS.includes(partial.uiFont)) clean.uiFont = partial.uiFont;
  if (typeof partial.betaTabLayouts === 'boolean') clean.betaTabLayouts = partial.betaTabLayouts;
  if (CHROME_APPEARANCES.includes(partial.chromeAppearance)) clean.chromeAppearance = partial.chromeAppearance;
  if (HEADER_BACKGROUNDS.includes(partial.headerBackground)) clean.headerBackground = partial.headerBackground;
  if (Number.isFinite(partial.headerBackgroundVersion)
      && partial.headerBackgroundVersion >= 0
      && partial.headerBackgroundVersion <= Number.MAX_SAFE_INTEGER) {
    clean.headerBackgroundVersion = Math.trunc(partial.headerBackgroundVersion);
  }
  if (CURSOR_STYLES.includes(partial.cursorStyle)) clean.cursorStyle = partial.cursorStyle;
  for (const key of Object.keys(CHROME_CUSTOMIZATION_RANGES)) {
    const clamped = clampChromeCustomization(key, partial[key]);
    if (clamped !== undefined) clean[key] = clamped;
  }
  if (typeof partial.accentColor === 'string') {
    const t = partial.accentColor.trim();
    if (t === '') clean.accentColor = '';
    else {
      const normalized = normalizeAccentColor(t);
      if (normalized !== null) clean.accentColor = normalized;
    }
  }
  if (typeof partial.islandSiteColors === 'boolean') clean.islandSiteColors = partial.islandSiteColors;
  if (TAB_SLEEP_DELAYS.includes(partial.tabSleep)) clean.tabSleep = partial.tabSleep;
  if (typeof partial.mouseGesturesEnabled === 'boolean') clean.mouseGesturesEnabled = partial.mouseGesturesEnabled;
  if (validMapping(partial.mouseGestureMapping)) clean.mouseGestureMapping = { ...partial.mouseGestureMapping };
  if (Number.isFinite(partial.verticalTabsWidth)) {
    clean.verticalTabsWidth = normalizeVerticalTabsWidth(partial.verticalTabsWidth);
  }
  if (typeof partial.railAutoHide === 'boolean') clean.railAutoHide = partial.railAutoHide;
  if (WEBRTC_POLICIES.includes(partial.webrtcPolicy)) clean.webrtcPolicy = partial.webrtcPolicy;
  if (WEBRTC_AUDIO_BUFFERS.includes(partial.webrtcAudioBuffer)) {
    clean.webrtcAudioBuffer = partial.webrtcAudioBuffer;
  }
  if (SECURE_DNS_OPTIONS.includes(partial.secureDns)) clean.secureDns = partial.secureDns;
  if (typeof partial.secureDnsTemplate === 'string') {
    // Accept only an empty string or a valid template. An invalid value is DROPPED
    // (key omitted from clean) so it can never overwrite a good stored template; the
    // cross-field guard in setSettings then decides the secureDns transition.
    const t = partial.secureDnsTemplate.trim();
    if (t === '' || isValidDohTemplate(t)) clean.secureDnsTemplate = t;
  }
  if (typeof partial.onePasswordEnabled === 'boolean') {
    clean.onePasswordEnabled = partial.onePasswordEnabled;
  }
  if (typeof partial.onePasswordAccount === 'string') {
    clean.onePasswordAccount = partial.onePasswordAccount.trim().slice(0, 200);
  }
  if (isAppIconAllowed(partial.appIcon)) clean.appIcon = partial.appIcon;
  if (Array.isArray(partial.adblockExceptions)) {
    clean.adblockExceptions = [
      ...new Set(
        partial.adblockExceptions
          .map(normalizeAdblockHostname)
          .filter(Boolean)
      ),
    ];
  }
  if (typeof partial.darkWebsites === 'boolean') clean.darkWebsites = partial.darkWebsites;
  if (Array.isArray(partial.darkWebsitesExceptions)) {
    clean.darkWebsitesExceptions = normalizeHostnameList(partial.darkWebsitesExceptions);
  }
  if (typeof partial.mindfulPauseEnabled === 'boolean') clean.mindfulPauseEnabled = partial.mindfulPauseEnabled;
  if (Array.isArray(partial.mindfulPauseSites)) {
    clean.mindfulPauseSites = normalizeHostnameList(partial.mindfulPauseSites);
  }
  if (typeof partial.mindfulPauseRedirectUrl === 'string') {
    // Like secureDnsTemplate: empty or valid, else DROPPED so a bad URL can
    // never overwrite a good stored target (develop: when sanitize() drops the
    // whole redirect key while a sites edit was sent together with one, only
    // the dropped key is lost — the stored value survives a read).
    const url = normalizeMindfulRedirectUrl(partial.mindfulPauseRedirectUrl.trim());
    if (url !== null) clean.mindfulPauseRedirectUrl = url;
  }
  return clean;
}

function setSettings(partial) {
  const s = ensureStore();
  const clean = sanitize(partial);
  // Strict-custom invariant (F25): an invalid custom transition must not degrade to
  // plaintext-capable Automatic. reconcileSecureDnsWrite (unit-tested) rejects such a
  // change, preserving the last valid configuration. sanitize() already dropped
  // a refused address, so drop the provider sent with it too: otherwise Custom
  // could switch on with an older stored address while Settings says the
  // previous provider is still in use.
  if (typeof partial.secureDnsTemplate === 'string' && !('secureDnsTemplate' in clean)) {
    delete clean.secureDns;
  }
  if ('secureDns' in clean || 'secureDnsTemplate' in clean) {
    const dns = reconcileSecureDnsWrite(
      { secureDns: s.data.secureDns, secureDnsTemplate: s.data.secureDnsTemplate },
      clean,
    );
    clean.secureDns = dns.secureDns;
    clean.secureDnsTemplate = dns.secureDnsTemplate;
  }
  // Custom needs a valid address. A change that would leave Custom selected
  // without one is refused, keeping the previous engine and address; keys
  // the write didn't touch are never re-stamped for sync. sanitize() already
  // dropped a refused address, so drop the engine sent with it too: otherwise
  // Custom could switch on with an older stored address, and the engine
  // would be re-stamped for sync on every refused edit.
  if (typeof partial.searchEngineTemplate === 'string' && !('searchEngineTemplate' in clean)) {
    delete clean.searchEngine;
  }
  if ('searchEngine' in clean || 'searchEngineTemplate' in clean) {
    const search = reconcileSearchEngineWrite(
      { searchEngine: s.data.searchEngine, searchEngineTemplate: s.data.searchEngineTemplate },
      clean,
    );
    delete clean.searchEngine;
    delete clean.searchEngineTemplate;
    Object.assign(clean, search);
  }
  const now = Date.now();
  s.update((data) => {
    Object.assign(data, clean);
    data._syncMeta ??= {};
    data._syncTieBreakers ??= {};
    for (const k of Object.keys(clean)) {
      if (SYNCED_KEYS.includes(k)) {
        data._syncMeta[k] = nextSyncWriteTimestamp(data._syncMeta[k], now);
        data._syncTieBreakers[k] = crypto.randomUUID();
      }
    }
  });
  for (const fn of listeners) fn(getSettings());
  return getSettings();
}

function onSettingsChanged(fn) {
  listeners.add(fn);
}

function isFirstRunComplete() {
  return ensureStore().data.onboardingVersion >= FIRST_RUN_VERSION;
}

/**
 * Persist both network-affecting first-run choices and the completion marker
 * in one synchronous commit. Callers must not start suggestions or telemetry
 * unless `completed` is true.
 *
 * Runs on REPLAY too: the welcome tour re-opens the onboarding dialog after
 * first run, and its privacy step edits these same choices — an early return
 * on isFirstRunComplete() would silently discard them. Re-writing the
 * completion marker is idempotent; validation always comes first.
 */
function completeFirstRunPrivacyChoices(partial = {}) {
  if (
    typeof partial.searchSuggestions !== 'boolean' ||
    typeof partial.usagePing !== 'boolean'
  ) {
    return { completed: false, error: 'invalid-choices' };
  }

  const s = ensureStore();
  const previous = {
    searchSuggestions: s.data.searchSuggestions,
    usagePing: s.data.usagePing,
    onboardingVersion: s.data.onboardingVersion,
  };
  s.update((data) => {
    data.searchSuggestions = partial.searchSuggestions;
    data.usagePing = partial.usagePing;
    data.onboardingVersion = FIRST_RUN_VERSION;
  });
  if (!s.flush()) {
    Object.assign(s.data, previous);
    return { completed: false, error: 'write-failed' };
  }
  const next = getSettings();
  for (const fn of listeners) fn(next);
  return { completed: true, settings: next };
}

/** The language-transition service's private write path (src/main/i18n.js
 * changeUiLanguage). Flushes synchronously so a relaunch reads the new value;
 * a failed flush restores the previous value. */
function setUiLanguage(code, selectable) {
  if (code !== 'system' && !(Array.isArray(selectable) && selectable.includes(code))) return false;
  const s = ensureStore();
  const previous = s.data.uiLanguage;
  s.update((data) => { data.uiLanguage = code; });
  if (!s.flush()) {
    s.data.uiLanguage = previous;
    return false;
  }
  for (const fn of listeners) fn(getSettings());
  return true;
}

function newtabWallpaperMode() {
  return getSettings().newtabWallpaperMode;
}
function newtabWallpaperStill() {
  return getSettings().newtabWallpaperStill;
}
function newtabClockFont() {
  return getSettings().newtabClockFont;
}

function isDynamicWallpaperEnabled() {
  return newtabWallpaperMode() === 'dynamic';
}

// Snapshot the synced keys plus their per-key clocks for the sync engine to
// encrypt. Only SYNCED_KEYS cross the wire — tabLayout, appIcon,
// searchSuggestions, usagePing, and unrelated internal entries never leave.
function exportForSync() {
  const d = ensureStore().data;
  const values = {}, meta = {}, tieBreakers = {};
  for (const k of SYNCED_KEYS) {
    if (d[k] !== undefined) values[k] = d[k];
    if (validSyncTimestamp(d._syncMeta?.[k]) && d._syncMeta[k] > 0) {
      meta[k] = d._syncMeta[k];
      const tieBreaker = normalizeSyncTieBreaker(d._syncTieBreakers?.[k]);
      if (tieBreaker) tieBreakers[k] = tieBreaker;
    }
  }
  return { values, meta, tieBreakers };
}

// Adopt any remote key whose per-key LWW clock beats ours. Values route through
// sanitize() — a tampered blob can't inject unvalidated settings — and the
// remote timestamp/tie-breaker are retained so ordering stays convergent.
function mergeFromSync(remote) {
  const s = ensureStore();
  const winners = {};
  for (const k of SYNCED_KEYS) {
    const rt = remote.meta?.[k];
    if (!validSyncTimestamp(rt) || rt === 0 || remote.values?.[k] === undefined) continue;
    const storedLocalTimestamp = s.data._syncMeta?.[k];
    const lt = validSyncTimestamp(storedLocalTimestamp) ? storedLocalTimestamp : 0;
    const remoteTie = normalizeSyncTieBreaker(remote.tieBreakers?.[k]);
    const localTie = normalizeSyncTieBreaker(s.data._syncTieBreakers?.[k]);
    if (rt > lt) {
      winners[k] = { timestamp: rt, tieBreaker: remoteTie };
      continue;
    }
    if (rt !== lt) continue;

    // Only a valid setting participates in an equal-clock tie. A strictly
    // newer unknown enum still advances the clock below, preserving the
    // mixed-version loop protection, but invalid peers cannot win a tie.
    const remoteClean = sanitize({ [k]: remote.values[k] });
    if (!Object.prototype.hasOwnProperty.call(remoteClean, k)) continue;
    const localClean = sanitize({ [k]: s.data[k] });
    const localValue = Object.prototype.hasOwnProperty.call(localClean, k)
      ? localClean[k]
      : DEFAULTS[k];
    if (remoteWinsSyncTie(remoteTie, localTie, remoteClean[k], localValue)) {
      winners[k] = { timestamp: rt, tieBreaker: remoteTie };
    }
  }
  const keys = Object.keys(winners);
  if (!keys.length) return;
  const clean = sanitize(Object.fromEntries(keys.map((k) => [k, remote.values[k]])));
  s.update((data) => {
    Object.assign(data, clean);
    data._syncMeta ??= {};
    data._syncTieBreakers ??= {};
    // Advance the clock for EVERY conceded key — including ones sanitize
    // rejected (e.g. an enum value a newer app version introduced) — so a
    // value we can't apply can't re-win every sync and loop forever.
    for (const k of keys) {
      data._syncMeta[k] = winners[k].timestamp;
      data._syncTieBreakers[k] = winners[k].tieBreaker;
    }
  });
  // Notify (→ app re-applies theme/adblock) only when something was adopted.
  if (Object.keys(clean).length) for (const fn of listeners) fn(getSettings());
}

/** The engine searches use now, after the read rule: { id, label, url(query) }.
 * The address bar, the ⌘L search row, Search for "…" and suggestions all go
 * through this, so a new engine type can't be missed in one of them. */
function currentSearchEngine() {
  const { searchEngine, searchEngineTemplate } = getSettings();
  if (searchEngine === 'custom') {
    return {
      id: 'custom',
      label: searchTemplateLabel(searchEngineTemplate),
      url: (query) => searchUrlFromTemplate(searchEngineTemplate, query),
    };
  }
  const { label, url } = SEARCH_ENGINES[searchEngine];
  return { id: searchEngine, label, url };
}

/** The place searches use now: a site's own search, or the selected engine.
 * { id, label, url(query) }. The 'default' sentinel re-wraps
 * currentSearchEngine(), so a Custom template or a new engine id needs no
 * edit here. The address bar, the ⌘L search row, Search for "…" and the
 * search submit all go through searchUrlFor(), so every route honors it. */
function currentSearchPlace() {
  const { searchPlace } = getSettings();
  if (SEARCH_PLACE_IDS.includes(searchPlace) && searchPlace !== SEARCH_PLACE_DEFAULT) {
    // SEARCH_PLACE_IDS always includes 'default' first; anything else is a
    // SEARCH_PLACES site.
    const { label, url } = SEARCH_PLACES[searchPlace];
    return { id: searchPlace, label, url };
  }
  return currentSearchEngine();
}

function searchUrlFor(query) {
  return currentSearchPlace().url(query);
}

module.exports = {
  SEARCH_ENGINES,
  SEARCH_PLACES,
  SEARCH_PLACE_DEFAULT,
  SEARCH_PLACE_IDS,
  TAB_LAYOUTS,
  CHROME_APPEARANCES,
  CURSOR_STYLES,
  normalizeAccentColor,
  NEWTAB_LAYOUTS,
  NEWTAB_WALLPAPER_MODES,
  NEWTAB_WALLPAPER_STILLS,
  NEWTAB_CLOCK_FONTS,
  TAB_SLEEP_DELAYS,
  PRESENTATION_DEFAULTS_RESET_VERSION,
  APP_ICONS,
  APP_ICON_LABELS,
  getSettings,
  setExistingProfileHint,
  setSettings,
  flushSettings: () => ensureStore().flush(),
  onSettingsChanged,
  isFirstRunComplete,
  completeFirstRunPrivacyChoices,
  currentSearchEngine,
  currentSearchPlace,
  searchUrlFor,
  isAppIconAllowed,
  setUiLanguage,
  isDynamicWallpaperEnabled,
  newtabWallpaperMode,
  newtabWallpaperStill,
  newtabClockFont,
  exportForSync,
  mergeFromSync,
};
