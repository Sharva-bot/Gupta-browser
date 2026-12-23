const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const ROOT = path.join(__dirname, '../..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const LEGAL_KEYS = [
  'settings.legal.title',
  'settings.legal.intro',
  'settings.legal.license',
  'settings.legal.warranty',
  'settings.legal.use',
  'settings.legal.privacy',
  'settings.legal.trademarks',
  'settings.legal.changes',
  'settings.credits.title',
  'settings.credits.gupta',
  'settings.credits.gupta',
  'settings.credits.thirdParty',
  'settings.legal.fullTerms',
  'settings.legal.guptaRepo',
  'settings.legal.guptaRepo',
  'about.credits',
];

test('Settings shows the Gupta terms and credits card', () => {
  const html = read('src/renderer/pages/settings.html');
  assert.match(html, /id="guptaLegalCard"/);
  for (const key of LEGAL_KEYS) {
    if (key === 'about.credits') continue;
    assert.ok(html.includes(`data-i18n="${key}"`), `settings.html is missing ${key}`);
  }
  assert.match(html, /href="https:\/\/github\.com\/Sharva-bot\/Gupta-browser"/);
  assert.match(html, /href="https:\/\/github\.com\/Sharva-bot\/Gupta-browser\/blob\/archimedes\/TERMS\.md"/);
  assert.match(html, /href="https:\/\/github\.com\/bnfy\/gupta"/);
});

test('every locale carries the legal and credits strings', () => {
  for (const locale of ['en', 'de', 'es', 'fr', 'it', 'pt-BR']) {
    const catalog = JSON.parse(read(`copy/messages/${locale}.json`));
    for (const key of LEGAL_KEYS) {
      assert.ok(catalog[key]?.message, `${locale} is missing ${key}`);
    }
    assert.match(catalog['settings.legal.intro'].message, /Bananify Creative/);
    assert.match(catalog['settings.credits.gupta'].message, /Bananify Creative/);
    assert.match(catalog['about.credits'].message, /Bananify Creative/);
  }
});

test('TERMS.md names Gupta, its maintainer, and the original Gupta team', () => {
  const terms = read('TERMS.md');
  assert.match(terms, /Sharva Gavalkar/);
  assert.match(terms, /Bananify Creative/);
  assert.match(terms, /github\.com\/bnfy\/gupta/);
  assert.match(terms, /github\.com\/Sharva-bot\/Gupta-browser/);
  assert.match(terms, /MIT License/);
  assert.match(terms, /not.*affiliated/i);
});

test('LICENSE keeps the original Bananify notice and adds the Gupta holder', () => {
  const license = read('LICENSE');
  assert.match(license, /Copyright \(c\) 2026 Bananify Creative/);
  assert.match(license, /Copyright \(c\) 2026 Sharva Gavalkar/);
});

test('packaged builds ship TERMS.md alongside LICENSE', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.ok(pkg.build.files.includes('TERMS.md'));
  assert.ok(pkg.build.files.includes('LICENSE'));
});
