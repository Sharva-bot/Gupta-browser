const assert = require('node:assert/strict');
const { withoutInterfaceKeys } = require('../support/without-interface-keys');
const test = require('node:test');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { waitForJson } = require('./support/wait-for-json');

const settingsSchema = require('../../settings-schema/schema.json');

const electronId = require.resolve('electron');
const originalElectron = require.cache[electronId];
let activeUserData = null;
require.cache[electronId] = {
  id: electronId,
  filename: electronId,
  loaded: true,
  exports: {
    app: {
      getPath: () => activeUserData,
      on: () => {},
    },
  },
};

function loadSettings(userData) {
  activeUserData = userData;
  delete require.cache[require.resolve('../../src/main/settings')];
  delete require.cache[require.resolve('../../src/main/store')];
  return require('../../src/main/settings');
}

test.after(() => {
  delete require.cache[require.resolve('../../src/main/settings')];
  delete require.cache[require.resolve('../../src/main/store')];
  if (originalElectron) require.cache[electronId] = originalElectron;
  else delete require.cache[electronId];
});

test('tab layout and rail width default, validate, persist, and stay out of Profile Sync', async (t) => {
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-tab-layout-'));
  t.after(() => fs.rmSync(userData, { recursive: true, force: true }));

  let settings = loadSettings(userData);
  assert.deepEqual(settings.TAB_LAYOUTS, ['island', 'vertical', 'flyout', 'drawer', 'cards', 'horizontal']);
  assert.deepEqual(settingsSchema.tabLayouts, settings.TAB_LAYOUTS);
  assert.equal(settingsSchema.internalDefaults.includes('tabLayout'), true);
  assert.equal(settingsSchema.internalDefaults.includes('verticalTabsWidth'), true);
  assert.equal(settings.getSettings().tabLayout, 'island');
  assert.equal(settings.getSettings().verticalTabsWidth, 248);
  assert.equal(settings.getSettings().railAutoHide, false);

  // Every layout is honored; only the picker marks the experimental ones Beta.
  let current = settings.setSettings({ tabLayout: 'vertical', verticalTabsWidth: 319.6 });
  assert.equal(current.tabLayout, 'vertical');
  assert.equal(current.verticalTabsWidth, 320);
  assert.equal(current.railAutoHide, false);
  assert.equal(settings.setSettings({ railAutoHide: true }).railAutoHide, true);
  // Non-boolean writes are ignored rather than coerced; the stored value wins.
  assert.equal(settings.setSettings({ railAutoHide: 'yes' }).railAutoHide, true);
  assert.equal(
    Object.prototype.hasOwnProperty.call(settings.exportForSync().values, 'tabLayout'),
    false
  );
  assert.equal(
    Object.prototype.hasOwnProperty.call(settings.exportForSync().values, 'verticalTabsWidth'),
    false
  );
  assert.equal(
    Object.prototype.hasOwnProperty.call(settings.exportForSync().values, 'railAutoHide'),
    false
  );
  assert.equal(
    Object.prototype.hasOwnProperty.call(settings.getSettings()._syncMeta, 'tabLayout'),
    false
  );
  assert.equal(
    Object.prototype.hasOwnProperty.call(settings.getSettings()._syncMeta, 'verticalTabsWidth'),
    false
  );

  settings.mergeFromSync({
    values: { tabLayout: 'island', verticalTabsWidth: 200 },
    meta: { tabLayout: Date.now() + 10_000, verticalTabsWidth: Date.now() + 10_000 },
  });
  assert.equal(settings.getSettings().tabLayout, 'vertical');
  assert.equal(settings.getSettings().verticalTabsWidth, 320);
  assert.equal(settings.setSettings({ tabLayout: 'diagonal' }).tabLayout, 'vertical');
  assert.equal(settings.setSettings({ verticalTabsWidth: 'wide' }).verticalTabsWidth, 320);
  assert.equal(settings.setSettings({ verticalTabsWidth: 100 }).verticalTabsWidth, 200);
  assert.equal(settings.setSettings({ verticalTabsWidth: 999 }).verticalTabsWidth, 360);
  assert.equal(settings.setSettings({ verticalTabsWidth: 320 }).verticalTabsWidth, 320);

  await waitForJson(path.join(userData, 'settings.json'), (json) => json.tabLayout === 'vertical' && json.verticalTabsWidth === 320);
  settings = loadSettings(userData);
  assert.equal(settings.getSettings().tabLayout, 'vertical');
  assert.equal(settings.getSettings().verticalTabsWidth, 320);

  fs.writeFileSync(
    path.join(userData, 'settings.json'),
    JSON.stringify({
      onboardingVersion: 1,
      tabLayout: 'diagonal',
      verticalTabsWidth: 'not-a-number',
    })
  );
  settings = loadSettings(userData);
  assert.equal(settings.getSettings().tabLayout, 'island');
  assert.equal(settings.getSettings().verticalTabsWidth, 248);

  // The retired beta flag no longer sandboxes a saved non-Island layout.
  fs.writeFileSync(
    path.join(userData, 'settings.json'),
    JSON.stringify({ onboardingVersion: 1, tabLayout: 'vertical', betaTabLayouts: false })
  );
  settings = loadSettings(userData);
  assert.equal(settings.getSettings().tabLayout, 'vertical');
});

