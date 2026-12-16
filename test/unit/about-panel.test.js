const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const packageJson = require('../../package.json');

const {
  ABOUT_APPLICATION_NAME,
  ABOUT_AUTHORS,
  ABOUT_COPYRIGHT,
  ABOUT_WEBSITE,
  aboutPanelOptions,
  showAboutPanel,
} = require('../../src/main/about-panel');
const { englishT: t } = require('../support/english-t');

test('about panel metadata comes from the running Gupta build', () => {
  const options = aboutPanelOptions({ app: { getVersion: () => '1.0.2-dev.3' }, t });

  assert.deepEqual(options, {
    applicationName: ABOUT_APPLICATION_NAME,
    applicationVersion: '1.0.2-dev.3',
    copyright: ABOUT_COPYRIGHT,
    credits: t('about.credits'),
    authors: ABOUT_AUTHORS,
    website: ABOUT_WEBSITE,
    iconPath: path.join(__dirname, '../../src/renderer/pages/icon-sunrise.png'),
  });
  assert.equal(ABOUT_APPLICATION_NAME, 'Gupta');
  assert.equal(ABOUT_WEBSITE, 'https://github.com/Sharva-bot/Gupta-browser');
  assert.match(ABOUT_COPYRIGHT, /Sharva Gavalkar/);
  assert.match(ABOUT_COPYRIGHT, /Bananify Creative/);
  assert.deepEqual(ABOUT_AUTHORS, ['Sharva Gavalkar', 'Bananify Creative (original Blanc)']);
});

test('showAboutPanel configures metadata before opening the native dialog', () => {
  const calls = [];
  const app = {
    getVersion: () => '1.0.2',
    setAboutPanelOptions: (options) => calls.push(['options', options]),
    showAboutPanel: () => calls.push(['show']),
  };

  showAboutPanel({ app, iconPath: '/tmp/blanc-about.png', t });

  assert.equal(calls[0][0], 'options');
  assert.equal(calls[0][1].applicationVersion, '1.0.2');
  assert.equal(calls[0][1].iconPath, '/tmp/blanc-about.png');
  assert.deepEqual(calls[1], ['show']);
});

test('the macOS bundle build number is distinct from the user-facing version', () => {
  const bundleVersion = packageJson.build?.mac?.bundleVersion;
  assert.match(bundleVersion, /^\d+(?:\.\d+){0,2}$/);
  assert.notEqual(bundleVersion, packageJson.version);
});
