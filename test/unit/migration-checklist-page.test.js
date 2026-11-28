'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { withoutInterfaceKeys } = require('../support/without-interface-keys');

const root = path.resolve(__dirname, '../..');
const read = (relativePath) => fs.readFileSync(path.join(root, relativePath), 'utf8');

test('start page carries one shared accessible migration checklist', () => {
  const html = withoutInterfaceKeys(read('src/renderer/pages/newtab.html'));

  assert.equal((html.match(/id="migrationChecklistShell"/g) ?? []).length, 1);
  assert.match(html, /id="migrationChecklistTitle">ready to move in\?<\/h2>/);
  assert.match(html, /id="migrationSyncAction"[^>]*>[\s\S]*?Set up Sync/);
  assert.match(html, /id="migrationTabsAction"[^>]*href="gupta:\/\/tab-import\/"[\s\S]*?Bring your tabs/);
  assert.match(html, /id="migrationSpaceAction"[^>]*>[\s\S]*?Make your first space/);
  assert.match(html, /id="migrationChecklistCompact"[^>]*popovertarget="migrationChecklist"[^>]*aria-expanded="false">\s*<span id="migrationChecklistLabel" class="migration-compact-label">Finish setup<\/span>\s*<\/button>/,
    'the pill is plain sentence-case text, with no progress ring');
  assert.match(html, /<\/button>\s*<button id="migrationChecklistHide" class="start-pill-close" type="button" aria-label="Hide moving-in checklist">\s*<svg [^>]*aria-hidden="true"/,
    'the pill ends in its own close button');
  const popover = html.match(/<aside id="migrationChecklist" class="migration-checklist" popover role="dialog"[\s\S]*?<\/aside>/)?.[0] ?? '';
  assert.ok(popover, 'the full checklist is a popover dialog');
  assert.doesNotMatch(popover, /migrationChecklistHide/, 'the popover no longer carries a separate hide link');
  assert.doesNotMatch(html, /tab-import-promo|js-sync-nudge|syncNudge/);
  assert.doesNotMatch(html, /style="/);
});

test('checklist is a footer pill beside Customize whose popover opens upward, and avoids private tabs', () => {
  const css = read('src/renderer/pages/pages.css');
  const html = withoutInterfaceKeys(read('src/renderer/pages/newtab.html'));

  assert.doesNotMatch(html.match(/<header class="start-header"[\s\S]*?<\/header>/)[0], /migrationChecklist/,
    'the header no longer carries the checklist');
  assert.match(html, /<span id="version" class="ledger-version"><\/span>\s*<span id="migrationChecklistShell" class="migration-checklist-shell" hidden>[\s\S]*?<\/aside>\s*<\/span>\s*<\/span>\s*<span class="footer-appearance">/,
    'the checklist pill ends the footer\'s left group');
  assert.match(html, /<span class="footer-appearance">\s*<button id="customizeButton"/,
    'Customize stays alone in the footer\'s centre');
  assert.match(css, /\.migration-checklist-shell \{[^}]*border-radius: 999px;[^}]*anchor-name: --start-checklist;/s);
  assert.match(css, /\.migration-checklist \{[^}]*position: fixed;[^}]*position-anchor: --start-checklist;[^}]*position-area: top span-right;/s,
    'the checklist popover opens above its pill and grows rightward, away from the window edge');
  assert.doesNotMatch(css, /@media \(max-width: 960px\), \(max-height: 640px\) \{[^@]*migration-checklist/,
    'no tight-window checklist variants remain');
  assert.doesNotMatch(css, /body\[data-layout="mahjong"\] \.migration-checklist-shell/);
  assert.match(css, /:root\[data-theme="private"\] \.migration-checklist-shell/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{[\s\S]{0,320}?animation: none;/);
});

test('moving-in checklist uses Newsreader and Inter without handwritten styling', () => {
  const css = read('src/renderer/pages/pages.css');

  assert.match(css, /\.migration-checklist-heading h2 \{[\s\S]{0,180}?font-family: var\(--font-display\)/);
  assert.match(css, /\.migration-task-label \{[\s\S]{0,180}?font-family: var\(--font-ui\)/);
  const heading = css.match(/\.migration-checklist-heading h2 \{([\s\S]*?)\n\}/)?.[1] ?? '';
  const task = css.match(/\.migration-task-label \{([\s\S]*?)\n\}/)?.[1] ?? '';
  assert.doesNotMatch(heading, /Caveat|rotate/);
  assert.doesNotMatch(task, /Caveat/);
  assert.doesNotMatch(css, /\.migration-task-label::after/,
    'the checklist no longer draws a freehand underline');
});

test('checklist dismissal is a round close button at the pill\'s end', () => {
  const css = read('src/renderer/pages/pages.css');

  assert.match(css, /\.start-pill-close \{[^}]*width: 22px;[^}]*height: 22px;[^}]*border-radius: 50%;/s,
    'the checklist pill ends in one round close button');
  assert.match(css, /\.migration-checklist-shell\.is-completing \.start-pill-close \{ visibility: hidden; \}/,
    'the close button steps aside while the pill confirms completion');
  assert.doesNotMatch(css, /margin: 7px 0 0 87px/, 'the in-popover hide link is gone');
});

test('renderer reflects progress, keeps completed rows actionable, and retires after 1.5 seconds', () => {
  const js = read('src/renderer/pages/newtab.js');

  assert.match(js, /function renderMigrationChecklist\(checklist\)/);
  assert.match(js, /previous\.completedCount < MIGRATION_TASKS && checklist\.completedCount === MIGRATION_TASKS/);
  assert.match(js, /start\.openSpaces\(\)/);
  assert.match(js, /document\.hasFocus\(\)/,
    'completion waits until the start-page WebContents regains focus');
  assert.match(js, /!migrationChecklistUtilitySheetVisible/,
    'completion waits until main reports that the utility sheet is gone');
  assert.match(js, /onUtilitySheetVisibility\(\(visible\) =>/);
  assert.match(js, /migrationChecklistShell\.classList\.add\('is-completing'\)/);
  assert.match(js, /migrationChecklistLabel\.textContent = completing \? t\('newtab\.checklist\.doneLabel'\) : t\('newtab\.checklist\.label'\)/,
    'the footer pill itself confirms completion');
  assert.doesNotMatch(js, /showPopover\(/, 'completion never opens the popover on its own');
  assert.doesNotMatch(js, /is-expanded/);
  assert.match(js, /window\.addEventListener\('focus', presentPendingMigrationChecklistCompletion\)/);
  assert.match(js, /setTimeout\(hideMigrationChecklist, 1500\)/);
  assert.match(js, /migrationSyncAction\.addEventListener\('click', \(\) => \{\s*closeMigrationChecklistPopover\(\);/,
    'choosing a task closes the popover behind it');
  assert.match(js, /migrationTabsAction\.addEventListener\('click', closeMigrationChecklistPopover\)/);
  assert.match(js, /start\.openSettings\('sync'\)/);
  assert.match(js, /start\.dismissMigrationChecklist\(\)/);
  assert.doesNotMatch(js, /migrationSyncAction\.disabled|migrationTabsAction\.disabled/);
});
