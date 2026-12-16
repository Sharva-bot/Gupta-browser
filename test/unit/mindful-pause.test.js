const assert = require('node:assert/strict');
const test = require('node:test');
const {
  CONTINUE_GRACE_MS,
  hostForUrl,
  normalizeSiteList,
  gateDecision,
  createContinueGrant,
  isRedirectBypassed,
} = require('../../src/main/mindful-pause');

test('hostForUrl lowercases, strips www. and rejects non-http schemes', () => {
  assert.equal(hostForUrl('https://www.Instagram.com/explore/'), 'instagram.com');
  assert.equal(hostForUrl('http://X.COM/path'), 'x.com');
  assert.equal(hostForUrl('gupta://settings/'), null);
  assert.equal(hostForUrl('file:///C:/tmp'), null);
  assert.equal(hostForUrl('not a url'), null);
  assert.equal(hostForUrl(null), null);
});

test('normalizeSiteList keeps unique lowercased www.-stripped hosts', () => {
  assert.deepEqual(
    normalizeSiteList(['https://www.Instagram.com/x', 'instagram.com', 'x.com', 'gupta://settings']),
    ['instagram.com', 'x.com'],
  );
  assert.deepEqual(normalizeSiteList(null), []);
  assert.deepEqual(normalizeSiteList([42]), []);
});

const settings = {
  mindfulPauseEnabled: true,
  mindfulPauseSites: ['instagram.com', 'x.com'],
  mindfulPauseRedirectUrl: 'https://slack.com/app/T000/B000',
};

test('gateDecision gates only enabled lists and exact listed hosts', () => {
  assert.equal(gateDecision(settings, 'https://www.instagram.com/explore/').gated, true);
  assert.equal(gateDecision(settings, 'https://x.com/home').gated, true);
  assert.equal(gateDecision(settings, 'https://example.com').gated, false);
  assert.equal(gateDecision(settings, 'https://notinstagram.com').gated, false);
});

test('gateDecision never gates when the feature is off', () => {
  assert.equal(gateDecision({ ...settings, mindfulPauseEnabled: false }, 'https://x.com').gated, false);
  assert.equal(gateDecision({}, 'https://instagram.com').gated, false);
});

test('gateDecision only carries a validated https redirect target', () => {
  assert.equal(gateDecision(settings, 'https://x.com').redirectUrl, 'https://slack.com/app/T000/B000');
  assert.equal(gateDecision({ ...settings, mindfulPauseRedirectUrl: 'https://slack.com/' }, 'https://x.com').redirectUrl, 'https://slack.com/');
  const noRedirect = gateDecision({ ...settings, mindfulPauseRedirectUrl: 'http://evil.com' }, 'https://x.com');
  assert.equal(noRedirect.redirectUrl, '');
  assert.equal(gateDecision({ ...settings, mindfulPauseRedirectUrl: 42 }, 'https://x.com').redirectUrl, '');
});

test('gateDecision reports the matched host for the surface copy', () => {
  assert.equal(gateDecision(settings, 'https://www.instagram.com/').host, 'instagram.com');
  assert.equal(gateDecision(settings, undefined).host, null);
});

test('continue grant only bypasses short-lived same-host HTTP redirects', () => {
  const grant = createContinueGrant('instagram.com', 1000);
  assert.ok(grant);
  assert.equal(isRedirectBypassed(grant, 'https://www.instagram.com/accounts/login/', 2000), true);
  assert.equal(isRedirectBypassed(grant, 'https://x.com/', 2000), false);
  assert.equal(isRedirectBypassed(grant, 'https://www.instagram.com/', 1000 + CONTINUE_GRACE_MS + 1), false);
  assert.equal(isRedirectBypassed(null, 'https://www.instagram.com/', 2000), false);
  assert.equal(createContinueGrant(''), null);
});
