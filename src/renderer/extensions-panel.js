(() => {
  'use strict';
  const api = window.browserAPI;
  const root = document.getElementById('extensionsPop');
  if (!root || !api?.guptaExtensions) return;

  let state = { items: [], partition: '', origin: { x: 0, y: 0 }, actions: null };
  let error = '';
  let busy = false;

  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  };

  async function refresh() {
    try {
      const [list, actions] = await Promise.all([
        api.guptaExtensions.list(),
        api.guptaExtensions.actions(),
      ]);
      const actionState = await api.guptaExtensions.getActions(list.partition).catch(() => null);
      state = { ...list, origin: actions.origin || { x: 0, y: 0 }, actions: actionState };
    } catch (cause) {
      error = cause?.message || String(cause);
    }
    render();
  }

  function actionButton(label, onClick, className = '') {
    const button = el('button', `ext-btn ${className}`.trim(), label);
    button.type = 'button';
    button.addEventListener('click', () => { void onClick(); });
    return button;
  }

  async function run(task) {
    if (busy) return;
    busy = true;
    error = '';
    render();
    try {
      const result = await task();
      if (result?.error) error = result.error;
      await refresh();
    } catch (cause) {
      error = cause?.message || String(cause);
      render();
    } finally {
      busy = false;
      render();
    }
  }

  function renderActions(actions) {
    const row = el('div', 'ext-actions');
    row.append(el('span', 'ext-actions-label', 'Toolbar actions'));
    const list = Array.isArray(actions?.actions) ? actions.actions : [];
    if (!list.length) {
      row.append(el('span', 'ext-empty-actions', 'None'));
      return row;
    }
    for (const action of list) {
      const button = actionButton(action.title || action.id, () => run(async () => {
        const rect = button.getBoundingClientRect();
        const anchor = {
          x: Math.round((state.origin.x || 0) + rect.left),
          y: Math.round((state.origin.y || 0) + rect.top),
          width: Math.round(rect.width),
          height: Math.round(rect.height),
        };
        await api.guptaExtensions.activateAction(state.partition, action.id, anchor);
      }), 'ext-action');
      button.title = action.title || action.id;
      if (action.iconModified) {
        button.style.backgroundImage = `url(crx://extension-icon/${action.id}/32/2?partition=${encodeURIComponent(state.partition)}&t=${action.iconModified})`;
      }
      if (action.text) button.dataset.badge = action.text;
      row.append(button);
    }
    return row;
  }

  function renderItem(item) {
    const card = el('article', 'ext-item');
    card.dataset.id = item.id;
    const top = el('div', 'ext-item-top');
    const icon = el('span', 'ext-icon');
    icon.style.backgroundImage = `url(crx://extension-icon/${item.id}/48/2?partition=${encodeURIComponent(state.partition)})`;
    const identity = el('div', 'ext-identity');
    identity.append(
      el('strong', 'ext-name', item.name),
      el('span', 'ext-version', `v${item.version}`),
      el('span', `ext-badge ${item.manifestVersion === 3 ? 'mv3' : 'mv2'}`, item.mvBadge)
    );
    top.append(icon, identity);
    const toggle = el('input', 'ext-toggle');
    toggle.type = 'checkbox';
    toggle.checked = item.enabled;
    toggle.setAttribute('aria-label', `${item.name} enabled`);
    toggle.addEventListener('change', () => run(() => api.guptaExtensions.setEnabled(item.id, toggle.checked)));
    top.append(toggle);
    card.append(top);

    if (item.description) card.append(el('p', 'ext-description', item.description));
    if (item.warning) card.append(el('p', 'ext-warning', item.warning));
    if (item.error) card.append(el('p', 'ext-error', item.error));
    if (item.permissions.length) {
      card.append(el('p', 'ext-permissions', `Permissions: ${item.permissions.join(', ')}`));
    }

    const actions = el('div', 'ext-item-actions');
    if (item.optionsUrl) {
      actions.append(actionButton('Options', () => run(() => api.guptaExtensions.openOptions(item.id))));
    }
    if (item.hasPopup) {
      actions.append(actionButton('Popup', () => run(async () => {
        const rect = actions.getBoundingClientRect();
        await api.guptaExtensions.activateAction(state.partition, item.id, {
          x: Math.round((state.origin.x || 0) + rect.left),
          y: Math.round((state.origin.y || 0) + rect.top),
          width: Math.round(rect.width),
          height: Math.round(rect.height),
        });
      })));
    }
    actions.append(actionButton('Remove', () => run(() => api.guptaExtensions.remove(item.id)), 'danger'));
    card.append(actions);
    return card;
  }

  function render() {
    root.replaceChildren();
    const header = el('header', 'ext-header');
    header.append(el('h2', '', 'Extensions - Gupta Browser'));
    const close = actionButton('✕', () => api.guptaExtensions.list(), 'ext-close');
    close.addEventListener('click', () => window.browserAPI.openExtensions());
    header.append(close);
    root.append(header);

    const toolbar = el('div', 'ext-toolbar');
    toolbar.append(
      actionButton('Load unpacked', () => run(() => api.guptaExtensions.loadUnpacked())),
      actionButton('Load .crx', () => run(() => api.guptaExtensions.loadCrx())),
      actionButton('Enable all', () => run(async () => {
        for (const item of state.items) await api.guptaExtensions.setEnabled(item.id, true);
      })),
      actionButton('Disable all', () => run(async () => {
        for (const item of state.items) await api.guptaExtensions.setEnabled(item.id, false);
      })),
      actionButton('Safe mode', () => run(() => api.guptaExtensions.safeMode()), 'danger')
    );
    root.append(toolbar);

    const storeRow = el('form', 'ext-store');
    const input = el('input');
    input.type = 'text';
    input.placeholder = 'Chrome Web Store ID or URL';
    input.setAttribute('aria-label', 'Chrome Web Store ID or URL');
    const submit = el('button', 'ext-btn', 'Get from Web Store');
    submit.type = 'submit';
    storeRow.addEventListener('submit', (event) => {
      event.preventDefault();
      const value = input.value.trim();
      if (value) void run(() => api.guptaExtensions.loadStore(value));
    });
    storeRow.append(input, submit);
    root.append(storeRow);

    if (error) root.append(el('p', 'ext-error', error));
    root.append(renderActions(state.actions));

    const list = el('div', 'ext-list');
    if (!state.items.length) list.append(el('p', 'ext-empty', 'No extensions loaded.'));
    for (const item of state.items) list.append(renderItem(item));
    root.append(list);
  }

  api.guptaExtensions.onError((payload) => {
    error = `${payload?.name || 'extension'}: ${payload?.reason || 'unknown error'}`;
    render();
  });

  window.blancExtensionsPanel = { render: refresh };
})();
