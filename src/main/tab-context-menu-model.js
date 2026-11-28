// Pure descriptor builder for the tab context menu shared by the resting pill
// (active tab) and expanded-island tab rows (right-clicked tab). No electron
// require — this is the unit-test surface. Glue + Menu.popup live in
// tab-context-menu.js. Same split as address-menu-model.js / address-menu.js.
// (Not to be confused with main.js's tabMenuItems(), the application Tabs menu.)
//
// Items are enabled by default (Electron's own default; the translator only
// acts on `enabled: false`) — an explicit `enabled:` below always means the
// state is genuinely conditional. Separators are correct by construction:
// every section opens with an unconditional item, and the one conditional
// section (glance/quiet) carries its own trailing separator inside its guard.
// The model unit test asserts the no-leading/trailing/doubled invariant.

const { cleanLink } = require('./clean-link');

const ACCEL = {
  reload: 'CmdOrCtrl+R',
  newTab: 'CmdOrCtrl+T',
  newPrivateTab: 'CmdOrCtrl+Shift+N',
  reopen: 'CmdOrCtrl+Shift+T',
  close: 'CmdOrCtrl+W',
};

const isFavoritable = (tab) => !tab.private && /^https?:\/\//.test(tab.url || '');
const isCopyable = (tab) => /^(https?|file):\/\//.test(tab.url || '');

function buildGroupSubmenu(tab, groups, t, groupColorIds, tColor) {
  const sub = [];
  for (const g of groups) {
    sub.push({ id: 'group-move', label: g.name, type: 'radio', checked: tab.groupId === g.id, groupId: g.id });
  }
  if (groups.length) sub.push({ type: 'separator' });
  if (tab.groupId != null) {
    sub.push({ id: 'group-none', label: t('tabMenu.removeFromGroup') });
    // Color ▸ palette for the tab's CURRENT group. Radio checked-state reads
    // the live group record; an id the model can't trust (ungrouped menu,
    // dissolved group) hides the section rather than arguing with stale data.
    const current = groups.find((g) => g.id === tab.groupId);
    if (current && Array.isArray(groupColorIds) && groupColorIds.length) {
      sub.push({
        id: 'group-color',
        label: t('tabMenu.groupColor'),
        submenu: groupColorIds.map((colorId) => ({
          id: 'group-color',
          label: tColor(colorId),
          type: 'radio',
          checked: current.color === colorId,
          colorId,
          groupId: current.id,
        })),
      });
    }
  }
  sub.push({ id: 'group-new', label: t('tabMenu.newGroup') });
  return sub;
}

function buildTabContextMenu({ tab, groups = [], groupColorIds = null, activeTabId, surface, canCloseOthers, canMoveToNewWindow, canQuiet, t, tColor = t }) {
  const isActive = tab.id === activeTabId;
  const items = [];

  items.push({ id: 'copy-link', label: t('tabMenu.copyLink'), enabled: isCopyable(tab) });
  // Hidden (not disabled) when cleaning changes nothing: cleanLink returns
  // tracker-free http(s) URLs unchanged and non-http(s) input as null, and a
  // "Copy Clean Link" identical to "Copy Link" is noise (design §4). The
  // cleaned URL rides the descriptor so the click copies exactly what this
  // visibility check evaluated — never a recomputed value.
  const cleaned = cleanLink(tab.url);
  if (cleaned !== null && cleaned !== tab.url) {
    items.push({ id: 'copy-clean-link', label: t('menu.copyCleanLink'), cleanedUrl: cleaned });
  }
  items.push({ type: 'separator' });

  items.push({ id: 'reload', label: t('menu.reload'), accelerator: ACCEL.reload });
  items.push({ id: 'duplicate', label: t('tabMenu.duplicate') });
  items.push({ type: 'separator' });

  items.push({ id: 'toggle-pin', label: t(tab.pinned ? 'tabMenu.unpin' : 'tabMenu.pin') });
  items.push({ id: 'toggle-mute', label: t(tab.muted ? 'tabMenu.unmute' : 'tabMenu.mute') });
  items.push({
    id: 'toggle-favorite',
    label: t(tab.bookmarked ? 'tabMenu.removeFavorite' : 'tabMenu.saveFavorite'),
    enabled: isFavoritable(tab),
  });
  items.push({ id: 'group', label: t('tabMenu.moveToGroup'), submenu: buildGroupSubmenu(tab, groups, t, groupColorIds, tColor) });
  items.push({ type: 'separator' });

  if (surface === 'row' && !isActive) {
    items.push({ id: 'glance', label: t('tabMenu.glance') });
    // canQuiet is main's explicit-quiet predicate (the sweep's full policy
    // minus the idle threshold) — the same check the action runs, so this
    // item can never render enabled for a tab the action would refuse.
    items.push({ id: 'quiet', label: t('tabMenu.quiet'), enabled: !!canQuiet });
    items.push({ type: 'separator' });
  }

  items.push({ id: 'new-tab', label: t('menu.newTab'), accelerator: ACCEL.newTab });
  items.push({ id: 'new-private-tab', label: t('menu.newPrivateTab'), accelerator: ACCEL.newPrivateTab });
  items.push({ type: 'separator' });

  items.push({ id: 'close-others', label: t('tabMenu.closeOthers'), enabled: !!canCloseOthers });
  items.push({ id: 'move-new-window', label: t('tabMenu.moveToNewWindow'), enabled: !!canMoveToNewWindow });
  items.push({ type: 'separator' });

  items.push({ id: 'reopen-closed', label: t('menu.reopenClosedTab'), accelerator: ACCEL.reopen });
  items.push({ id: 'close', label: t('menu.closeTab'), accelerator: ACCEL.close });

  return items;
}

/** The popup a dot-drop on another pill dot offers. Deliberately reuses the
 *  group submenu's vocabulary (no new copy): a "Move to group" header, every
 *  named group, New group (rename flow), and the removal item when the
 *  dragged tab still sits in a group. Reuses ids the tab menu already routes. */
function buildDropGroupMenu({ source, target, groups = [], t }) {
  const items = [
    { id: 'group-drop-header', label: t('tabMenu.moveToGroup'), enabled: false },
  ];
  for (const g of groups) {
    items.push({ id: 'group-move', label: g.name, groupId: g.id });
  }
  items.push({ type: 'separator' });
  items.push({ id: 'group-new', label: t('tabMenu.newGroup') });
  if (source.groupId != null) {
    items.push({ type: 'separator' });
    items.push({ id: 'group-none', label: t('tabMenu.removeFromGroup') });
  }
  return items;
}

function closableTabIds({ tabOrder, tabsById, keepId }) {
  return tabOrder.filter((id) => id !== keepId && tabsById.get(id) && !tabsById.get(id).pinned);
}

/** When a tab leaves a window, which of the remaining tabs should the source
 * window select? The neighbour after it, else the one before. null if it was
 * the only tab (the caller disables Move-to-New-Window in that case). */
function pickSurvivorTabId(tabOrder, movedId) {
  const i = tabOrder.indexOf(movedId);
  if (i === -1 || tabOrder.length <= 1) return null;
  return tabOrder[i + 1] ?? tabOrder[i - 1] ?? null;
}

module.exports = { buildTabContextMenu, buildDropGroupMenu, closableTabIds, pickSurvivorTabId };
