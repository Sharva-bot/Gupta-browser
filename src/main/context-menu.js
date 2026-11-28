const { clipboard } = require('electron');
const settings = require('./settings');
const { VIEW_SOURCE_PREFIX, canViewSource } = require('./view-source');

/**
 * Right-click menu for tab web content. Electron ships NO default context
 * menu �?" without this, right-click does nothing at all.
 *
 * The menu is rendered by the overlay renderer (a Gupta-styled HTML surface),
 * NOT by Electron's native Menu: native popups always look like the OS/Chrome
 * menu, which is the one piece of chrome the app could not restyle. Every
 * entry therefore carries a stable id; the matching click closure stays in
 * this process (it holds webContents refs) and `showContextMenu` receives the
 * descriptor plus a Map the caller keeps until the chosen id comes back.
 *
 * `actions` supplies tab-model callbacks so this module doesn't import
 * main.js (which requires this file �?" avoid the cycle):
 *   openBackgroundTab(url) �?" new tab, not activated
 *   openTab(url)           �?" new tab, activated
 *   showContextMenu(payload) �?" render { items, handlers, point }
 *   t(key, params)         �?" the interface translator
 */
function attachContextMenu(wc, actions, menuGate = null) {
  const { t } = actions;
  const showContextMenu = (params) => {
    const items = [];
    const handlers = new Map();
    let seq = 0;
    const push = (item) => {
      if (item.type === 'separator') {
        if (items.length && items[items.length - 1].type !== 'separator') items.push({ type: 'separator' });
        return;
      }
      if (item.visible === false) return;
      const id = `ctx-${seq++}`;
      handlers.set(id, item.click);
      items.push({
        type: 'item',
        id,
        label: String(item.label ?? ''),
        accelerator: item.accelerator ?? null,
        enabled: item.enabled !== false,
        checked: item.checked === true,
      });
    };
    const sep = () => {
      if (items.length && items[items.length - 1].type !== 'separator') push({ type: 'separator' });
    };

    if (params.linkURL) {
      push({ label: t('contextMenu.openLinkInNewTab'), click: () => actions.openBackgroundTab(params.linkURL) });
      push({ label: t('contextMenu.copyLinkAddress'), click: () => clipboard.writeText(params.linkURL) });
      sep();
    }

    if (params.mediaType === 'image' && params.srcURL) {
      push({ label: t('contextMenu.openImageInNewTab'), click: () => actions.openBackgroundTab(params.srcURL) });
      push({ label: t('contextMenu.copyImage'), click: () => wc.copyImageAt(params.x, params.y) });
      push({ label: t('contextMenu.copyImageAddress'), click: () => clipboard.writeText(params.srcURL) });
      push({ label: t('contextMenu.saveImageAs'), click: () => wc.downloadURL(params.srcURL) });
      sep();
    }

    if (params.isEditable) {
      for (const suggestion of (params.dictionarySuggestions ?? []).slice(0, 5)) {
        push({ label: suggestion, click: () => wc.replaceMisspelling(suggestion) });
      }
      if (params.misspelledWord) {
        push({
          label: t('contextMenu.addToDictionary'),
          click: () => wc.session.addWordToSpellCheckerDictionary(params.misspelledWord),
        });
      }
      sep();
      // Explicit calls (not menu roles) so edits always target this tab's
      // webContents, never whatever happens to hold focus.
      push({ label: t('menu.undo'), accelerator: 'CmdOrCtrl+Z', click: () => wc.undo() });
      push({ label: t('menu.redo'), accelerator: 'Shift+CmdOrCtrl+Z', click: () => wc.redo() });
      sep();
      push({ label: t('menu.cut'), accelerator: 'CmdOrCtrl+X', enabled: !!params.selectionText, click: () => wc.cut() });
      push({ label: t('menu.copy'), accelerator: 'CmdOrCtrl+C', enabled: !!params.selectionText, click: () => wc.copy() });
      push({ label: t('menu.paste'), accelerator: 'CmdOrCtrl+V', click: () => wc.paste() });
      push({ label: t('menu.selectAll'), accelerator: 'CmdOrCtrl+A', click: () => wc.selectAll() });
      sep();
    } else if (params.selectionText.trim()) {
      push({ label: t('menu.copy'), accelerator: 'CmdOrCtrl+C', click: () => wc.copy() });
      const query = params.selectionText.trim().slice(0, 100);
      const shown = query.length > 30 ? `${query.slice(0, 30)}�?�` : query;
      push({ label: t('contextMenu.searchFor', { query: shown }), click: () => actions.openTab(settings.searchUrlFor(query)) });
      sep();
    }

    // Plain page background: navigation controls.
    if (!params.linkURL && !params.isEditable && !params.selectionText.trim() && params.mediaType === 'none') {
      push({ label: t('contextMenu.back'), enabled: wc.navigationHistory.canGoBack(), click: () => wc.navigationHistory.goBack() });
      push({ label: t('contextMenu.forward'), enabled: wc.navigationHistory.canGoForward(), click: () => wc.navigationHistory.goForward() });
      push({ label: t('menu.reload'), click: () => wc.reload() });
      // New tab, NOT in-place �?" and don't "simplify" this to wc.loadURL().
      // Chromium REPLACES the current history entry when navigating to
      // view-source: of the page you're already on (measured: entry count
      // stays flat), so Back would silently skip the article you were
      // reading and land on whatever preceded it. A fresh tab leaves Back
      // dead instead, which the pill's "source" chip exists to escape.
      // `pageURL` is the top-level document even when the right-click
      // landed inside a subframe.
      if (canViewSource(params.pageURL)) {
        push({
          label: t('contextMenu.viewSource'),
          click: () => actions.openTab(`${VIEW_SOURCE_PREFIX}${params.pageURL}`),
        });
      }
      sep();
    }

    push({ label: t('contextMenu.inspect'), click: () => wc.inspectElement(params.x, params.y) });
    const extensionItems = actions.extensionItems?.(params) ?? [];
    if (extensionItems.length) { sep(); for (const item of extensionItems) push(item); }

    while (items.length && items[items.length - 1].type === 'separator') items.pop();
    if (!items.length) return;
    actions.showContextMenu?.({ items, handlers, point: { x: params.x, y: params.y } });
  };
  wc.on('context-menu', (_event, params) => {
    if (menuGate?.(params) === false) return;
    showContextMenu(params);
  });
}

module.exports = { attachContextMenu };