test('settings page presents the two tab layouts as an Appearance choice', () => {
  const html = withoutInterfaceKeys(fs.readFileSync(
    path.join(__dirname, '../../src/renderer/pages/settings.html'),
    'utf8'
  ));
  const renderer = fs.readFileSync(
    path.join(__dirname, '../../src/renderer/pages/settings.js'),
    'utf8'
  );

  assert.match(html, /<span>Tab layout<\/span>/);
  assert.match(html, /<option value="island">Island<\/option>/);
  assert.match(html, /<option value="vertical">Vertical tabs<\/option>/);
  assert.match(html, /search and commands always stay in the Island/);
  assert.doesNotMatch(html, /id="betaTabLayouts"/);
  assert.match(renderer, /const BETA_TAB_LAYOUTS = new Set\(\['island', 'flyout', 'drawer', 'cards', 'horizontal'\]\)/);
  assert.match(renderer, /markBetaTabLayoutOptions\(tabLayout\)/);
  assert.doesNotMatch(renderer, /tabLayout\.disabled/);
  assert.match(renderer, /settings\.set\(\{ tabLayout: tabLayout\.value \}\)/);
});

test('expanded Island exposes an accessible canonical tab-layout toggle', () => {
  const html = fs.readFileSync(
    path.join(__dirname, '../../src/renderer/overlay.html'),
    'utf8'
  );
  const renderer = fs.readFileSync(
    path.join(__dirname, '../../src/renderer/overlay.js'),
    'utf8'
  );
  const preload = fs.readFileSync(
    path.join(__dirname, '../../src/main/preload.js'),
    'utf8'
  );

  assert.match(html, /id="footerTabLayout"/);
  assert.match(html, /aria-pressed="false"/);
  assert.match(renderer, /state\.tabLayout === 'vertical'/);
  assert.match(renderer, /window\.browserAPI\.setTabLayout\(nextLayout\)/);
  assert.match(preload, /setTabLayout: \(layout\) => ipcRenderer\.invoke\('chrome:set-tab-layout', layout\)/);
});

