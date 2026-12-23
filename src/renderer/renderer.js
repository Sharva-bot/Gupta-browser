// Renderer for the chrome strip — the slim band the resting island pill
// floats in, plus window controls. The island's
// expanded states live in a separate overlay WebContentsView (overlay.js)
// so they can float over the web content.
(() => {
  const { platform } = window.browserAPI;
  const isMac = platform === 'darwin';
  document.documentElement.dataset.platform = platform;
  if (isMac) document.body.classList.add('mac');

  // Right-click opens the pill's unified menu, or a vertical-rail row's tab
  // menu (both native, built in main). Everywhere else on the strip — window
  // controls, empty drag band — shows nothing. Rail rows record their tab id
  // at event time (same mechanism as the overlay's rows): main reads the id
  // instead of hit-testing coordinates the strip may have re-rendered under.
  document.addEventListener('contextmenu', (e) => {
    window.__guptaCtxRowTabId =
      e.target.closest('.vertical-tab-row[data-tab-id]')?.dataset.tabId ?? null;
    if (!e.target.closest('#islandPill') && window.__guptaCtxRowTabId == null) {
      e.preventDefault();
    }
  });

  const chromeEl = document.getElementById('chrome');
  const stripEl = document.getElementById('strip');
  const islandPill = document.getElementById('islandPill');
  const pillDots = document.getElementById('pillDots');
const tabStrip = document.getElementById('tabStrip');
  const pillNav = document.getElementById('pillNav');
  const pillActions = document.getElementById('pillActions');
  const pillFavicon = document.getElementById('pillFavicon');
  const pillDomain = document.getElementById('pillDomain');
  const pillSlash = document.getElementById('pillSlash');
  const pillFillHint = document.getElementById('pillFillHint');
  const fillHintLabel = guptaI18n.t('pill.fillHint', {
    shortcut: isMac ? '⌥⌘P' : `${guptaI18n.t('key.ctrl')}+${guptaI18n.t('key.shift')}+P`,
  });
  pillFillHint.title = fillHintLabel;
  pillFillHint.setAttribute('aria-label', fillHintLabel);
  const pillShield = document.getElementById('pillShield');
  const pillShieldCount = document.getElementById('pillShieldCount');
  const pillSpace = document.getElementById('pillSpace');
  const pillSpaceSymbol = document.getElementById('pillSpaceSymbol');
  const pillSpaceName = document.getElementById('pillSpaceName');
  const pillCapture = document.getElementById('pillCapture');
  const pillCaptureMic = document.getElementById('pillCaptureMic');
  const pillCaptureCam = document.getElementById('pillCaptureCam');
  const pillDisplayShare = document.getElementById('pillDisplayShare');
  const pillInsecure = document.getElementById('pillInsecure');
  const pillPrivateChip = document.getElementById('pillPrivateChip');
  const pillSourceChip = document.getElementById('pillSourceChip');
  const windowControls = document.getElementById('windowControls');
  const mainMenuButton = document.getElementById('mainMenuButton');
  const glanceHeader = document.getElementById('glanceHeader');
  const glanceFavicon = document.getElementById('glanceFavicon');
  const glanceTitle = document.getElementById('glanceTitle');
  const glancePromote = document.getElementById('glancePromote');
  const glanceChange = document.getElementById('glanceChange');
  const glanceClose = document.getElementById('glanceClose');
  const glanceDivider = document.getElementById('glanceDivider');
  const glanceStatus = document.getElementById('glanceStatus');

  let state = {
    tabs: [],
    activeTabId: null,
    glanceTabId: null,
    groups: [],
    tabLayout: 'island',
  };
  let glanceLayout = null;
  let glanceResizeState = null;
  let glanceResizeFrame = 0;
  let queuedGlancePoint = null;
  /** Optimistic ratio for keyboard resizing: key repeat outruns the
   * main-process layout echo, so consecutive keydowns step from here rather
   * than recomputing every step from the same stale layout. */
  let glanceKeyRatio = null;
  /** Overlay mode mirrored from main — the pill hides while the command
   * bar is expanded in place ('panel'); the palette keeps it visible. */
  let islandMode = null;
  /** Resolved app appearance pushed by main before prefers-color-scheme has
   * propagated. Cleared as soon as the media query catches up so --bg remains
   * the canonical steady-state color. */
  let pendingThemeAppearance = null;
  let themeHandoffPending = false;
  const darkSchemeQuery = window.matchMedia('(prefers-color-scheme: dark)');

  const ICONS = {
    close: '<svg viewBox="0 0 24 24"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>',
    minimize: '<svg viewBox="0 0 24 24"><path d="M5 12h14"/></svg>',
    maximize: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2"/></svg>',
    // Top-right favorites shortcut: opens the favorites page.
    heart: '<svg viewBox="0 0 24 24"><path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/></svg>',
    // Quick-ask bot: a robot head with eyes and an antenna.
    bot: '<svg viewBox="0 0 24 24"><path d="M12 8V4H8"/><rect x="4" y="8" width="16" height="12" rx="2"/><path d="M2 14h2"/><path d="M20 14h2"/><path d="M15 13v2"/><path d="M9 13v2"/></svg>',
  };

  // Shared by the downloads button's own glyph and its submerged copy in the
  // cistern, which must be the same drawing at a different size.
  const DOWNLOAD_D = 'M12 3.75v9.75M7.95 9.45 12 13.5l4.05-4.05M5.25 18.75h13.5';
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const PILL_ICONS = {
    back: '<svg viewBox="0 0 24 24"><path d="m15 18-6-6 6-6"/></svg>',
    forward: '<svg viewBox="0 0 24 24"><path d="m9 18 6-6-6-6"/></svg>',
    plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
    reload: '<svg viewBox="0 0 24 24"><path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/></svg>',
    // Deliberately NOT an ✕ (which is what most browsers use for stop): the
    // pill's trailing cluster already ends in the close-tab ✕, so a loading
    // tab drew a second, near-identical ✕ two buttons away from it. The ring
    // matches the reload arc's radius so the glyph doesn't change size when
    // the two swap; the filled square inside reads as an action rather than
    // progress, which the favicon slot's spinner (.favicon.loading) already
    // carries a centimetre to the left.
    stop: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><rect class="stop-mark" x="8.5" y="8.5" width="7" height="7" rx="1.4"/></svg>',
    heart: '<svg viewBox="0 0 24 24"><path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/></svg>',
    download: `<svg viewBox="0 0 24 24"><path d="${DOWNLOAD_D}"/></svg>`,
    // Same cut as the panel row's close (overlay.js ICONS.close) — both mean
    // "close tab". The only ✕ in the pill; see `stop` above.
    close: '<svg viewBox="0 0 24 24"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>',
    // Tab-layout picker: a framed pane with a divider — the shape reads as
    // "how tabs are arranged" without committing to one of the five layouts.
    layout: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18"/></svg>',
    // Eyedropper: sampling a pixel from the page below it.
    eyedropper: '<svg viewBox="0 0 24 24"><path d="m2 22 1-1h3l9-9"/><path d="M3 21v-3l9-9"/><path d="m15 6 3.4-3.4a2.1 2.1 0 1 1 3 3L18 9l.4.4a2.1 2.1 0 1 1-3 3l-3.8-3.8a2.1 2.1 0 1 1 3-3l.4.4Z"/></svg>',
    // Type: the type-inspection glyph, matching the panel's text controls.
    font: '<svg viewBox="0 0 24 24"><path d="M4 7V4h16v3"/><path d="M9 20h6"/><path d="M12 4v16"/></svg>',
    // Three finder squares and a short module run: the QR sheet's own mark.
    qr: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="5" height="5" rx="1"/><rect x="16" y="3" width="5" height="5" rx="1"/><rect x="3" y="16" width="5" height="5" rx="1"/><path d="M21 16h-3a2 2 0 0 0-2 2v3"/><path d="M21 21v.01"/><path d="M12 7v3a2 2 0 0 1-2 2H7"/><path d="M3 12h.01"/><path d="M12 3h.01"/><path d="M12 16v.01"/><path d="M16 12h1"/><path d="M21 12v.01"/><path d="M12 21v-1"/></svg>',
    // A small calculator: display strip over a two-by-two keypad.
    calculator: '<svg viewBox="0 0 24 24"><rect x="4" y="2" width="16" height="20" rx="2"/><path d="M8 6h8"/><path d="M16 14v4"/><path d="M16 10h.01"/><path d="M12 10h.01"/><path d="M8 10h.01"/><path d="M12 14h.01"/><path d="M8 14h.01"/><path d="M12 18h.01"/><path d="M8 18h.01"/></svg>',
    // A play triangle in a ring: the now-playing card's own mark.
    media: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="m10 8 6 4-6 4z"/></svg>',
    // A checklist page: the todo list's own mark.
    todos: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="6" height="6" rx="1"/><path d="m3 17 2 2 4-4"/><path d="M13 6h8"/><path d="M13 12h8"/><path d="M13 18h8"/></svg>',
    // A framed picture with a sun and hills: the local image editor's mark.
    image: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.09-3.09a2 2 0 0 0-2.82 0L6 21"/></svg>',
    // A clock face: the alarm mark.
    alarm: '<svg viewBox="0 0 24 24"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2"/><path d="M5 3 2 6"/><path d="m22 6-3-3"/></svg>',
    // Sun behind a cloud: the weather mark.
    weather: '<svg viewBox="0 0 24 24"><path d="M12 2v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="M20 12h2"/><path d="m19.07 4.93-1.41 1.41"/><path d="M15.95 12.65a4 4 0 0 0-5.93-4.13"/><path d="M13 22H7a5 5 0 1 1 4.9-6H13a3 3 0 0 1 0 6Z"/></svg>',
    // Sliders: the island-shortcut editor.
    customize: '<svg viewBox="0 0 24 24"><path d="M21 4h-7M10 4H3M21 12h-9M8 12H3M21 20h-5M12 20H3"/><path d="M14 2v4M8 10v4M16 18v4"/></svg>',
    // Puzzle piece: the extensions panel.
    extensions: '<svg viewBox="0 0 24 24"><path d="M19.44 7.85c-.05.32.06.65.29.88l1.57 1.57c.47.47.71 1.09.71 1.7s-.24 1.23-.71 1.7l-1.61 1.61a.98.98 0 0 1-.84.28c-.47-.07-.8-.48-.97-.93a2.5 2.5 0 1 0-3.21 3.21c.45.17.86.5.93.97a.98.98 0 0 1-.28.84l-1.61 1.61a2.4 2.4 0 0 1-1.7.71 2.4 2.4 0 0 1-1.7-.71l-1.57-1.57a1.03 1.03 0 0 0-.88-.29c-.49.07-.84.5-1.02.97a2.5 2.5 0 1 1-3.24-3.24c.46-.18.89-.53.97-1.02a1.03 1.03 0 0 0-.29-.88L2.71 13.7A2.4 2.4 0 0 1 2 12c0-.62.24-1.23.71-1.7L4.23 8.77c.24-.24.58-.35.92-.3.51.08.88.53 1.07 1.01a2.5 2.5 0 1 0 3.26-3.26c-.48-.2-.93-.56-1.01-1.07-.05-.34.06-.68.3-.92l1.53-1.53A2.4 2.4 0 0 1 12 2c.62 0 1.23.24 1.7.71l1.57 1.57c.23.23.56.34.88.29.49-.07.84-.5 1.02-.97a2.5 2.5 0 1 1 3.24 3.24c-.46.18-.89.53-.97 1.02Z"/></svg>',
    // Document: the in-app PDF viewer.
    pdf: '<svg viewBox="0 0 24 24"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/></svg>',
  };

  /** A quiet icon button for the pill. stopPropagation keeps a click on the
   * button from bubbling to the pill (which would open the panel). */
  function pillButton(iconKey, title, onClick) {
    const b = document.createElement('button');
    b.className = 'pill-btn';
    b.innerHTML = PILL_ICONS[iconKey];
    b.title = title;
    b.setAttribute('aria-label', title);
    // Don't let a mouse click focus the button. Reload (and friends) retain
    // focus after a click since they don't navigate away; a later keypress
    // then flips :focus-visible on and paints a stray circular ring
    // (border-radius:50%) in the resting pill. preventDefault on mousedown
    // keeps the focus ring for keyboard (Tab) users only, where it belongs.
    b.addEventListener('mousedown', (e) => e.preventDefault());
    b.addEventListener('click', (e) => { e.stopPropagation(); onClick(); });
    return b;
  }

  const backBtn = pillButton('back', guptaI18n.t('pill.back'), () => state.activeTabId && window.browserAPI.goBack(state.activeTabId));
  const forwardBtn = pillButton('forward', guptaI18n.t('pill.forward'), () => state.activeTabId && window.browserAPI.goForward(state.activeTabId));
  pillNav.append(backBtn, forwardBtn);

  const newTabShortcut = window.browserAPI.platform === 'darwin' ? '⌘T' : `${guptaI18n.t('key.ctrl')}+T`;
  const newTabBtn = pillButton('plus', guptaI18n.t('pill.newTab.title', { shortcut: newTabShortcut }), () => {
    window.browserAPI.createTab(null, { focusAddress: true });
  });
  newTabBtn.id = 'pillNewTab';
  newTabBtn.classList.add('pill-shortcut');
  newTabBtn.setAttribute('aria-label', guptaI18n.t('tab.new'));
  pillSlash.after(newTabBtn);
  const reloadBtn = pillButton('reload', guptaI18n.t('pill.reload'), () => {
    const t = activeTab();
    if (!t) return;
    if (t.isLoading) window.browserAPI.stop(t.id);
    else window.browserAPI.reload(t.id);
  });
  const favoriteBtn = pillButton('heart', guptaI18n.t('pill.favorite'), () => window.browserAPI.toggleBookmark());
  const closeBtn = pillButton('close', guptaI18n.t('pill.closeTab'), () => {
    if (state.activeTabId) window.browserAPI.closeTab(state.activeTabId);
  });
  closeBtn.classList.add('pill-close');
  // The layout picker belongs in the pill so the five tab layouts are reachable
  // from the chrome itself, not just Settings or the Window menu. It opens a
  // native radio menu (main owns the list); the title tracks the active layout.
  const layoutBtn = pillButton('layout', guptaI18n.t('menu.tabLayout'), async () => {
    const rect = layoutBtn.getBoundingClientRect();
    await window.browserAPI.openLayoutMenu({ x: rect.left, y: rect.bottom });
  });
  layoutBtn.id = 'pillLayout';
  // Page inspectors: the eyedropper copies a sampled color, the A copies the
  // font family. Both act on the active site and no-op on app surfaces, so
  // their disabled state rides the tab render pass below.
  const pickColorBtn = pillButton('eyedropper', guptaI18n.t('pill.pickColor'), () => window.browserAPI.pickPageColor());
  pickColorBtn.id = 'pillPickColor';
  const identifyFontBtn = pillButton('font', guptaI18n.t('pill.identifyFont'), () => window.browserAPI.identifyPageFont());
  identifyFontBtn.id = 'pillIdentifyFont';
  const qrBtn = pillButton('qr', guptaI18n.t('pill.qr'), () => window.browserAPI.showPageQr());
  qrBtn.id = 'pillQr';
  const calculatorBtn = pillButton('calculator', guptaI18n.t('pill.calculator'), () => window.browserAPI.openPage('calculator'));
  calculatorBtn.id = 'pillCalculator';
  const mediaBtn = pillButton('media', guptaI18n.t('media.title'), () => window.browserAPI.openMediaPopup());
  mediaBtn.id = 'pillMedia';
  const todosBtn = pillButton('todos', guptaI18n.t('pill.todos'), () => window.browserAPI.openPage('todos'));
  todosBtn.id = 'pillTodos';
  const imageBtn = pillButton('image', guptaI18n.t('menu.openImage'), () => window.browserAPI.openImage());
  imageBtn.id = 'pillImage';
  const pdfBtn = pillButton('pdf', guptaI18n.t('menu.openPdf'), () => window.browserAPI.openPdf());
  pdfBtn.id = 'pillPdf';
  const alarmBtn = pillButton('alarm', guptaI18n.t('pill.alarms'), () => window.browserAPI.openPage('alarms'));
  alarmBtn.id = 'pillAlarms';
  const weatherBtn = pillButton('weather', guptaI18n.t('pill.weather'), () => window.browserAPI.openPage('weather'));
  weatherBtn.id = 'pillWeather';
  const extensionsBtn = pillButton('extensions', guptaI18n.t('pill.extensions'), () => window.browserAPI.openExtensions());
  extensionsBtn.id = 'pillExtensions';
  pillActions.append(pickColorBtn, identifyFontBtn, qrBtn, calculatorBtn, mediaBtn, todosBtn, imageBtn, pdfBtn, alarmBtn, weatherBtn, extensionsBtn, layoutBtn, reloadBtn, favoriteBtn, closeBtn);

  const shortcutKey = 'gupta.island.shortcuts';
  const shortcutOrderKey = 'gupta.island.shortcuts.order';
  let shortcutPrefs = {};
  let shortcutOrder = [];
  try { shortcutPrefs = JSON.parse(localStorage.getItem(shortcutKey) || '{}') || {}; } catch {}
  try {
    const saved = JSON.parse(localStorage.getItem(shortcutOrderKey) || '[]');
    if (Array.isArray(saved)) shortcutOrder = saved;
  } catch {}
  const shortcuts = [
    { id: 'media', label: guptaI18n.t('media.title'), button: mediaBtn },
    { id: 'todos', label: guptaI18n.t('pill.todos'), button: todosBtn },
    { id: 'weather', label: guptaI18n.t('pill.weather'), button: weatherBtn },
    { id: 'extensions', label: guptaI18n.t('pill.extensions'), button: extensionsBtn },
    { id: 'image', label: guptaI18n.t('menu.openImage'), button: imageBtn },
    { id: 'pdf', label: guptaI18n.t('menu.openPdf'), button: pdfBtn },
    { id: 'alarms', label: guptaI18n.t('pill.alarms'), button: alarmBtn },
    { id: 'calculator', label: guptaI18n.t('pill.calculator'), button: calculatorBtn },
    { id: 'qr', label: guptaI18n.t('pill.qr'), button: qrBtn },
  ];
  const orderedShortcuts = () => [
    ...shortcutOrder.map((id) => shortcuts.find((shortcut) => shortcut.id === id)).filter(Boolean),
    ...shortcuts.filter((shortcut) => !shortcutOrder.includes(shortcut.id)),
  ];
  const applyShortcutPrefs = () => {
    const order = orderedShortcuts();
    for (const shortcut of order) shortcut.button.hidden = shortcutPrefs[shortcut.id] === false;
    pillActions.append(
      pickColorBtn,
      identifyFontBtn,
      ...order.map((shortcut) => shortcut.button),
      layoutBtn,
      reloadBtn,
      favoriteBtn,
      closeBtn
    );
  };
  applyShortcutPrefs();

  const customizeBtn = pillButton('customize', guptaI18n.t('settings.customize.title'), () => toggleShortcutMenu());
  customizeBtn.id = 'pillCustomize';
  customizeBtn.setAttribute('aria-expanded', 'false');
  document.getElementById('pillShortcuts')?.after(customizeBtn);
  const shortcutMenu = document.createElement('div');
  shortcutMenu.className = 'island-shortcut-menu';
  shortcutMenu.setAttribute('role', 'dialog');
  shortcutMenu.setAttribute('aria-label', guptaI18n.t('settings.customize.title'));
  shortcutMenu.hidden = true;
  const shortcutTitle = document.createElement('div');
  shortcutTitle.className = 'island-shortcut-title';
  shortcutTitle.textContent = guptaI18n.t('settings.customize.title');
  shortcutMenu.append(shortcutTitle);
  const shortcutRows = document.createElement('div');
  shortcutRows.className = 'island-shortcut-rows';
  shortcutMenu.append(shortcutRows);
  const moveShortcut = (index, delta) => {
    const order = orderedShortcuts().map((shortcut) => shortcut.id);
    const target = index + delta;
    if (target < 0 || target >= order.length) return;
    [order[index], order[target]] = [order[target], order[index]];
    shortcutOrder = order;
    try { localStorage.setItem(shortcutOrderKey, JSON.stringify(shortcutOrder)); } catch {}
    applyShortcutPrefs();
    renderShortcutRows();
  };
  function renderShortcutRows() {
    shortcutRows.replaceChildren();
    orderedShortcuts().forEach((shortcut, index) => {
      const row = document.createElement('div');
      row.className = 'island-shortcut-row';
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.checked = shortcutPrefs[shortcut.id] !== false;
      box.setAttribute('aria-label', shortcut.label);
      box.addEventListener('change', () => {
        shortcutPrefs[shortcut.id] = box.checked;
        try { localStorage.setItem(shortcutKey, JSON.stringify(shortcutPrefs)); } catch {}
        applyShortcutPrefs();
      });
      const text = document.createElement('span');
      text.textContent = shortcut.label;
      const up = document.createElement('button');
      up.type = 'button';
      up.className = 'island-shortcut-move';
      up.textContent = '↑';
      up.setAttribute('aria-label', `${shortcut.label} ↑`);
      up.disabled = index === 0;
      up.addEventListener('click', () => moveShortcut(index, -1));
      const down = document.createElement('button');
      down.type = 'button';
      down.className = 'island-shortcut-move';
      down.textContent = '↓';
      down.setAttribute('aria-label', `${shortcut.label} ↓`);
      down.disabled = index === shortcuts.length - 1;
      down.addEventListener('click', () => moveShortcut(index, 1));
      row.append(box, text, up, down);
      shortcutRows.append(row);
    });
  }
  renderShortcutRows();
  document.getElementById('chrome').append(shortcutMenu);
  function toggleShortcutMenu(force) {
    const show = typeof force === 'boolean' ? force : shortcutMenu.hidden;
    shortcutMenu.hidden = !show;
    customizeBtn.setAttribute('aria-expanded', String(show));
    if (!show) return;
    const rect = customizeBtn.getBoundingClientRect();
    shortcutMenu.style.top = `${Math.round(rect.bottom + 8)}px`;
    shortcutMenu.style.left = `${Math.max(8, Math.round(rect.right - 236))}px`;
    shortcutMenu.querySelector('input')?.focus();
  }
  document.addEventListener('pointerdown', (event) => {
    if (shortcutMenu.hidden) return;
    if (shortcutMenu.contains(event.target) || customizeBtn.contains(event.target)) return;
    toggleShortcutMenu(false);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !shortcutMenu.hidden) {
      event.stopPropagation();
      toggleShortcutMenu(false);
      customizeBtn.focus();
    }
  });

  pillActions.append(layoutBtn, reloadBtn, favoriteBtn, closeBtn);

  let downloadState = { active: 0, hasRecent: false, receivedBytes: 0, totalBytes: 0 };
  const downloadsBtn = pillButton('download', guptaI18n.t('pill.downloads'), () => {
    window.browserAPI.openPage('downloads');
    window.browserAPI.acknowledgeDownloads();
  });
  downloadsBtn.classList.add('pill-download');
  downloadsBtn.hidden = true;
  pillActions.append(downloadsBtn);

  // Secondary controls the merged horizontal island hides (they live in the
  // ⌘L panel and the menus). Per-tab essentials — reload, favorite, close and
  // the layout picker — stay put so the merged header still works without the
  // Island ever growing and squeezing the tab row. Status chips (shield,
  // downloads, private/capture) and the address stay put in every layout.
  for (const button of [
    pickColorBtn,
    identifyFontBtn,
    customizeBtn,
    ...shortcuts.map((shortcut) => shortcut.button),
  ]) {
    button.classList.add('pill-optional');
  }

  // The cistern: while a download is in flight the button fills like a vessel,
  // its surface a pair of drifting waves, and the glyph goes under as the level
  // rises. Built with DOM methods rather than innerHTML — the markup is static,
  // so there's no injection today, but this document holds browserAPI and an
  // HTML sink in it isn't worth three lines of convenience.
  const svgEl = (tag, attrs) => {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    return el;
  };
  const span = (cls) => {
    const el = document.createElement('span');
    el.className = cls;
    return el;
  };
  // A 6-period sine on a 240×20 box, midline y=10, closed below into a slab so
  // the crest reads as the fluid's surface rather than a floating line.
  const WAVE_D = 'M0 10 Q 10 0 20 10 T 40 10 T 60 10 T 80 10 T 100 10 T 120 10 T 140 10 T 160 10 T 180 10 T 200 10 T 220 10 T 240 10 V 21 H 0 Z';
  const wave = (cls) => {
    const svg = svgEl('svg', {
      class: `dl-wave ${cls}`,
      viewBox: '0 0 240 20',
      preserveAspectRatio: 'none',
      'aria-hidden': 'true',
    });
    svg.append(svgEl('path', { d: WAVE_D }));
    return svg;
  };

  const fluid = span('dl-fluid');
  fluid.append(wave('w1'), wave('w2'));
  const vessel = span('dl-vessel');
  vessel.append(fluid);
  const under = span('dl-under');
  const underGlyph = svgEl('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' });
  underGlyph.append(svgEl('path', { d: DOWNLOAD_D }));
  under.append(underGlyph);
  downloadsBtn.append(span('dl-glass'), vessel, under);

  // The download-complete sequence, per the design handoff's PORT-CHECKLIST:
  // the waves still at a full vessel, a check pops out of a solid accent disc
  // for ~3s, and then the vessel stays *held full* until the downloads page is
  // opened — it does not fall back to the idle glyph. Without this the level,
  // being derived from in-flight bytes, dropped to zero the instant `active`
  // emptied, so finishing a download drained the vessel.
  const DL_CHECK_MS = 3000;
  let lastCompletionSeen = null;
  let checkTimer = null;

  // A check knocked out of the disc: the disc paints --accent and sets its own
  // color to --surface-raised, so the stroke reads as a hole in it.
  const doneDisc = span('dl-done-disc');
  const checkGlyph = svgEl('svg', { viewBox: '0 0 16 16', 'aria-hidden': 'true' });
  checkGlyph.append(svgEl('path', { d: 'M3.5 8.5l3 3 6-6.5' }));
  doneDisc.append(checkGlyph);
  downloadsBtn.append(doneDisc);

  function renderDownloads() {
    const { active, hasRecent, receivedBytes, totalBytes, lastCompletedAt } = downloadState;
    downloadsBtn.hidden = !(active > 0 || hasRecent);
    downloadsBtn.classList.toggle('active', active > 0);

    // Keyed off the timestamp changing rather than `active` falling to 0, so a
    // cancelled download never borrows the finished one's celebration. No
    // first-observation guard is needed or wanted: main holds lastCompletedAt
    // in memory and starts every launch at null, so any value at all belongs to
    // this session — suppressing the first would cost every session its first
    // completion, which is the common case of exactly one.
    if (lastCompletedAt && lastCompletedAt !== lastCompletionSeen) {
      lastCompletionSeen = lastCompletedAt;
      // A download still running behind this one keeps the vessel live; the
      // check belongs to the moment the last of them lands.
      if (active === 0) {
        clearTimeout(checkTimer);
        downloadsBtn.classList.add('dl-check');
        checkTimer = setTimeout(() => {
          checkTimer = null;
          downloadsBtn.classList.remove('dl-check');
        }, DL_CHECK_MS);
      }
    }

    // Held full is the resting state for an unacknowledged completed download,
    // so it keys off hasRecent rather than a timer — main clears that when the
    // downloads page opens, which is exactly step 4 of the sequence.
    const heldFull = hasRecent && active === 0;
    downloadsBtn.classList.toggle('dl-done', heldFull);
    if (!heldFull && checkTimer) {
      clearTimeout(checkTimer);
      checkTimer = null;
      downloadsBtn.classList.remove('dl-check');
    }

    const pct = heldFull
      ? 1
      : active > 0 && totalBytes > 0 ? Math.min(1, receivedBytes / totalBytes) : 0;
    downloadsBtn.style.setProperty('--dl-progress', String(pct));

    downloadsBtn.title = active > 0
      ? guptaI18n.t('pill.downloading', { count: active })
      : heldFull ? guptaI18n.t('pill.downloadDone') : guptaI18n.t('pill.downloads');
  }
  renderDownloads();

  // --- Window controls (non-mac only; macOS gets native traffic lights) ---
  if (!isMac) {
    let mainMenuOpen = false;
    mainMenuButton.hidden = false;
    mainMenuButton.addEventListener('click', async () => {
      if (mainMenuOpen) return;
      const rect = mainMenuButton.getBoundingClientRect();
      mainMenuOpen = true;
      mainMenuButton.setAttribute('aria-expanded', 'true');
      try {
        await window.browserAPI.openMainMenu({ x: rect.left, y: rect.bottom });
      } finally {
        mainMenuOpen = false;
        mainMenuButton.setAttribute('aria-expanded', 'false');
      }
    });

    const mk = (icon, title, onClick, extraClass) => {
      const b = document.createElement('button');
      b.innerHTML = icon;
      b.title = title;
      if (extraClass) b.classList.add(extraClass);
      b.addEventListener('click', onClick);
      return b;
    };
    windowControls.append(
      mk(ICONS.heart, guptaI18n.t('menu.showFavorites'), () => window.browserAPI.openPage('bookmarks')),
      mk(ICONS.bot, guptaI18n.t('assistant.open'), () => window.browserAPI.openAssistantPopup()),
      mk(ICONS.minimize, guptaI18n.t('window.minimize'), () => window.browserAPI.minimizeWindow()),
      mk(ICONS.maximize, guptaI18n.t('window.maximize'), () => window.browserAPI.maximizeWindow()),
      mk(ICONS.close, guptaI18n.t('window.close'), () => window.browserAPI.closeWindow(), 'close-btn')
    );
  }

  function activeTab() {
    return state.tabs.find((t) => t.id === state.activeTabId) || null;
  }

  function glanceTab() {
    return state.tabs.find((t) => t.id === state.glanceTabId) || null;
  }

  /** The page URL behind a `view-source:` URL, else null. Chromium's
   * view-source: is a non-special scheme, so `new URL(...).host` is '' and
   * the pill would fall back to the literal "new tab".
   * (Keep in sync with overlay.js.) */
  function viewSourceTarget(url) {
    if (!url?.startsWith('view-source:')) return null;
    // A bare "view-source:" has no page behind it — null, not '', so callers
    // can trust a truthy result to be a URL worth parsing.
    return url.slice('view-source:'.length) || null;
  }

  /** Short label for a tab's location: host for web pages, page name for
   * internal ones, empty for a blank new tab. */
  function tabDomain(tab) {
    if (!tab?.url || tab.url.startsWith('gupta://newtab')) return '';
    try {
      const u = new URL(viewSourceTarget(tab.url) ?? tab.url);
      return u.protocol === 'gupta:' ? `gupta://${u.host}` : u.host;
    } catch {
      return tab.url;
    }
  }


  /** Which of the three things the pill's label is showing right now. */
  function pillLabelMode(tab) {
    if (tab?.isLoading) return 'loading';
    return tabDomain(tab) ? 'domain' : 'placeholder';
  }

  // No transition guard here, deliberately. The placeholder's motion is a CSS
  // animation on #pillDomain itself — an element that is never recreated — so
  // the ~10/s tabs:updated broadcasts cannot restart it. (The caret this
  // replaced WAS a child element, and rebuilding it each broadcast did restart
  // its animation, which is what the removed guard existed for.) Writing
  // textContent replaces a text node inside the animated element; it does not
  // touch the animation. classList.toggle with an unchanged force value is a
  // no-op, so the class does not churn either.
  function renderPillLabel(tab) {
    const next = pillLabelMode(tab);
    pillDomain.textContent = next === 'loading' ? guptaI18n.t('tab.loading')
      : next === 'domain' ? tabDomain(tab)
        : guptaI18n.t('pill.placeholder');
    // A host name is page data, not interface copy (pseudo-locale sweep).
    pillDomain.toggleAttribute('data-i18n-ignore', next === 'domain');
    pillDomain.classList.toggle('dim', next === 'loading');
    pillDomain.classList.toggle('placeholder', next === 'placeholder');
    pillSlash.hidden = next !== 'placeholder';
  }

  function faviconFallbackLabel(tab) {
    try {
      const host = new URL(tab?.url || '').hostname.replace(/^www\./i, '');
      return Array.from(host)[0]?.toUpperCase() || '•';
    } catch {
      return '•';
    }
  }

  function setFavicon(el, tab, base = 'favicon') {
    el.className = base + (tab?.isLoading ? ' loading' : '');
    el.style.backgroundImage = '';
    el.textContent = '';
    if (!tab || tab.isLoading) return;
    if (tab.url.startsWith('gupta://')) {
      // CSS supplies the reviewed internal-page artwork consistently across
      // the resting pill, glance picker, overlay rows, and dot peeks.
      el.classList.add('internal');
    } else if (tab.favicon) {
      el.classList.add('has-icon');
      el.style.backgroundImage = `url("${tab.favicon.replace(/[\\"]/g, '\\$&')}")`;
    } else {
      // A site with no usable image still gets a recognizable identity instead
      // of the old anonymous gray box. The real favicon replaces this on the
      // next tabs:updated broadcast if a later candidate succeeds.
      el.classList.add('fallback');
      el.textContent = faviconFallbackLabel(tab);
    }
  }

  function renderGlance() {
    const tab = glanceTab();
    const visible = !!tab && !!glanceLayout;
    glanceHeader.hidden = !visible;
    glanceDivider.hidden = !visible;
    stripEl.classList.toggle('glance-open', visible);
    if (!visible) {
      stripEl.style.removeProperty('--glance-primary-right');
      stripEl.style.removeProperty('--glance-primary-width');
      return;
    }

    const { primary, glanceHeader: header, divider, page, direction, ratio } = glanceLayout;
    const chromePrimaryRight = direction === 'horizontal'
      ? primary.x + primary.width
      : page.x + Math.round(page.width * 0.68);
    stripEl.style.setProperty('--glance-primary-right', `${chromePrimaryRight}px`);
    stripEl.style.setProperty('--glance-primary-width', `${chromePrimaryRight - page.x}px`);
    glanceDivider.dataset.direction = direction;
    glanceDivider.style.left = `${divider.x}px`;
    glanceDivider.style.top = `${divider.y}px`;
    glanceDivider.style.width = `${divider.width}px`;
    glanceDivider.style.height = `${divider.height}px`;
    glanceDivider.setAttribute('aria-orientation', direction === 'horizontal' ? 'vertical' : 'horizontal');
    glanceDivider.setAttribute('aria-valuenow', String(Math.round(ratio * 100)));
    glanceDivider.setAttribute('aria-valuetext', guptaI18n.t('glance.dividerValue', { percent: Math.round(ratio * 100) }));

    glanceHeader.style.left = `${header.x}px`;
    glanceHeader.style.top = `${header.y}px`;
    glanceHeader.style.width = `${header.width}px`;
    glanceHeader.style.height = `${header.height}px`;
    glanceHeader.style.paddingRight = `${direction === 'horizontal' && !isMac ? 126 : 12}px`;
    glanceHeader.dataset.direction = direction;
    glanceHeader.classList.toggle('private', !!tab.private);
    setFavicon(glanceFavicon, tab);
    // Keep an already-known title visible while the reference navigates —
    // same rule as the picker rows: replacing useful identity with a generic
    // loading label makes the header useless on slow or long-lived loads.
    glanceTitle.textContent = tab.title || tabDomain(tab)
      || (tab.isLoading ? guptaI18n.t('tab.loading') : tab.private ? guptaI18n.t('tab.privateLabel') : guptaI18n.t('tab.new'));
    glanceHeader.title = tab.title || glanceTitle.textContent;
  }

  function queueGlanceResize(point) {
    queuedGlancePoint = point;
    if (glanceResizeFrame) return;
    glanceResizeFrame = requestAnimationFrame(() => {
      glanceResizeFrame = 0;
      const queued = queuedGlancePoint;
      queuedGlancePoint = null;
      if (queued) window.browserAPI.resizeGlance(queued);
    });
  }

  function pointForGlanceRatio(ratio) {
    if (!glanceLayout) return null;
    const { page, direction, divider, glanceHeader: header } = glanceLayout;
    return direction === 'horizontal'
      ? { x: page.x + (page.width - divider.width) * ratio, y: page.y }
      : { x: page.x, y: page.y + (page.height - divider.height - header.height) * ratio };
  }

  /** Faux header: paint the strip with the active page's own top-edge
   * color so it reads as a continuation of the site, not a chrome bar.
   * Private tabs keep the private theme untinted. */
  function applyStripTint(tab) {
    // A theme handoff invalidates the previous website sample. Ignore any
    // stale tabs:updated payload still in flight until main clears/resamples it.
    const tint = (!themeHandoffPending && !tab?.private && (tab?.pageBg || tab?.themeColor)) || null;
    if (!tint) {
      // Private keeps its dedicated token scope. For ordinary tabs, paint the
      // newly selected theme immediately instead of waiting for Electron to
      // propagate prefers-color-scheme into this renderer.
      const optimisticBg = tab?.private
        ? 'var(--bg)'
        : ({ light: '#ffffff', dark: '#0e0e0e' }[pendingThemeAppearance] ?? 'var(--bg)');
      // The normal strip transition is for site-to-site faux-header changes.
      // A theme preview should land in this interaction frame, not animate
      // for another transition after the command has already completed.
      stripEl.classList.toggle('theme-optimistic', !tab?.private && themeHandoffPending);
      stripEl.style.setProperty('--page-bg', optimisticBg);
      // On Windows/Linux the window controls use the current theme tokens.
      // Keep their dark-background treatment in step with the early strip
      // paint while those tokens are still catching up.
      stripEl.classList.toggle('tint-dark', pendingThemeAppearance === 'dark');
      return;
    }
    stripEl.classList.remove('theme-optimistic');
    stripEl.style.setProperty('--page-bg', tint);
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(tint.slice(i, i + 2), 16));
    stripEl.classList.toggle('tint-dark', 0.299 * r + 0.587 * g + 0.114 * b < 128);
  }

  function themeAppearanceMatchesMedia(appearance) {
    return darkSchemeQuery.matches === (appearance === 'dark');
  }

  function releaseOptimisticThemeAppearance() {
    if (!pendingThemeAppearance || !themeAppearanceMatchesMedia(pendingThemeAppearance)) return;
    pendingThemeAppearance = null;
    themeHandoffPending = false;
    applyStripTint(activeTab());
  }

  window.browserAPI.onThemeAppearance((appearance) => {
    if (appearance === 'pending') {
      // "System" cannot be resolved until main removes an explicit override.
      // Disable the strip transition now; a resolved appearance follows.
      pendingThemeAppearance = null;
      themeHandoffPending = true;
      applyStripTint(activeTab());
      return;
    }
    if (appearance !== 'light' && appearance !== 'dark') return;
    // If Chromium won the race, use the tokenized CSS immediately. Otherwise
    // bridge only the gap until matchMedia's change event below releases it.
    pendingThemeAppearance = themeAppearanceMatchesMedia(appearance) ? null : appearance;
    themeHandoffPending = !!pendingThemeAppearance;
    applyStripTint(activeTab());
  });
  darkSchemeQuery.addEventListener('change', releaseOptimisticThemeAppearance);

  const DOT_CAP = 8;

  /** The resting Island is current context, not a false total-tab map:
   * standalone pins stay globally reachable, followed by the active section
   * (named group, loose tabs, or the pinned shelf itself). Every node remains
   * one real tab. A window-wide +N accounts for everything not directly shown.
   *
   * Eight is a hard total budget. When pins + the active section exceed it,
   * retain the active tab, then as many standalone pins as fit, then use the
   * remaining slots for an active-containing window of the current section.
   * Quiet state is deliberately irrelevant: discarding a renderer must not
   * make its tab disappear, move, or churn the dot DOM. */
  function islandTabPresentation() {
    const tab = activeTab();
    if (!tab) return { pinned: [], section: [], shown: [], hidden: 0 };

    const standalonePins = state.tabs.filter((t) => t.pinned && !t.groupId);
    const activeIsStandalonePin = tab.pinned && !tab.groupId;

    const activeWindow = (members, capacity) => {
      if (members.length <= capacity) return members;
      const activeIdx = Math.max(0, members.indexOf(tab));
      const start = activeIdx < capacity
        ? 0
        : Math.min(activeIdx - (capacity - 1), members.length - capacity);
      return members.slice(start, start + capacity);
    };

    // The pinned shelf is already the active section in this case. Return it
    // as one set so no artificial section gap or duplicate active dot appears.
    if (activeIsStandalonePin) {
      const pinned = activeWindow(standalonePins, DOT_CAP);
      return {
        pinned,
        section: [],
        shown: pinned,
        hidden: Math.max(0, state.tabs.length - pinned.length),
      };
    }

    // Reserve one slot for the active tab before applying pinned-first
    // priority. Any additional standalone pins remain included in +N.
    const pinned = standalonePins.slice(0, Math.max(0, DOT_CAP - 1));
    const sectionMembers = tab.groupId
      ? state.tabs
        .filter((t) => t.groupId === tab.groupId)
        .sort((a, b) => Number(b.pinned) - Number(a.pinned))
      : state.tabs.filter((t) => !t.groupId && !t.pinned);
    const section = activeWindow(sectionMembers, DOT_CAP - pinned.length);
    const shown = [...pinned, ...section];
    return {
      pinned,
      section,
      shown,
      hidden: Math.max(0, state.tabs.length - shown.length),
    };
  }

  function islandDots() {
    const { pinned, section, hidden } = islandTabPresentation();
    const pinnedNodes = pinned.map(tabDot);
    const sectionNodes = section.map(tabDot);
    if (pinnedNodes.length && sectionNodes.length) sectionNodes[0].classList.add('dot-section-start');
    const nodes = [...pinnedNodes, ...sectionNodes];
    if (hidden > 0) {
      const more = document.createElement('button');
      more.className = 'pill-overflow';
      more.textContent = `+${hidden}`;
      more.title = guptaI18n.t('pill.moreTabs', { count: hidden });
      more.setAttribute('aria-label', more.title);
      more.addEventListener('click', (e) => { e.stopPropagation(); window.browserAPI.openIsland(); });
      nodes.push(more);
    }
    return nodes;
  }

  /** Everything the dot row's DOM depends on, as a string. Deliberately omits
   * blockedCount (the shield owns it): tab loads emit ~10 tabs:updated/s that
   * only bump blocked counts, and rebuilding the row on each would restart a
   * hovered peek's reveal and drop keyboard focus off a focused dot. */
  function dotsSignature() {
    const { pinned, shown, hidden } = islandTabPresentation();
    return JSON.stringify({
      // The first active-section dot gains spacing after the pinned set, so a
      // pin/group move can change the DOM even if the visible ids do not.
      pinnedCount: pinned.length,
      shown: shown.map((t) => ({
        id: t.id,
        active: t.id === state.activeTabId,
        loading: t.isLoading,
        private: t.private,
        title: t.title || 'untitled',
        // Group color changes (a context-menu recolor) must rebuild the row
        // too — the dot wears the group's color hairline.
        color: state.groups.find((g) => g.id === t.groupId)?.color ?? null,
        // While loading, setFavicon deliberately ignores both URL and favicon;
        // omit them here too so an irrelevant favicon event cannot churn the
        // row before the loading state changes.
        favicon: t.isLoading
          ? 'loading'
          : t.url?.startsWith('gupta://')
            ? 'internal'
            : t.favicon || 'fallback',
      })),
      hidden,
    });
  }
  let lastDotsSig = null;
  let lastTabsSig = null;
  let lastAppliedTabLayout = null;

  function tabDot(t) {
    const dot = document.createElement('button');
    // Stable identity lets trusted chrome tests and future focus restoration
    // address a dot without relying on page titles, which are not unique.
    dot.dataset.tabId = t.id;
    // Group identity on the resting pill: a colored hairline under the dot,
    // colored by the group's palette id (null = plain). Rendered as a class
    // so styles.css owns every color value.
    const groupColor = t.groupId ? state.groups.find((g) => g.id === t.groupId)?.color ?? null : null;
    dot.className =
      'island-dot' +
      (t.id === state.activeTabId ? ' active' : '') +
      (t.isLoading ? ' loading' : '') +
      (t.private ? ' private' : '') +
      (groupColor ? ` group-${groupColor}` : '');
    const dotTitle = t.title || guptaI18n.t('tab.untitled');
    dot.title = dotTitle;
    // A tab title is page data, not interface copy (pseudo-locale sweep).
    if (t.title) dot.dataset.i18nIgnore = '';
    // A dot is a switch target, not a status field: quiet is carried by the
    // row-level dim on the panel row and rail, never on the dot.
    dot.setAttribute('aria-label', guptaI18n.t('dot.switchTo', { title: dotTitle }));
    // Hover/focus peek: the dot blooms into its tab's favicon so you can tell
    // which site it holds before switching. Reuses the pill favicon rendering
    // (has-icon / internal / loading / fallback); the native title tooltip
    // still carries the exact page title a beat later.
    const peek = document.createElement('span');
    setFavicon(peek, t, 'dot-peek favicon');
    dot.appendChild(peek);
    dot.addEventListener('click', (e) => {
      e.stopPropagation(); // switch without expanding
      window.browserAPI.switchTab(t.id);
    });
    // Drag one pill dot onto another → native group menu (New group,
    // every named group, removal). Plain HTML5 drag channels only the
    // source's id; the drop target carries its own.
    dot.draggable = true;
    dot.addEventListener('dragstart', () => {
      dotDraggingId = t.id;
      dot.classList.add('dragging');
    });
    dot.addEventListener('dragend', () => { dotDraggingId = null; });
    return dot;
  }

  let dotDraggingId = null;
  // One listener set on the dot row itself (not per dot): it survives the
  // re-renders replaceChildren performs and resolves the drop target from
  // below the cursor, so the dragged dot can simply ask for its sibling.
  pillDots.addEventListener('dragover', (e) => {
    if (dotDraggingId == null) return;
    if (e.target.closest?.('.island-dot')) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
    }
  });
  pillDots.addEventListener('drop', (e) => {
    if (dotDraggingId == null) return;
    e.preventDefault();
    const target = e.target.closest?.('.island-dot');
    const id = dotDraggingId;
    dotDraggingId = null;
    if (!target || String(target.dataset.tabId) === String(id)) return;
    window.browserAPI.showDropGroupMenu({ sourceId: Number(id), targetId: Number(target.dataset.tabId), point: { x: e.clientX, y: e.clientY } });
  });
  pillDots.addEventListener('dragend', () => { dotDraggingId = null; });

  // ---- Gupta Spaces mark (F41) ----
  // The strip reads the same projection as the Spaces menu and only draws the
  // current space's mark: its symbol and name on its colour, the grey Spaces
  // planet (SpaceIdentity.SPACES_GLYPH) when this window is in no space,
  // nothing before the first space exists.
  let spaces = { items: [], tint: 'mark' };
  let markedSpace = { id: null, index: -1 };
  let spaceMarkPainted = false;
  function symbolSvg(elements) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    for (const [tag, attrs] of elements) {
      const node = document.createElementNS(SVG_NS, tag);
      for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
      svg.append(node);
    }
    return svg;
  }
  function chromeTheme() {
    if (document.documentElement.dataset.theme === 'private') return 'private';
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  // The menu lines up with the mark but hangs from the Island's bottom edge,
  // so it never covers the Island (spec D18).
  function spacesAnchor() {
    return { left: pillSpace.getBoundingClientRect().left, bottom: islandPill.getBoundingClientRect().bottom };
  }
  function renderSpaceMark() {
    const items = Array.isArray(spaces.items) ? spaces.items : [];
    const index = items.findIndex((w) => w.active);
    const bound = index >= 0 ? items[index] : null;
    const state = bound ? 'space' : items.length ? 'neutral' : 'none';
    const widthBefore = pillSpace.hidden ? 0 : pillSpace.getBoundingClientRect().width;
    pillSpace.hidden = state === 'none';
    pillSpace.dataset.state = state;
    islandPill.classList.toggle('has-space', state === 'space');
    document.documentElement.dataset.spaceTint = spaces.tint || 'mark';
    if (bound) {
      // The quiet mark: the space's exact colour fills the square behind its
      // symbol (white or black on it); data-edge outlines a colour that would
      // vanish into the Island. The band wash is only for the dev tint switch.
      const theme = chromeTheme();
      const painted = SpaceIdentity.paint(bound.color, theme) ?? SpaceIdentity.paint(SpaceIdentity.PRESETS[0].hex, theme);
      pillSpace.style.setProperty('--space-fill', painted.fill);
      pillSpace.style.setProperty('--space-on', painted.on);
      pillSpace.dataset.edge = String(painted.edge);
      document.documentElement.style.setProperty('--space-band-wash', SpaceIdentity.wash(painted.fill, theme));
      pillSpace.title = guptaI18n.t('spaces.mark.current', { name: bound.name });
    } else {
      pillSpace.style.removeProperty('--space-fill');
      pillSpace.style.removeProperty('--space-on');
      delete pillSpace.dataset.edge;
      document.documentElement.style.removeProperty('--space-band-wash');
      pillSpace.title = guptaI18n.t('footer.workspaces');
    }
    pillSpace.setAttribute('aria-label', pillSpace.title);
    const symbol = bound ? (SpaceIdentity.isSymbol(bound.symbol) ? bound.symbol : SpaceIdentity.SYMBOL_IDS[0]) : 'neutral';
    if (pillSpaceSymbol.dataset.symbol !== symbol) {
      pillSpaceSymbol.replaceChildren(symbolSvg(bound ? SpaceIdentity.SYMBOLS[symbol] : SpaceIdentity.SPACES_GLYPH));
      pillSpaceSymbol.dataset.symbol = symbol;
    }
    pillSpaceName.textContent = bound?.name ?? '';
    const next = { id: bound?.id ?? null, index };
    if (spaceMarkPainted && next.id !== markedSpace.id) animateSpaceSwitch(markedSpace.index, index, widthBefore);
    markedSpace = next;
    spaceMarkPainted = true;
  }
  // A switch slides the new mark in from the side it comes from in the list
  // (moving down the list, content moves up) while the page cluster follows
  // and the mark settles to its new width — critically damped, no overshoot.
  // Reduce Motion keeps only a cross-fade.
  function animateSpaceSwitch(fromIndex, toIndex, widthBefore) {
    const easing = 'cubic-bezier(.2, .9, .25, 1)';
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      for (const node of [pillSpaceSymbol, pillSpaceName]) node.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: 'ease-out' });
      return;
    }
    const dir = toIndex > fromIndex ? 1 : -1;
    for (const node of [pillSpaceSymbol, pillSpaceName]) {
      node.animate([{ transform: `translateY(${7 * dir}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 300, easing });
    }
    for (const node of [pillDots, pillFavicon, pillDomain]) {
      node.animate([{ transform: `translateX(${10 * dir}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 300, easing });
    }
    const widthAfter = pillSpace.hidden ? 0 : pillSpace.getBoundingClientRect().width;
    if (widthBefore && widthAfter && widthBefore !== widthAfter) {
      pillSpace.animate([{ width: `${widthBefore}px` }, { width: `${widthAfter}px` }], { duration: 320, easing });
    }
  }
  function applySpaces(payload) {
    spaces = payload && Array.isArray(payload.items) ? payload : { items: [], tint: 'mark' };
    renderSpaceMark();
  }
  window.browserAPI.listWorkspaces().then(applySpaces, () => {});
  window.browserAPI.onWorkspacesUpdated(applySpaces);
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', renderSpaceMark);
  // Pressing the mark while its menu is open closes the menu: the press takes
  // focus from the overlay, whose blur closes it before the click arrives. The
  // click then says so, and main never reopens it (a blink).
  let pressedWhileOpen = false;
  pillSpace.addEventListener('pointerdown', () => { pressedWhileOpen = pillSpace.getAttribute('aria-expanded') === 'true'; });
  pillSpace.addEventListener('mousedown', (e) => e.preventDefault());
  pillSpace.addEventListener('click', (e) => {
    e.stopPropagation(); // the pill's own click opens the ⌘L panel
    const closing = pressedWhileOpen; pressedWhileOpen = false;
    window.browserAPI.openSpacesMenu({ ...spacesAnchor(), closing });
  });

  const LAYOUT_LABEL_KEYS = {
    island: 'menu.layoutIsland',
    vertical: 'menu.layoutVertical',
    flyout: 'menu.layoutFlyout',
    drawer: 'menu.layoutDrawer',
    cards: 'menu.layoutCards',
    horizontal: 'menu.layoutHorizontal',
  };

  function renderLayoutButton() {
    const layout = LAYOUT_LABEL_KEYS[state.tabLayout] ? state.tabLayout : 'island';
    layoutBtn.dataset.layout = layout;
    const beta = layout === 'vertical' ? '' : ` (${guptaI18n.t('settings.general.betaBadge')})`;
    const title = `${guptaI18n.t('menu.tabLayout')} · ${guptaI18n.t(LAYOUT_LABEL_KEYS[layout])}${beta}`;
    layoutBtn.title = title;
    layoutBtn.setAttribute('aria-label', title);
  }

  function scrollActiveTabIntoView() {
    if (document.documentElement.dataset.tabLayout !== 'horizontal') return;
    if (state.activeTabId == null) return;
    const activeDot = pillDots.querySelector(`.island-dot[data-tab-id="${CSS.escape(String(state.activeTabId))}"]`);
    activeDot?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
  }

  // Build one horizontal-strip tab button: title + close. Mirrors Image 1's
  // rounded tab cards; clicking switches tabs, clicking × closes the tab.
  function buildTab(tab) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'tab' + (tab.id === state.activeTabId ? ' active' : '');
    btn.dataset.tabId = String(tab.id);
    btn.title = tab.title || tabDomain(tab) || guptaI18n.t('tab.untitled');
    btn.addEventListener('click', (event) => {
      event.stopPropagation();
      window.browserAPI.switchTab(tab.id);
    });
    const favicon = document.createElement('span');
    setFavicon(favicon, tab);
    favicon.setAttribute('aria-hidden', 'true');
    const title = document.createElement('span');
    title.className = 'tab-title';
    title.textContent = tab.title || tabDomain(tab) || guptaI18n.t('tab.untitled');
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'tab-close';
    close.setAttribute('aria-label', guptaI18n.t('tab.close'));
    close.innerHTML = '×';
    close.addEventListener('click', (event) => {
      event.stopPropagation();
      window.browserAPI.closeTab(tab.id);
    });
    btn.append(favicon, title, close);
    return btn;
  }

  // Trailing "+" that opens a tab without leaving the merged header row.
  function buildNewTabButton() {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'tab-new';
    const shortcut = window.browserAPI.platform === 'darwin' ? '⌘T' : `${guptaI18n.t('key.ctrl')}+T`;
    btn.title = guptaI18n.t('pill.newTab.title', { shortcut });
    btn.setAttribute('aria-label', guptaI18n.t('tab.new'));
    btn.innerHTML = PILL_ICONS.plus;
    btn.addEventListener('click', (event) => {
      event.stopPropagation();
      window.browserAPI.createTab(null, { focusAddress: true });
    });
    return btn;
  }
  const tabNewBtn = buildNewTabButton();

  // --- Self-closing horizontal tab row --------------------------------
  // Folded, the row keeps only the active tab so the merged header stays
  // quiet; approaching or focusing it slides the rest back in and it folds
  // again a beat after the pointer leaves.
  const TAB_CONDENSE_DELAY_MS = 420;
  const TAB_REVEAL_SETTLE_MS = 320;
  let tabCondenseTimer = 0;
  let tabLastRevealAt = 0;

  function expandTabs() {
    clearTimeout(tabCondenseTimer);
    tabCondenseTimer = 0;
    tabLastRevealAt = Date.now();
    tabStrip.classList.remove('is-condensed');
  }

  function condenseTabs() {
    if (document.documentElement.dataset.tabLayout !== 'horizontal') return;
    // Nothing to fold when the active tab is the only one.
    if (state.tabs.length < 2) return;
    // Re-check at fold time: a transient leave while the row resizes must not
    // pull the tabs out from under a pointer that is still on them.
    if (Date.now() - tabLastRevealAt < TAB_REVEAL_SETTLE_MS) return;
    if (tabStrip.matches(':hover')) return;
    if (tabStrip.contains(document.activeElement)) return;
    tabStrip.classList.add('is-condensed');
  }

  function scheduleTabCondense() {
    clearTimeout(tabCondenseTimer);
    tabCondenseTimer = setTimeout(condenseTabs, TAB_CONDENSE_DELAY_MS);
  }

  tabStrip.addEventListener('pointerenter', expandTabs);
  tabStrip.addEventListener('pointermove', () => {
    if (tabCondenseTimer) {
      clearTimeout(tabCondenseTimer);
      tabCondenseTimer = 0;
    }
  }, { passive: true });
  tabStrip.addEventListener('pointerleave', (event) => {
    if (event.relatedTarget && tabStrip.contains(event.relatedTarget)) return;
    scheduleTabCondense();
  });
  tabStrip.addEventListener('focusin', expandTabs);
  tabStrip.addEventListener('focusout', (event) => {
    if (tabStrip.contains(event.relatedTarget)) return;
    scheduleTabCondense();
  });

  function render() {
    requestAnimationFrame(() => reportIslandRect());
    // The rail is a presentation of this same trusted payload, not another
    // tab store. Its module also applies the layout attribute/width used to
    // center the resting Island over the remaining website pane.
    window.guptaVerticalTabs?.render(state);
    // Mirror the applied layout onto the root so the stylesheet can hide the
    // horizontal strip in vertical mode even before the first payload lands.
    document.documentElement.dataset.tabLayout = state.tabLayout || 'island';
    const appliedTabLayout = document.documentElement.dataset.tabLayout;
    // The merged horizontal header collapses the Island's secondary actions so
    // the address reads as one quiet pill; CSS reveals them on interaction.
    islandPill.classList.toggle('island-compact', appliedTabLayout === 'horizontal');
    if (appliedTabLayout !== lastAppliedTabLayout) {
      lastAppliedTabLayout = appliedTabLayout;
      // Entering the merged header folds the row to the active tab; leaving it
      // restores the full rail and drops the fold class entirely.
      tabStrip.classList.toggle('is-condensed', appliedTabLayout === 'horizontal');
      scrollActiveTabIntoView();
    }
    renderLayoutButton();

    const tab = activeTab();

    backBtn.disabled = !tab?.canGoBack;
    forwardBtn.disabled = !tab?.canGoForward;
    const reloadMode = tab?.isLoading ? 'stop' : 'reload';
    if (reloadBtn.dataset.mode !== reloadMode) {
      reloadBtn.dataset.mode = reloadMode;
      reloadBtn.innerHTML = PILL_ICONS[reloadMode];
      reloadBtn.title = reloadMode === 'stop' ? guptaI18n.t('pill.stop') : guptaI18n.t('pill.reload');
    }
    // Nothing to close with no tabs. This has to ride the tab render pass:
    // renderDownloads() only runs on download broadcasts, so a session with
    // no downloads would never re-evaluate it.
    closeBtn.hidden = !state.tabs.length;

    // Favorites only apply to real web pages (gupta:// and private tabs are
    // no-ops in main), so mirror the overlay and disable the heart otherwise.
    const favoritable = /^https?:\/\//.test(tab?.url || '');
    favoriteBtn.disabled = !favoritable;
    // Same gate as main's isInspectablePage: http(s) and file pages only.
    const inspectable = /^(https?|file):\/\//.test(tab?.url || '');
    pickColorBtn.disabled = !inspectable;
    identifyFontBtn.disabled = !inspectable;
    qrBtn.disabled = !/^https?:\/\//.test(tab?.url || '');
    favoriteBtn.classList.toggle('on', favoritable && !!tab?.bookmarked);
    favoriteBtn.title = tab?.bookmarked ? guptaI18n.t('pill.unfavorite') : guptaI18n.t('pill.favorite');

    // Only rebuild the dot row when the dots themselves change — not on every
    // blocked-count broadcast (see dotsSignature). Rebuilding tears down each
    // dot's peek span and any keyboard focus on it.
    const dotsSig = dotsSignature();
    if (dotsSig !== lastDotsSig) {
      lastDotsSig = dotsSig;
      pillDots.replaceChildren(...islandDots());
      scrollActiveTabIntoView();
    }

    const tabsSig = state.tabs.map((t) => `${t.id}:${t.title}:${t.url}`).join('|');
    if (tabsSig !== lastTabsSig) {
      lastTabsSig = tabsSig;
      tabStrip.replaceChildren(...state.tabs.map(buildTab), tabNewBtn);
    }
    // Active state is a class toggle rather than a rebuild: the marker can
    // animate, keyboard focus on a sibling survives a switch, and the strip
    // keeps its scroll position while a page title changes.
    let activeStripTab = null;
    for (const button of tabStrip.querySelectorAll('.tab')) {
      const active = button.dataset.tabId === String(state.activeTabId);
      button.classList.toggle('active', active);
      if (active) {
        button.setAttribute('aria-current', 'page');
        activeStripTab = button;
      } else {
        button.removeAttribute('aria-current');
      }
    }
    if (appliedTabLayout === 'horizontal' && activeStripTab) {
      const view = tabStrip.getBoundingClientRect();
      const tabRect = activeStripTab.getBoundingClientRect();
      let target = tabStrip.scrollLeft;
      if (tabRect.left < view.left) target -= view.left - tabRect.left + 4;
      else if (tabRect.right > view.right) target += tabRect.right - view.right + 4;
      if (target !== tabStrip.scrollLeft) {
        tabStrip.scrollTo({ left: target, behavior: 'smooth' });
      }
    }

    setFavicon(pillFavicon, tab);
    renderPillLabel(tab);

    // tab.connection is main's single derivation (null while loading, so the
    // old page's security state can't linger under a "Loading…" domain).
    const securityWarning = ['insecure', 'certificate-error', 'certificate-exception'].includes(tab?.siteInfo?.state);
    pillInsecure.hidden = !securityWarning;
    pillInsecure.title = tab?.siteInfo?.title ?? guptaI18n.t('pill.insecure.fallback');
    pillInsecure.setAttribute('aria-label', guptaI18n.t('pill.insecure.open', { title: pillInsecure.title }));

    pillPrivateChip.hidden = !tab?.private;
    // A view-source tab is opened fresh, so Back is dead and the island has
    // no per-tab close control — without this chip the tab is a dead end.
    // Suppressed on a private tab (view-source inherits the opener's privacy):
    // the private chip already closes the tab, and two adjacent ✕ chips doing
    // the same thing is noise.
    pillSourceChip.hidden = !viewSourceTarget(tab?.url) || !!tab?.private;

    // Fill-hint chip (spec §5): the active tab declared an authoritative
    // login form and 1Password fill is configured. Click = the normal
    // explicit fill — an invitation, never an action. Gated on the API
    // existing so Windows/Linux never surface it.
    pillFillHint.hidden = !(tab?.fillHint === true
      && typeof window.browserAPI.fillLoginFromOnePassword === 'function');

    // Shield chip: state fully derived in main (shield-model.js) and shipped
    // on the broadcast — the strip only renders. Always present on a page
    // with a blockable host, so the popover entry point never vanishes.
    const shield = tab?.shield ?? { mode: 'hidden', count: 0, title: '' };
    pillShield.hidden = shield.mode === 'hidden';
    pillShield.classList.toggle('shield-off', shield.mode === 'off');
    pillShield.classList.toggle('shield-quiet', shield.mode === 'quiet');
    pillShield.classList.toggle('shield-restarting', shield.mode === 'restarting');
    pillShieldCount.textContent = shield.mode === 'count' ? String(shield.count) : '';
    pillShield.title = shield.title;
    pillShield.setAttribute('aria-label', shield.title);

    // Capture chip: WINDOW-WIDE — lit while any tab or popup captures
    // (spec §6.1), unlike every per-active-tab neighbour in the pill.
    const cap = state.captureChip ?? { audio: false, video: false };
    pillCapture.hidden = !cap.audio && !cap.video;
    // toggleAttribute, not .hidden — SVGElement has no hidden IDL property,
    // so the property form silently does nothing on these glyphs.
    pillCaptureMic.toggleAttribute('hidden', !cap.audio);
    pillCaptureCam.toggleAttribute('hidden', !cap.video);
    const capTitle = cap.audio && cap.video ? guptaI18n.t('capture.both')
      : cap.video ? guptaI18n.t('capture.camera') : guptaI18n.t('capture.microphone');
    pillCapture.title = capTitle;
    pillCapture.setAttribute('aria-label', capTitle);

    // Display-share chip: WINDOW-WIDE — pending picker or active share on
    // any tab in this window, including a backgrounded sharing tab.
    const shares = state.displayShares ?? [];
    pillDisplayShare.hidden = shares.length === 0;
    const shareTitle = shares.length !== 1 ? guptaI18n.t('share.count', { count: shares.length })
      : shares[0].pending ? guptaI18n.t('share.choosing')
        : shares[0].surfaceLabel ? guptaI18n.t('share.sharing', { surface: shares[0].surfaceLabel })
          : guptaI18n.t('share.sharingScreen');
    pillDisplayShare.title = shareTitle;
    pillDisplayShare.setAttribute('aria-label', shareTitle);

    // The private theme scope follows the active tab.
    if (tab?.private) document.documentElement.dataset.theme = 'private';
    else delete document.documentElement.dataset.theme;
    // The space mark's ink depends on that theme, so it is drawn after it.
    renderSpaceMark();

    applyStripTint(tab);
    renderGlance();

    // The strip's draggable region is registered at the WINDOW level and
    // hit-tests above every WebContentsView — with the command bar overlay
    // expanded over the strip band, it would swallow clicks meant for the
    // panel's input row (the ✕, nav buttons). Suspend it while overlaid.
    stripEl.classList.toggle('drag-suspended', islandMode === 'panel' || islandMode === 'palette');
  }

  // Quick exit: either chip closes the active tab — the private chip leaves
  // private mode, the source chip is the way back out of a page-source tab
  // (whose Back is dead). One shared handler so the two can't drift apart.
  for (const chip of [pillPrivateChip, pillSourceChip]) {
    chip.addEventListener('click', (e) => {
      e.stopPropagation();
      if (state.activeTabId) window.browserAPI.closeTab(state.activeTabId);
    });
  }

  // The chip toggles the site-protection popover; stopPropagation keeps the
  // pill's own click (open panel) out of it. Enter/Space come free — it's a
  // real <button>, and islandPill's keydown guard ignores focused children.
  function shieldAnchorFor(trigger) {
    const button = trigger === 'insecure' ? pillInsecure : pillShield;
    const r = button.getBoundingClientRect();
    return { right: r.right, center: r.left + r.width / 2, bottom: r.bottom, trigger };
  }
  pillShield.addEventListener('click', (e) => {
    e.stopPropagation();
    window.browserAPI.openShieldPopover(shieldAnchorFor('shield'));
  });

  pillFillHint.addEventListener('click', (e) => {
    e.stopPropagation();
    window.browserAPI.fillLoginFromOnePassword?.();
  });

  // The not-secure badge is the popover's second door — same room, anchored
  // under whichever control was clicked. Enter/Space come free (real button).
  pillInsecure.addEventListener('click', (e) => {
    e.stopPropagation();
    if (activeTab()?.siteInfo?.state === 'certificate-error') {
      window.browserAPI.openIsland();
      return;
    }
    window.browserAPI.openShieldPopover(shieldAnchorFor('insecure'));
  });

  pillCapture.addEventListener('click', (e) => {
    e.stopPropagation();
    const r = pillCapture.getBoundingClientRect();
    window.browserAPI.openCapturePopover({ right: r.right });
  });

  pillDisplayShare.addEventListener('click', (e) => {
    e.stopPropagation();
    const r = pillDisplayShare.getBoundingClientRect();
    window.browserAPI.openCapturePopover({ right: r.right });
  });

  glancePromote.addEventListener('click', (event) => {
    event.stopPropagation();
    window.browserAPI.promoteGlance();
  });
  glanceChange.addEventListener('click', (event) => {
    event.stopPropagation();
    window.browserAPI.openGlancePicker();
  });
  glanceClose.addEventListener('click', (event) => {
    event.stopPropagation();
    window.browserAPI.closeGlance();
  });

  glanceDivider.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || !glanceLayout) return;
    event.preventDefault();
    glanceResizeState = { pointerId: event.pointerId };
    glanceDivider.setPointerCapture(event.pointerId);
    document.documentElement.dataset.glanceResizing = glanceLayout.direction;
  });
  glanceDivider.addEventListener('pointermove', (event) => {
    if (!glanceResizeState || glanceResizeState.pointerId !== event.pointerId) return;
    queueGlanceResize({ x: event.clientX, y: event.clientY });
  });
  const finishGlanceResize = (event) => {
    if (!glanceResizeState || glanceResizeState.pointerId !== event.pointerId) return;
    queueGlanceResize({ x: event.clientX, y: event.clientY });
    glanceResizeState = null;
    delete document.documentElement.dataset.glanceResizing;
    if (glanceDivider.hasPointerCapture(event.pointerId)) {
      glanceDivider.releasePointerCapture(event.pointerId);
    }
  };
  glanceDivider.addEventListener('pointerup', finishGlanceResize);
  glanceDivider.addEventListener('pointercancel', finishGlanceResize);
  glanceDivider.addEventListener('lostpointercapture', () => {
    glanceResizeState = null;
    delete document.documentElement.dataset.glanceResizing;
  });
  glanceDivider.addEventListener('dblclick', (event) => {
    event.preventDefault();
    window.browserAPI.resetGlance();
  });
  glanceDivider.addEventListener('keydown', (event) => {
    if (!glanceLayout) return;
    let next = glanceKeyRatio ?? glanceLayout.ratio;
    const step = event.shiftKey ? 0.05 : 0.02;
    if (event.key === 'Home') next = 0.5;
    else if (event.key === 'End') next = 0.78;
    else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      glanceKeyRatio = null;
      window.browserAPI.resetGlance();
      return;
    } else if (
      (glanceLayout.direction === 'horizontal' && event.key === 'ArrowLeft') ||
      (glanceLayout.direction === 'vertical' && event.key === 'ArrowUp')
    ) next -= step;
    else if (
      (glanceLayout.direction === 'horizontal' && event.key === 'ArrowRight') ||
      (glanceLayout.direction === 'vertical' && event.key === 'ArrowDown')
    ) next += step;
    else return;
    event.preventDefault();
    glanceKeyRatio = Math.max(0.5, Math.min(0.78, next));
    const point = pointForGlanceRatio(glanceKeyRatio);
    if (point) window.browserAPI.resizeGlance(point);
  });

  islandPill.addEventListener('click', () => window.browserAPI.openIsland());
  islandPill.addEventListener('keydown', (e) => {
    // Only when the pill itself is focused — a focused child button (tab
    // dot, folded group capsule) must keep its own Enter/Space activation.
    if (e.target !== islandPill) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      window.browserAPI.openIsland();
      return;
    }
    // Typing while the pill has keyboard focus goes where the caret says it
    // does. Extended here rather than in a second listener so the pill's
    // activation semantics stay in one place.
    if (!globalThis.guptaTypeToOpen.isTypeToOpenKey(e, isMac)) return;
    e.preventDefault();
    window.browserAPI.openIslandTyping(e.key);
  });

  // The "/" chip. stopPropagation keeps the click off the pill, which would
  // otherwise also open the panel — with no prefill, landing on the tab
  // switcher instead of the command list. mousedown preventDefault keeps the
  // focus ring for keyboard users only, same as pillButton.
  pillSlash.addEventListener('mousedown', (e) => e.preventDefault());
  pillSlash.addEventListener('click', (e) => {
    e.stopPropagation();
    window.browserAPI.openIslandCommands();
  });

  // Double-click on empty strip area zooms the window (desktop convention).
  stripEl.addEventListener('dblclick', (e) => {
    if (e.target === stripEl) window.browserAPI.maximizeWindow();
  });

  // Permission prompts render in their own floating bottom-center view
  // (permission.html/permission.js) — the strip no longer hosts them.

  // --- State sync ---
  window.browserAPI.onTabsUpdated((payload) => {
    state = payload;
    window.guptaChromeAppearance?.apply(payload);
    window.guptaHeaderBackground?.apply(payload);
    render();
  });
  window.browserAPI.onPageTint(({ id, color }) => {
    const tab = activeTab();
    if (!tab || tab.id !== id || tab.private || !/^#[0-9a-f]{6}$/i.test(color)) return;
    tab.pageBg = color;
    applyStripTint(tab);
  });
  window.browserAPI.onGlanceLayout((layout) => {
    glanceLayout = layout;
    // Main has echoed the applied ratio; later keydowns step from the layout
    // again until the next same-task burst.
    glanceKeyRatio = null;
    renderGlance();
  });
  window.browserAPI.onGlanceStatus((message) => {
    glanceStatus.textContent = message;
  });
  // The panel expanded in place ('panel') covers the pill, so the pill hides,
  // but only once main reports that the overlay has actually drawn the panel
  // over it. The two are separate views painting on their own schedules:
  // hiding the pill on the island-state alone left nothing on screen until the
  // overlay caught up, a blink on every click and the whole island gone
  // whenever the overlay was slow. Any other mode uncovers it at once (in
  // onIslandState); the palette never covers it.
  window.browserAPI.onIslandCovered(() => {
    if (islandMode === 'panel') islandPill.classList.add('covered');
  });

  window.browserAPI.onIslandState(({ mode, trigger, restoreTrigger, nativePopup }) => {
    islandMode = mode;
    if (mode !== 'panel') islandPill.classList.remove('covered');
    // Expanding over the pill: drop its proximity swell at once (restIsland).
    if (mode === 'panel' || mode === 'palette') restIsland();
    // Truthful per-control expanded state: the popover is one surface with
    // two doors, and only the door that opened it reads as expanded.
    const shieldOpen = mode === 'shield';
    islandPill.classList.toggle('shield-open', shieldOpen && !nativePopup);
    pillShield.setAttribute('aria-expanded', String(shieldOpen && trigger === 'shield'));
    pillSpace.setAttribute('aria-expanded', String(mode === 'spaces'));
    islandPill.classList.toggle('spaces-open', mode === 'spaces');
    pillInsecure.setAttribute('aria-expanded', String(shieldOpen && trigger === 'insecure'));
    pillCapture.setAttribute('aria-expanded', String(mode === 'capture'));
    pillDisplayShare.setAttribute('aria-expanded', String(mode === 'capture'));
    glanceChange.setAttribute('aria-expanded', String(mode === 'glance'));
    if (restoreTrigger === 'capture') {
      if (!pillCapture.hidden) pillCapture.focus();
      else pillDisplayShare.focus();
    }
    if (restoreTrigger === 'glance-change') glanceChange.focus();
    // Escape dismissal: main has already focused this webContents, so a DOM
    // focus() here lands in a focused document and paints the ring.
    if (restoreTrigger === 'shield') pillShield.focus();
    else if (restoreTrigger === 'insecure') pillInsecure.focus();
    if (restoreTrigger === 'spaces') pillSpace.focus();
    render();
  });
  window.browserAPI.onDownloadsActivity((payload) => {
    downloadState = payload;
    renderDownloads();
  });
  window.browserAPI.getAllTabs().then((payload) => {
    state = payload;
    render();
  });

  // --- Report strip height so main can size tab views below it. ---
  const reportLayout = () => {
    window.browserAPI.reportChromeLayout(chromeEl.getBoundingClientRect().height);
  };
  new ResizeObserver(reportLayout).observe(chromeEl);
  requestAnimationFrame(reportLayout);

  // --- Island proximity: the pill reacts to the cursor approaching. ---------
  // Main does the measuring — the cursor is usually over the page, which this
  // document never sees — and sends back how close it is. This side only tells
  // main where the pill is, and paints what comes back.
  //
  // The reported box is the RESTING one, with the effect's own transform
  // divided back out. Reporting the transformed box would let the pill chase
  // itself: closer reads as bigger reads as closer.
  const ISLAND_SCALE = 0.02;    // keep in step with #islandPill in styles.css
  const ISLAND_RISE = 2;

  let lastIslandReport = '';
  const reportIslandRect = () => {
    const r = islandPill.getBoundingClientRect();
    if (!r.width) return;
    const k = islandPill.classList.contains('shield-open') || islandPill.classList.contains('spaces-open') ? 0 : Number(islandPill.style.getPropertyValue('--island-k')) || 0;
    const scale = 1 + ISLAND_SCALE * k;
    // transform-origin is the top centre, so the top edge only moves by the rise.
    const width = r.width / scale;
    const height = r.height / scale;
    const trigger = pillShield.getAttribute('aria-expanded') === 'true' ? 'shield'
      : pillInsecure.getAttribute('aria-expanded') === 'true' ? 'insecure' : null;
    const rect = {
      x: (r.left + r.width / 2) - width / 2,
      y: r.top + ISLAND_RISE * k,
      width,
      height,
      ...(trigger ? { shieldAnchor: shieldAnchorFor(trigger) } : {}),
      ...(pillSpace.getAttribute('aria-expanded') === 'true' ? { spacesAnchor: spacesAnchor() } : {}),
    };
    const serialized = JSON.stringify(rect);
    if (serialized === lastIslandReport) return;
    lastIslandReport = serialized;
    window.browserAPI.reportIslandRect(rect);
  };
  new ResizeObserver(reportIslandRect).observe(islandPill);
  // The observer only sees the pill's SIZE change. A window resize re-centers
  // the pill without resizing it, which left this rect stale — and the ⌘L
  // morph (and proximity glow) anchored to where the centre USED to be,
  // visibly growing out of the left or right instead of the pill.
  window.addEventListener('resize', reportIslandRect);
  requestAnimationFrame(reportIslandRect);

  // Main's value is a target, and it arrives on main's clock (at most ~60 a
  // second, only while the cursor moves). Ease toward it once per DISPLAY
  // frame instead. A CSS transition restarted on every message moved in
  // stop-start steps on a 120 Hz screen (about one frame in five barely moved,
  // then the pill lurched), and that gets worse as the refresh rate rises.
  const ISLAND_EASE_MS = 60;    // time constant: ~95% of the way in 180 ms
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let islandTarget = 0;
  let islandShown = 0;
  let islandFrame = 0;
  let islandFrameAt = 0;
  const paintIslandK = (next) => {
    islandPill.style.setProperty('--island-k', String(next));
    islandPill.classList.toggle('proximity-active', next > 0);
  };
  const stepIslandK = (now) => {
    const dt = Math.min(64, Math.max(0, now - islandFrameAt));
    islandFrameAt = now;
    islandShown += (islandTarget - islandShown) * (1 - Math.exp(-dt / ISLAND_EASE_MS));
    // 0.01 of k is under 0.1 px of movement; settle there rather than restyle
    // for another 200 ms of invisible steps.
    if (Math.abs(islandTarget - islandShown) < 0.01) islandShown = islandTarget;
    paintIslandK(Math.round(islandShown * 10000) / 10000);
    islandFrame = islandShown === islandTarget ? 0 : requestAnimationFrame(stepIslandK);
  };
  // Paint the pill at rest this frame, with no easing. Also used when the
  // island expands: the panel starts on the pill's RESTING box, so a pill
  // easing down from a swell would show its edge around the panel's first
  // frames.
  const restIsland = () => {
    cancelAnimationFrame(islandFrame);
    islandFrame = 0;
    islandTarget = 0;
    islandShown = 0;
    paintIslandK(0);
  };
  window.browserAPI.onIslandProximity(({ k }) => {
    if (reducedMotion.matches) {
      // The effect is off entirely under reduced motion (styles.css forces the
      // transform to none), so the value must say so too: reportIslandRect
      // divides the scale for --island-k back out of the measured box.
      restIsland();
      return;
    }
    islandTarget = Number(k) || 0;
    if (!islandFrame) {
      // Time the first step from the message, so the pace is the same at any
      // refresh rate.
      islandFrameAt = performance.now();
      islandFrame = requestAnimationFrame(stepIslandK);
    }
  });
})();