test('vertical rail top chrome is reduced to an accessible sidebar toggle', () => {
  const html = fs.readFileSync(
    path.join(__dirname, '../../src/renderer/vertical-tabs.html'),
    'utf8'
  );
  const styles = fs.readFileSync(
    path.join(__dirname, '../../src/renderer/styles.css'),
    'utf8'
  );
  const renderer = fs.readFileSync(
    path.join(__dirname, '../../src/renderer/vertical-tabs.js'),
    'utf8'
  );

  assert.match(
    html,
    /id="verticalTabsUseIsland"[\s\S]*title="Turn vertical tabs off"[\s\S]*aria-label="Turn vertical tabs off"/
  );
  assert.match(html, /class="vertical-tabs-layout-icon"/);
  assert.doesNotMatch(html, /vertical-tabs-heading|<span>Island<\/span>/);
  assert.match(styles, /\.vertical-tabs-toolbar\s*\{[^}]*justify-content: flex-end;/s);
  assert.doesNotMatch(styles, /\.vertical-tabs-toolbar\s*\{[^}]*border-bottom:/s);
  assert.doesNotMatch(styles, /\.vertical-tabs-group-rule\s*\{/);
  assert.doesNotMatch(renderer, /vertical-tabs-group-rule/);
  assert.match(
    renderer,
    /useIslandButton\.addEventListener\('click'[\s\S]*api\.setTabLayout\('island'\)/
  );
});

test('vertical rail text uses Inter without JetBrains Mono overrides', () => {
  const styles = fs.readFileSync(
    path.join(__dirname, '../../src/renderer/styles.css'),
    'utf8'
  );
  const railStart = styles.indexOf('.vertical-tabs-rail {');
  const railEnd = styles.indexOf('.sr-only {', railStart);
  assert.ok(railStart >= 0 && railEnd > railStart, 'vertical rail CSS range must exist');
  const railStyles = styles.slice(railStart, railEnd);

  assert.match(railStyles, /\.vertical-tabs-rail\s*\{[^}]*font-family: var\(--font-ui\);/s);
  assert.doesNotMatch(railStyles, /font-family:\s*var\(--font-mono\)/);
});

test('native menu binds a mnemonic vertical-tabs toggle without taking paste shortcuts', () => {
  const main = fs.readFileSync(
    path.join(__dirname, '../../src/main/main.js'),
    'utf8'
  );

  assert.match(main, /label: t\('menu\.toggleVerticalTabs'\),\s+accelerator: 'CmdOrCtrl\+Alt\+V'/);
  assert.match(main, /return setTabLayout\(lastTabLayoutChoice\);/);
  assert.doesNotMatch(main, /tabLayout === 'island' \? lastTabLayoutChoice : 'island'/);
  assert.doesNotMatch(main, /menu\.toggleVerticalTabs'\)[^}]+CmdOrCtrl\+(?:Shift\+)?V'/s);
});

test('vertical rail depth fade is inset, theme-aware, and cannot intercept page input', () => {
  const styles = fs.readFileSync(
    path.join(__dirname, '../../src/renderer/styles.css'),
    'utf8'
  );

  assert.match(styles, /\.vertical-tabs-rail\s*\{[^}]*border-right: none;/s);
  assert.match(styles, /\.vertical-tabs-rail::after\s*\{[^}]*width: 20px;/s);
  assert.match(styles, /\.vertical-tabs-rail::after\s*\{[^}]*pointer-events: none;/s);
  assert.match(styles, /rgba\(0, 0, 0, 0\.058\) 100%/);
  assert.match(styles, /prefers-color-scheme: dark[\s\S]*rgba\(0, 0, 0, 0\.22\) 100%/);
  assert.match(styles, /data-theme="private"[\s\S]*rgba\(0, 0, 0, 0\.28\) 100%/);
});

test('vertical rail exposes a constrained, accessible, persisted resize handle', () => {
  const html = fs.readFileSync(
    path.join(__dirname, '../../src/renderer/vertical-tabs.html'),
    'utf8'
  );
  const styles = fs.readFileSync(
    path.join(__dirname, '../../src/renderer/styles.css'),
    'utf8'
  );
  const renderer = fs.readFileSync(
    path.join(__dirname, '../../src/renderer/vertical-tabs.js'),
    'utf8'
  );
  const preload = fs.readFileSync(
    path.join(__dirname, '../../src/main/preload.js'),
    'utf8'
  );
  const main = fs.readFileSync(
    path.join(__dirname, '../../src/main/main.js'),
    'utf8'
  );

  assert.match(html, /id="verticalTabsResizeHandle"[\s\S]*role="separator"/);
  assert.match(html, /aria-orientation="vertical"/);
  assert.match(html, /aria-valuemin="200"[\s\S]*aria-valuemax="360"[\s\S]*aria-valuenow="248"/);
  assert.match(styles, /\.vertical-tabs-resize-handle\s*\{[^}]*width: 8px;[^}]*cursor: var\(--cursor-col-resize\)( !important)?;[^}]*touch-action: none;/s);
  assert.match(renderer, /setPointerCapture\(event\.pointerId\)/);
  assert.match(renderer, /requestAnimationFrame\(\(\) => \{[\s\S]*previewVerticalTabsWidth\(queued\)/);
  assert.match(renderer, /setVerticalTabsWidth\(width\)/);
  assert.match(renderer, /addEventListener\('dblclick'/);
  assert.match(renderer, /event\.key === 'ArrowLeft'/);
  assert.match(renderer, /event\.key === 'ArrowRight'/);
  assert.match(renderer, /event\.key === 'Home'/);
  assert.match(renderer, /event\.key === 'End'/);
  assert.match(preload, /chrome:preview-vertical-tabs-width/);
  assert.match(preload, /chrome:set-vertical-tabs-width/);
  assert.match(preload, /chrome:vertical-tabs-width/);
  assert.match(main, /settings\.setSettings\(\{ verticalTabsWidth: next \}\)/);
});

test('vertical rail scrolls only measured-overflow titles on direct hover', () => {
  const styles = fs.readFileSync(
    path.join(__dirname, '../../src/renderer/styles.css'),
    'utf8'
  );
  const renderer = fs.readFileSync(
    path.join(__dirname, '../../src/renderer/vertical-tabs.js'),
    'utf8'
  );

  assert.match(renderer, /titleText\.className = 'vertical-tab-title-text'/);
  assert.match(renderer, /text\.scrollWidth - viewport\.clientWidth/);
  assert.match(renderer, /if \(overflow <= 1\) return/);
  assert.match(renderer, /titleEl\.addEventListener\('pointerenter'/);
  assert.match(renderer, /titleEl\.addEventListener\('pointerleave'/);
  assert.match(renderer, /prefers-reduced-motion: reduce/);
  assert.match(styles, /\.vertical-tab-title\.scrolling \.vertical-tab-title-text\s*\{[\s\S]*transform: translateX\(var\(--vertical-tab-title-offset\)\);/);
  assert.match(styles, /pointer-events: none;[\s\S]*text-overflow: ellipsis;/);
  assert.match(styles, /transform var\(--vertical-tab-title-duration\) linear 600ms/);
  assert.match(styles, /prefers-reduced-motion: reduce[\s\S]*\.vertical-tab-title\.scrolling \.vertical-tab-title-text[\s\S]*text-overflow: ellipsis;[\s\S]*transition: none;/);
});

test('auto-hide chip and rail reveal stay wired across strip, preload, main, and rail', () => {
  const html = fs.readFileSync(
    path.join(__dirname, '../../src/renderer/vertical-tabs.html'),
    'utf8'
  );
  const styles = fs.readFileSync(
    path.join(__dirname, '../../src/renderer/styles.css'),
    'utf8'
  );
  const renderer = fs.readFileSync(
    path.join(__dirname, '../../src/renderer/vertical-tabs.js'),
    'utf8'
  );
  const preload = fs.readFileSync(
    path.join(__dirname, '../../src/main/preload.js'),
    'utf8'
  );
  const main = fs.readFileSync(
    path.join(__dirname, '../../src/main/main.js'),
    'utf8'
  );

  // The toggle is a rail-toolbar control, so it is reachable exactly while the
  // rail is awake (hover/focus reveals a sleeping rail first).
  assert.match(
    html,
    /class="vertical-tabs-toolbar"[\s\S]*id="railAutoHide"[\s\S]*aria-pressed="false"[\s\S]*data-i18n-title="rail\.autoHideHint"[\s\S]*data-i18n-aria-label="rail\.autoHide"/
  );
  // Collapsed content leaves the tab order entirely rather than fading.
  assert.match(
    styles,
    /\.vertical-tabs-rail\[data-collapsed="true"\] \.vertical-tabs-list,[\s\S]*display: none;/
  );
  assert.match(styles, /#railAutoHide\[aria-pressed="true"\][\s\S]*color: var\(--accent-user, var\(--accent\)\)/);
  assert.match(styles, /@media \(prefers-reduced-motion: reduce\) \{[\s\S]*\.vertical-tabs-rail,[\s\S]*transition: none;/);
  assert.match(renderer, /api\.setRailRevealed\(true\)/);
  assert.match(renderer, /api\.setRailRevealed\(false\)/);
  assert.match(renderer, /api\.setRailAutoHide\(next\)/);
  assert.match(renderer, /rail\.dataset\.collapsed = collapsed \? 'true' : 'false'/);
  assert.match(preload, /chrome:set-rail-revealed/);
  assert.match(preload, /chrome:set-rail-auto-hide/);
  assert.match(main, /chromeOn\('chrome:set-rail-revealed'/);
  assert.match(main, /chromeHandle\('chrome:set-rail-auto-hide'/);
  assert.match(main, /settings\.setSettings\(\{ railAutoHide: next \}\)/);
});

test('layout picker keeps every layout reachable and marks non-Vertical as Beta', () => {
  const main = fs.readFileSync(
    path.join(__dirname, '../../src/main/main.js'),
    'utf8'
  );

  // Regression guard: no layout is gated, and the picker labels every
  // experimental surface Beta while leaving Vertical tabs unmarked.
  assert.match(main, /const BETA_TAB_LAYOUTS = new Set\(\['island', 'flyout', 'drawer', 'cards', 'horizontal'\]\)/);
  assert.match(main, /BETA_TAB_LAYOUTS\.has\(layout\) \? ` \(\$\{beta\}\)` : ''/);
  assert.doesNotMatch(main, /if \(!settings\.getSettings\(\)\.betaTabLayouts\) next = 'island'/);
  assert.doesNotMatch(main, /betaTabLayouts: true, tabLayout/);
  assert.doesNotMatch(
    main,
    /function toggleTabLayout\(\) \{[\s\S]{0,320}if \(!settings\.getSettings\(\)\.betaTabLayouts\) return tabLayout;/
  );
});
